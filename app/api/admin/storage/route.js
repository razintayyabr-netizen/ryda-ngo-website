import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import sharp from 'sharp';
import { put, list } from '@vercel/blob';
import { isValidWriterToken } from '@/lib/auth';
import {
  getRedis,
  getAllActivePosts,
  getDynamicPosts,
  saveDynamicPosts,
  getBlobMap,
  saveBlobMapEntries,
} from '@/lib/postsStore';
import {
  RESERVED_SLUGS,
  buildMetaDescription,
  generateUniqueSlug,
  normalizeArticleContentHtml,
  normalizeTags,
  slugifyTitle,
} from '@/lib/seo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractImageIdsFromText(str, outSet) {
  if (!str) return;
  const re = /\/api\/image\/(img-[a-z0-9-]+)(?:\.[a-z]+)?/gi;
  let m;
  while ((m = re.exec(String(str))) !== null) {
    outSet.add(m[1]);
  }
}

function collectReferencedImageIds(posts) {
  const used = new Set();
  for (const p of posts) {
    if (!p) continue;
    if (typeof p.featured_image === 'string') extractImageIdsFromText(p.featured_image, used);
    else if (p.featured_image?.url) extractImageIdsFromText(p.featured_image.url, used);

    if (Array.isArray(p.images)) {
      for (const im of p.images) {
        if (typeof im === 'string') extractImageIdsFromText(im, used);
        else if (im?.url) extractImageIdsFromText(im.url, used);
      }
    }
    if (p.content) extractImageIdsFromText(p.content, used);
  }
  return used;
}

async function scanRedisKeys(r, pattern) {
  const keys = [];
  let cursor = '0';
  do {
    const reply = await r.scan(cursor, { MATCH: pattern, COUNT: 100 });
    cursor = String(reply.cursor ?? '0');
    if (Array.isArray(reply.keys)) keys.push(...reply.keys);
    if (keys.length > 5000) break;
  } while (cursor !== '0');
  return keys;
}

async function getBlobSummary() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    let cursor;
    let count = 0;
    let bytes = 0;
    do {
      const res = await list({ prefix: 'ryda/', limit: 500, cursor });
      for (const b of res.blobs || []) {
        count++;
        bytes += Number(b.size || 0);
      }
      cursor = res.hasMore ? res.cursor : undefined;
    } while (cursor);
    return {
      count,
      sizeMB: +(bytes / (1024 * 1024)).toFixed(2),
      quotaMB: 1024,
    };
  } catch (e) {
    console.warn('Blob list warning:', e?.message || e);
    return null;
  }
}

function replaceImageIdInUrl(url, metaById) {
  if (!url || typeof url !== 'string') return { url, meta: null };
  const m = url.match(/\/api\/image\/(img-[a-z0-9-]+)(?:\.[a-z]+)?/i);
  if (!m) return { url, meta: null };
  const meta = metaById[m[1]];
  if (!meta) return { url, meta: null };
  return { url: meta.url, meta };
}

function replaceImageIdsInHtml(html, metaById) {
  if (!html || typeof html !== 'string') return html;
  return html.replace(/(?:https?:\/\/[^"'\s)]+)?\/api\/image\/(img-[a-z0-9-]+)(?:\.[a-z]+)?/gi, (full, id) => {
    return metaById[id]?.url || full;
  });
}

async function probeImageDimensions(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(buf, { failOn: 'none' }).metadata().catch(() => null);
    if (meta?.width && meta?.height) {
      return {
        width: meta.width,
        height: meta.height,
        type: meta.format === 'png' ? 'image/png' : meta.format === 'webp' ? 'image/webp' : 'image/jpeg',
      };
    }
  } catch {}
  return null;
}

