import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import STATIC_NEWS from '@/lib/staticNews';
import { isValidWriterToken } from '@/lib/auth';
import {
  getAllActivePosts,
  getPostByIdOrSlug,
  getDynamicPosts,
  saveDynamicPosts,
  markAsDeleted,
  removeDeletedMark
} from '@/lib/postsStore';
import {
  buildMetaDescription,
  generateUniqueSlug,
  normalizeArticleContentHtml,
  normalizeTags,
} from '@/lib/seo';

function normalizeImagesInput(images, featuredImage) {
  let imageList = Array.isArray(images)
    ? images.map(img => {
        if (typeof img === 'string') return { url: img.trim(), caption: '', credit: '' };
        return {
          url: (img?.url || '').trim(),
          caption: img?.caption || '',
          credit: img?.credit || '',
          ...(Number(img?.width) ? { width: Number(img.width) } : {}),
          ...(Number(img?.height) ? { height: Number(img.height) } : {}),
          ...(img?.type ? { type: img.type } : {}),
        };
      }).filter(img => img.url)
    : [];

  if (!imageList.length && featuredImage) {
    const featUrl = typeof featuredImage === 'string' ? featuredImage.trim() : (featuredImage?.url || '').trim();
    if (featUrl) {
      imageList = [{
        url: featUrl,
        caption: featuredImage?.caption || '',
        credit: featuredImage?.credit || '',
        ...(Number(featuredImage?.width) ? { width: Number(featuredImage.width) } : {}),
        ...(Number(featuredImage?.height) ? { height: Number(featuredImage.height) } : {}),
      }];
    }
  }

  const primaryUrl = featuredImage !== undefined
    ? (typeof featuredImage === 'string' ? (featuredImage.trim() || null) : (featuredImage?.url?.trim() || null))
    : (imageList.length > 0 ? imageList[0].url : null);

  return { imageList, primaryUrl };
}

// GET /api/posts
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (id) {
      const found = await getPostByIdOrSlug(id);
      if (found) return NextResponse.json(found);
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const all = await getAllActivePosts();
    return NextResponse.json(all);
  } catch (err) {
    console.error('GET /api/posts error:', err);
    return NextResponse.json(STATIC_NEWS);
  }
}

// POST /api/posts
export async function POST(request) {
  try {
    const body = await request.json();
    const token = request.headers.get('x-writer-token') || body.token;

    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid writer access token' }, { status: 401 });
    }

    const { title, slug: requestedSlug, category, author, summary, content, featured_image, images, tags, seoTitle, seoDescription, focusKeyword } = body;

    if (!title || !summary || !content) {
      return NextResponse.json({ error: 'Title, summary, and content are required' }, { status: 400 });
    }

    const { imageList, primaryUrl } = normalizeImagesInput(images, featured_image);
    const allExisting = await getAllActivePosts();
    const cleanSlug = generateUniqueSlug(requestedSlug || title, allExisting);
    const cleanTags = normalizeTags(tags);
    const cleanContent = normalizeArticleContentHtml(content, title);

    const id = 'post-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const now = new Date().toISOString();
    const post = {
      id,
      title: String(title).trim(),
      slug: cleanSlug,
      category: category || 'Articles',
      author: (author || 'RYDA Team').trim(),
      summary: String(summary).trim(),
      content: cleanContent,
      featured_image: primaryUrl,
      images: imageList,
      tags: cleanTags,
      seoTitle: (seoTitle || '').trim() || undefined,
      seoDescription: (seoDescription || '').trim() || buildMetaDescription({ summary, content: cleanContent }, 160),
      focusKeyword: (focusKeyword || '').trim() || undefined,
      date: now,
      createdAt: now,
      updatedAt: now,
      published: true,
    };

    const posts = await getDynamicPosts();
    posts.unshift(post);
    await saveDynamicPosts(posts);

    try {
      revalidatePath('/');
      revalidatePath('/newsroom');
      revalidatePath('/sitemap');
      revalidatePath('/sitemap.xml');
      revalidatePath('/feed.xml');
      revalidatePath(`/${post.slug}`);
    } catch {}

    return NextResponse.json({ success: true, post, id });
  } catch (error) {
    console.error('Create post error:', error);
    return NextResponse.json({ error: 'Failed to create post' }, { status: 500 });
  }
}