export async function GET(request) {
  try {
    const token = request.headers.get('x-writer-token');
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const r = await getRedis();
    const [posts, blobMap, blobStats] = await Promise.all([
      getAllActivePosts(),
      getBlobMap(),
      getBlobSummary(),
    ]);
    const usedIds = collectReferencedImageIds(posts);

    let memoryInfo = null;
    let totalImageKeys = 0;
    let totalImageBytes = 0;
    let orphanKeys = [];
    let orphanBytes = 0;
    const existingImageIds = new Set(Object.keys(blobMap || {}));

    if (r) {
      try {
        const infoStr = await r.info('memory');
        const usedMatch = infoStr.match(/used_memory_human:([^\r\n]+)/);
        const maxMatch = infoStr.match(/maxmemory_human:([^\r\n]+)/);
        const usedNum = infoStr.match(/used_memory:(\d+)/);
        const maxNum = infoStr.match(/maxmemory:(\d+)/);
        memoryInfo = {
          usedHuman: usedMatch ? usedMatch[1].trim() : null,
          maxHuman: maxMatch && maxMatch[1].trim() !== '0B' ? maxMatch[1].trim() : '30M (Free RAM)',
          usedBytes: usedNum ? Number(usedNum[1]) : null,
          maxBytes: maxNum && Number(maxNum[1]) > 0 ? Number(maxNum[1]) : 30 * 1024 * 1024,
        };
      } catch {}

      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');
      totalImageKeys = imgKeys.length;

      for (let i = 0; i < imgKeys.length; i += 25) {
        const batch = imgKeys.slice(i, i + 25);
        const sizes = await Promise.all(
          batch.map((k) => r.strLen(k).catch(() => 0))
        );
        batch.forEach((k, idx) => {
          const id = k.replace(/^ryda:image:/, '');
          existingImageIds.add(id);
          const sz = Number(sizes[idx] || 0);
          totalImageBytes += sz;
          if (!usedIds.has(id)) {
            orphanKeys.push(k);
            orphanBytes += sz;
          }
        });
      }
    }

    const brokenPosts = [];
    if (r) {
      for (const p of posts) {
        const pIds = new Set();
        if (typeof p.featured_image === 'string') extractImageIdsFromText(p.featured_image, pIds);
        else if (p.featured_image?.url) extractImageIdsFromText(p.featured_image.url, pIds);
        if (Array.isArray(p.images)) {
          for (const im of p.images) {
            if (typeof im === 'string') extractImageIdsFromText(im, pIds);
            else if (im?.url) extractImageIdsFromText(im.url, pIds);
          }
        }
        if (p.content) extractImageIdsFromText(p.content, pIds);

        const missing = Array.from(pIds).filter((id) => !existingImageIds.has(id));
        if (missing.length > 0) {
          brokenPosts.push({
            id: p.id,
            slug: p.slug,
            title: p.title,
            missingImages: missing,
          });
        }
      }
    }

    let legacySlugPosts = 0;
    let messyTagPosts = 0;
    let divContentPosts = 0;
    for (const p of posts) {
      if (!p.slug || /-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/.test(p.slug)) legacySlugPosts++;
      if (Array.isArray(p.tags) && p.tags.some(t => String(t).includes('#') || (String(t).includes(' ') && String(t).split(/\s+/).length > 4))) messyTagPosts++;
      if (p.content && /<div/i.test(p.content)) divContentPosts++;
    }

    return NextResponse.json({
      success: true,
      storage: r ? 'redis' : 'memory',
      hasBlob: !!process.env.BLOB_READ_WRITE_TOKEN,
      memory: memoryInfo,
      blobStats,
      totalPosts: posts.length,
      referencedImages: usedIds.size,
      storedImages: totalImageKeys,
      storedImagesMB: +(totalImageBytes / (1024 * 1024)).toFixed(2),
      orphanImages: orphanKeys.length,
      orphanMB: +(orphanBytes / (1024 * 1024)).toFixed(2),
      brokenPosts,
      seoStats: {
        legacySlugPosts,
        messyTagPosts,
        divContentPosts,
      },
    });
  } catch (err) {
    console.error('GET /api/admin/storage error:', err);
    return NextResponse.json({ error: err.message || 'Storage inspection failed' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const token = request.headers.get('x-writer-token');
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body.action || 'cleanup';
    const r = await getRedis();
    if (!r) {
      return NextResponse.json({ error: 'Redis is not connected in this environment.' }, { status: 400 });
    }

    if (action === 'migrate-to-blob') {
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        return NextResponse.json({ error: 'Vercel Blob (BLOB_READ_WRITE_TOKEN) is not configured.' }, { status: 400 });
      }

      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');
      const posts = await getAllActivePosts();
      const usedIds = collectReferencedImageIds(posts);
      const dynamicPosts = await getDynamicPosts();
      const blobMapEntries = {};
      const metaById = {};

      let migratedCount = 0;
      let deletedOrphans = 0;
      let freedBytes = 0;

      for (const k of imgKeys) {
        const id = k.replace(/^ryda:image:/, '');
        const raw = await r.get(k).catch(() => null);
        const rawLen = raw ? raw.length : 0;

        if (!raw || typeof raw !== 'string') {
          await r.del(k).catch(() => {});
          continue;
        }

        // Delete orphan images directly from Redis without uploading dead garbage
        if (!usedIds.has(id)) {
          await r.del(k).catch(() => {});
          deletedOrphans++;
          freedBytes += rawLen;
          continue;
        }

        const match = raw.match(/^data:([^;]+);base64,(.+)$/);
        if (!match) continue;
        const mime = match[1].toLowerCase();

        try {
          const inputBuf = Buffer.from(match[2], 'base64');
          let outBuffer = inputBuf;
          let finalMime = mime;
          let ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
          let width = 1200;
          let height = 630;

          if (mime !== 'image/gif') {
            const meta = await sharp(inputBuf, { failOn: 'none' }).metadata().catch(() => null);
            const tooBigDims = meta && ((meta.width || 0) > 1600 || (meta.height || 0) > 1600);
            const tooBigBytes = inputBuf.length > 180 * 1024;
            if (tooBigDims || tooBigBytes || mime === 'image/png' || mime === 'image/webp') {
              const resObj = await sharp(inputBuf, { failOn: 'none' })
                .rotate()
                .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
                .flatten({ background: '#ffffff' })
                .jpeg({ quality: 82, mozjpeg: true })
                .toBuffer({ resolveWithObject: true });
              if (resObj?.data?.length > 500) {
                outBuffer = resObj.data;
                finalMime = 'image/jpeg';
                ext = 'jpg';
                width = resObj.info?.width || meta?.width || 1200;
                height = resObj.info?.height || meta?.height || 630;
              }
            } else if (meta?.width && meta?.height) {
              width = meta.width;
              height = meta.height;
            }
          }

          const blob = await put(`ryda/${id}.${ext}`, outBuffer, {
            access: 'public',
            contentType: finalMime,
            addRandomSuffix: false,
            allowOverwrite: true,
          });

          blobMapEntries[id] = blob.url;
          metaById[id] = { url: blob.url, width, height, type: finalMime };
          await r.del(k);
          migratedCount++;
          freedBytes += rawLen;
        } catch (err) {
          console.warn(`Blob migration failed for ${k}:`, err?.message || err);
        }
      }

      if (Object.keys(blobMapEntries).length > 0) {
        await saveBlobMapEntries(blobMapEntries);
      }

      let updatedPostCount = 0;
      const nextPosts = dynamicPosts.map(p => {
        if (!p) return p;
        let changed = false;

        let nextFeat = p.featured_image;
        if (typeof nextFeat === 'string') {
          const rep = replaceImageIdInUrl(nextFeat, metaById);
          if (rep.url !== nextFeat) {
            nextFeat = rep.url;
            changed = true;
          }
        } else if (nextFeat?.url) {
          const rep = replaceImageIdInUrl(nextFeat.url, metaById);
          if (rep.url !== nextFeat.url) {
            nextFeat = { ...nextFeat, url: rep.url, ...(rep.meta ? { width: rep.meta.width, height: rep.meta.height } : {}) };
            changed = true;
          }
        }

        let nextImages = p.images;
        if (Array.isArray(p.images)) {
          nextImages = p.images.map(im => {
            if (typeof im === 'string') {
              const rep = replaceImageIdInUrl(im, metaById);
              if (rep.url !== im) {
                changed = true;
                return { url: rep.url, caption: '', credit: '', ...(rep.meta ? { width: rep.meta.width, height: rep.meta.height, type: rep.meta.type } : {}) };
              }
              return im;
            }
            if (im?.url) {
              const rep = replaceImageIdInUrl(im.url, metaById);
              if (rep.url !== im.url) {
                changed = true;
                return {
                  ...im,
                  url: rep.url,
                  ...(rep.meta ? { width: rep.meta.width, height: rep.meta.height, type: rep.meta.type } : {}),
                };
              }
            }
            return im;
          });
        }

        const nextContent = replaceImageIdsInHtml(p.content, metaById);
        if (nextContent !== p.content) changed = true;

        if (changed) {
          updatedPostCount++;
          return { ...p, featured_image: nextFeat, images: nextImages, content: nextContent };
        }
        return p;
      });

      if (updatedPostCount > 0) {
        await saveDynamicPosts(nextPosts);
        try {
          revalidatePath('/');
          revalidatePath('/newsroom');
          revalidatePath('/sitemap');
          revalidatePath('/sitemap.xml');
          revalidatePath('/feed.xml');
          nextPosts.forEach(p => { if (p?.slug) revalidatePath(`/${p.slug}`); });
        } catch {}
      }

      // Also update cloud draft if present
      try {
        const rawDraft = await r.get('ryda:shared_draft');
        if (rawDraft) {
          const d = JSON.parse(rawDraft);
          if (d && typeof d === 'object') {
            if (typeof d.featured_image === 'string') d.featured_image = replaceImageIdInUrl(d.featured_image, metaById).url;
            if (Array.isArray(d.images)) {
              d.images = d.images.map(im => im?.url ? { ...im, url: replaceImageIdInUrl(im.url, metaById).url } : im);
            }
            if (d.content_html) d.content_html = replaceImageIdsInHtml(d.content_html, metaById);
            await r.set('ryda:shared_draft', JSON.stringify(d));
          }
        }
      } catch {}

      return NextResponse.json({
        success: true,
        migratedCount,
        deletedOrphans,
        updatedPosts: updatedPostCount,
        freedRedisMB: +(freedBytes / (1024 * 1024)).toFixed(2),
      });
    }

    if (action === 'seo-migrate') {
      const [dynamicPosts, imgKeys, blobMap] = await Promise.all([
        getDynamicPosts(),
        scanRedisKeys(r, 'ryda:image:*'),
        getBlobMap(),
      ]);

      const existingIds = new Set([
        ...imgKeys.map(k => k.replace(/^ryda:image:/, '')),
        ...Object.keys(blobMap || {}),
      ]);

      const isAliveUrl = (u) => {
        if (!u || typeof u !== 'string') return false;
        const m = u.match(/\/api\/image\/(img-[a-z0-9-]+)/i);
        if (!m) return true;
        return existingIds.has(m[1]);
      };

      let upgradedCount = 0;
      let cleanedBrokenCount = 0;
      const seenSlugs = new Set(RESERVED_SLUGS);
      const updatedPosts = [];

      for (const p of dynamicPosts) {
        if (!p) continue;
        let changed = false;

        // 1. Clean SEO Slug (preserve legacy slugs for 301/308 redirect!)
        const legacySet = new Set(Array.isArray(p.legacySlugs) ? p.legacySlugs : []);
        const currentSlug = String(p.slug || '').trim();
        const desiredBase = slugifyTitle(p.title || currentSlug, { stripTrailingHash: true });
        let nextSlug = desiredBase;
        let n = 2;
        while (seenSlugs.has(nextSlug)) {
          nextSlug = `${desiredBase}-${n}`;
          n++;
        }
        seenSlugs.add(nextSlug);

        if (currentSlug !== nextSlug) {
          if (currentSlug) legacySet.add(currentSlug);
          changed = true;
        }

        // 2. Clean Tags (#tag1 #tag2 -> ["Tag 1", "Tag 2"])
        const nextTags = normalizeTags(p.tags);
        if (JSON.stringify(nextTags) !== JSON.stringify(p.tags || [])) {
          changed = true;
        }

        // 3. Clean broken 404 image links & enrich dimensions for Blob images
        let nextImages = Array.isArray(p.images) ? [...p.images] : [];
        const beforeLen = nextImages.length;
        nextImages = nextImages.filter(im => isAliveUrl(typeof im === 'string' ? im : im?.url));
        if (nextImages.length !== beforeLen) {
          cleanedBrokenCount++;
          changed = true;
        }

        const enrichedImages = [];
        for (const im of nextImages) {
          const obj = typeof im === 'string' ? { url: im, caption: '', credit: '' } : { ...im };
          if (obj.url && !obj.width && obj.url.includes('blob.vercel-storage.com')) {
            const dims = await probeImageDimensions(obj.url);
            if (dims) {
              obj.width = dims.width;
              obj.height = dims.height;
              obj.type = dims.type;
              changed = true;
            }
          }
          enrichedImages.push(obj);
        }

        let nextFeat = p.featured_image;
        const featUrl = typeof nextFeat === 'string' ? nextFeat : nextFeat?.url;
        if (featUrl && !isAliveUrl(featUrl)) {
          nextFeat = enrichedImages[0]?.url || null;
          cleanedBrokenCount++;
          changed = true;
        } else if (!nextFeat && enrichedImages.length > 0) {
          nextFeat = enrichedImages[0].url;
          changed = true;
        }

        // 4. Clean & structure content HTML (<p>, <h2>, alt attributes, strip broken figures)
        let nextContent = p.content || '';
        if (/\/api\/image\/img-[a-z0-9-]+/i.test(nextContent)) {
          const pruned = nextContent.replace(
            /<figure[^>]*>[\s\S]*?src=["']([^"']*\/api\/image\/img-[a-z0-9-]+[^"']*)["'][\s\S]*?<\/figure>/gi,
            (full, srcUrl) => {
              if (isAliveUrl(srcUrl)) return full;
              cleanedBrokenCount++;
              changed = true;
              return '';
            }
          );
          nextContent = pruned;
        }
        const normalizedContent = normalizeArticleContentHtml(nextContent, p.title);
        if (normalizedContent !== p.content) {
          changed = true;
        }

        // 5. Clean SEO description
        const nextSeoDesc = p.seoDescription || buildMetaDescription({ summary: p.summary, content: normalizedContent }, 160);
        if (nextSeoDesc !== p.seoDescription) {
          changed = true;
        }

        if (changed) upgradedCount++;
        updatedPosts.push({
          ...p,
          slug: nextSlug,
          ...(legacySet.size > 0 ? { legacySlugs: Array.from(legacySet) } : {}),
          tags: nextTags,
          images: enrichedImages,
          featured_image: nextFeat,
          content: normalizedContent,
          seoDescription: nextSeoDesc,
          updatedAt: p.updatedAt || p.date || p.createdAt || new Date().toISOString(),
        });
      }

      // Preserve unique slug check with generateUniqueSlug safety
      if (upgradedCount > 0 || dynamicPosts.length > 0) {
        await saveDynamicPosts(updatedPosts);
        try {
          revalidatePath('/');
          revalidatePath('/newsroom');
          revalidatePath('/sitemap');
          revalidatePath('/sitemap.xml');
          revalidatePath('/feed.xml');
          updatedPosts.forEach(p => { if (p?.slug) revalidatePath(`/${p.slug}`); });
        } catch {}
      }

      return NextResponse.json({
        success: true,
        totalPosts: updatedPosts.length,
        upgradedCount,
        cleanedBrokenCount,
      });
    }

    if (action === 'cleanup') {
      const posts = await getAllActivePosts();
      const usedIds = collectReferencedImageIds(posts);
      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');

      const orphanKeys = [];
      let freedBytes = 0;
      for (let i = 0; i < imgKeys.length; i += 25) {
        const batch = imgKeys.slice(i, i + 25);
        const sizes = await Promise.all(batch.map((k) => r.strLen(k).catch(() => 0)));
        batch.forEach((k, idx) => {
          const id = k.replace(/^ryda:image:/, '');
          if (!usedIds.has(id)) {
            orphanKeys.push(k);
            freedBytes += Number(sizes[idx] || 0);
          }
        });
      }

      if (orphanKeys.length > 0) {
        await r.del(orphanKeys);
      }

      return NextResponse.json({
        success: true,
        deletedCount: orphanKeys.length,
        freedMB: +(freedBytes / (1024 * 1024)).toFixed(2),
      });
    }

    if (action === 'prune-broken') {
      const [imgKeys, blobMap] = await Promise.all([
        scanRedisKeys(r, 'ryda:image:*'),
        getBlobMap(),
      ]);
      const existingIds = new Set([
        ...imgKeys.map((k) => k.replace(/^ryda:image:/, '')),
        ...Object.keys(blobMap || {}),
      ]);
      const dynamicPosts = await getDynamicPosts();
      let repairedCount = 0;

      const isAliveUrl = (u) => {
        if (!u || typeof u !== 'string') return false;
        const m = u.match(/\/api\/image\/(img-[a-z0-9-]+)/i);
        if (!m) return true;
        return existingIds.has(m[1]);
      };

      const updatedPosts = dynamicPosts.map((p) => {
        if (!p) return p;
        let changed = false;
        const nextImages = Array.isArray(p.images)
          ? p.images.filter((im) => {
              const u = typeof im === 'string' ? im : im?.url;
              const ok = isAliveUrl(u);
              if (!ok) changed = true;
              return ok;
            })
          : p.images;

        let nextFeat = p.featured_image;
        if (nextFeat && !isAliveUrl(typeof nextFeat === 'string' ? nextFeat : nextFeat?.url)) {
          nextFeat = nextImages && nextImages.length > 0
            ? (typeof nextImages[0] === 'string' ? nextImages[0] : nextImages[0].url)
            : null;
          changed = true;
        }

        let nextContent = p.content;
        if (nextContent && /\/api\/image\/img-[a-z0-9-]+/i.test(nextContent)) {
          const cleaned = nextContent.replace(
            /<figure[^>]*>[\s\S]*?src=["']([^"']*\/api\/image\/img-[a-z0-9-]+[^"']*)["'][\s\S]*?<\/figure>/gi,
            (full, srcUrl) => {
              if (isAliveUrl(srcUrl)) return full;
              changed = true;
              return '';
            }
          );
          nextContent = cleaned;
        }

        if (changed) {
          repairedCount++;
          return { ...p, images: nextImages, featured_image: nextFeat, content: nextContent };
        }
        return p;
      });

      if (repairedCount > 0) {
        await saveDynamicPosts(updatedPosts);
      }

      return NextResponse.json({
        success: true,
        repairedPosts: repairedCount,
      });
    }

    if (action === 'optimize-existing') {
      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');
      let optimizedCount = 0;
      let skippedCount = 0;
      let beforeBytes = 0;
      let afterBytes = 0;

      for (const k of imgKeys) {
        const raw = await r.get(k);
        if (!raw || typeof raw !== 'string') {
          skippedCount++;
          continue;
        }
        const origLen = raw.length;
        beforeBytes += origLen;

        const match = raw.match(/^data:([^;]+);base64,(.+)$/);
        if (!match) {
          afterBytes += origLen;
          skippedCount++;
          continue;
        }
        const mime = match[1].toLowerCase();
        if (mime === 'image/gif') {
          afterBytes += origLen;
          skippedCount++;
          continue;
        }

        try {
          const inputBuf = Buffer.from(match[2], 'base64');
          const meta = await sharp(inputBuf, { failOn: 'none' }).metadata().catch(() => null);
          const tooBigDims = meta && ((meta.width || 0) > 1440 || (meta.height || 0) > 1440);
          const tooBigBytes = inputBuf.length > 160 * 1024;
          if (!tooBigDims && !tooBigBytes) {
            afterBytes += origLen;
            skippedCount++;
            continue;
          }

          const outBuf = await sharp(inputBuf, { failOn: 'none' })
            .rotate()
            .resize({ width: 1440, height: 1440, fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 82, mozjpeg: true })
            .toBuffer();

          const nextDataUrl = `data:image/jpeg;base64,${outBuf.toString('base64')}`;
          if (outBuf.length > 500 && nextDataUrl.length < origLen) {
            await r.set(k, nextDataUrl);
            afterBytes += nextDataUrl.length;
            optimizedCount++;
          } else {
            afterBytes += origLen;
            skippedCount++;
          }
        } catch (err) {
          console.warn(`Optimize skipped for ${k}:`, err?.message || err);
          afterBytes += origLen;
          skippedCount++;
        }
      }

      return NextResponse.json({
        success: true,
        optimizedCount,
        skippedCount,
        beforeMB: +(beforeBytes / (1024 * 1024)).toFixed(2),
        afterMB: +(afterBytes / (1024 * 1024)).toFixed(2),
        savedMB: +((beforeBytes - afterBytes) / (1024 * 1024)).toFixed(2),
      });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('POST /api/admin/storage error:', err);
    return NextResponse.json({ error: err.message || 'Storage action failed' }, { status: 500 });
  }
}