// PUT /api/posts
export async function PUT(request) {
  try {
    const body = await request.json();
    const token = request.headers.get('x-writer-token') || body.token;

    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid writer access token' }, { status: 401 });
    }

    const { id, title, slug: requestedSlug, category, author, summary, content, featured_image, images, tags, seoTitle, seoDescription, focusKeyword } = body;
    if (!id) {
      return NextResponse.json({ error: 'Post ID is required' }, { status: 400 });
    }

    await removeDeletedMark(id);

    const posts = await getDynamicPosts();
    let idx = posts.findIndex(
      p => p.id === id || p.slug === id || (Array.isArray(p.legacySlugs) && p.legacySlugs.includes(id))
    );

    if (idx === -1) {
      const staticPost = STATIC_NEWS.find(p => p.id === id || p.slug === id);
      if (staticPost) {
        posts.unshift({ ...staticPost });
        idx = 0;
      } else {
        return NextResponse.json({ error: 'Post not found' }, { status: 404 });
      }
    }

    const existing = posts[idx];
    const nextTitle = title ? String(title).trim() : existing.title;
    const { imageList, primaryUrl } = normalizeImagesInput(
      images !== undefined ? images : existing.images,
      featured_image !== undefined ? featured_image : existing.featured_image
    );

    const allActive = await getAllActivePosts();
    const legacySet = new Set(Array.isArray(existing.legacySlugs) ? existing.legacySlugs : []);
    let nextSlug = existing.slug;
    if (requestedSlug && String(requestedSlug).trim()) {
      const candidate = generateUniqueSlug(String(requestedSlug).trim(), allActive, existing.id);
      if (candidate !== existing.slug) {
        if (existing.slug) legacySet.add(existing.slug);
        nextSlug = candidate;
      }
    } else if (!existing.slug || /-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/.test(existing.slug)) {
      const cleaned = generateUniqueSlug(nextTitle, allActive, existing.id);
      if (cleaned !== existing.slug) {
        if (existing.slug) legacySet.add(existing.slug);
        nextSlug = cleaned;
      }
    }

    const nextContent = content !== undefined
      ? normalizeArticleContentHtml(content, nextTitle)
      : existing.content;
    const nextSummary = summary !== undefined ? String(summary).trim() : existing.summary;
    const nextTags = tags !== undefined ? normalizeTags(tags) : normalizeTags(existing.tags);

    posts[idx] = {
      ...existing,
      title: nextTitle,
      slug: nextSlug,
      ...(legacySet.size > 0 ? { legacySlugs: Array.from(legacySet) } : {}),
      category: category || existing.category,
      author: (author || existing.author || 'RYDA Team').trim(),
      summary: nextSummary,
      content: nextContent,
      featured_image: primaryUrl,
      images: imageList,
      tags: nextTags,
      seoTitle: seoTitle !== undefined ? ((seoTitle || '').trim() || undefined) : existing.seoTitle,
      seoDescription: seoDescription !== undefined
        ? ((seoDescription || '').trim() || buildMetaDescription({ summary: nextSummary, content: nextContent }, 160))
        : (existing.seoDescription || buildMetaDescription({ summary: nextSummary, content: nextContent }, 160)),
      focusKeyword: focusKeyword !== undefined ? ((focusKeyword || '').trim() || undefined) : existing.focusKeyword,
      updatedAt: new Date().toISOString(),
    };

    await saveDynamicPosts(posts);
    try {
      revalidatePath('/');
      revalidatePath('/newsroom');
      revalidatePath('/sitemap');
      revalidatePath('/sitemap.xml');
      revalidatePath('/feed.xml');
      if (posts[idx]?.slug) revalidatePath(`/${posts[idx].slug}`);
      if (existing?.slug && existing.slug !== posts[idx]?.slug) revalidatePath(`/${existing.slug}`);
    } catch {}
    return NextResponse.json({ success: true, post: posts[idx] });
  } catch (error) {
    console.error('Update post error:', error);
    return NextResponse.json({ error: 'Failed to update post' }, { status: 500 });
  }
}

// DELETE /api/posts (handles /api/posts?id=... or body { id })
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');

    let body = {};
    try {
      body = await request.json();
    } catch {}

    id = id || body.id;
    const token = request.headers.get('x-writer-token') || body.token;

    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid writer access token' }, { status: 401 });
    }

    if (!id) {
      return NextResponse.json({ error: 'Post ID is required' }, { status: 400 });
    }

    await markAsDeleted(id);
    try {
      revalidatePath('/');
      revalidatePath('/newsroom');
      revalidatePath('/sitemap');
      revalidatePath('/sitemap.xml');
      revalidatePath('/feed.xml');
      revalidatePath(`/${id}`);
    } catch {}

    return NextResponse.json({ success: true, message: `Post ${id} deleted successfully`, id });
  } catch (err) {
    console.error('Delete /api/posts error:', err);
    return NextResponse.json({ error: err.message || 'Failed to delete post' }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Writer-Token, Content-Type',
    },
  });
}
