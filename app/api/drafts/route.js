import { NextResponse } from 'next/server';
import { isValidWriterToken } from '@/lib/auth';
import { getRedis } from '@/lib/postsStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DRAFT_KEY = 'ryda:shared_draft';

if (!globalThis._rydaMemoryDraft) {
  globalThis._rydaMemoryDraft = null;
}

export async function GET(request) {
  try {
    const token = request.headers.get('x-writer-token');
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const r = await getRedis();
    let draft = globalThis._rydaMemoryDraft;
    if (r) {
      const raw = await r.get(DRAFT_KEY);
      if (raw) {
        try {
          draft = JSON.parse(raw);
        } catch {}
      } else {
        draft = null;
      }
    }

    return NextResponse.json({ success: true, draft: draft || null });
  } catch (err) {
    console.error('GET /api/drafts error:', err);
    return NextResponse.json({ error: err.message || 'Failed to load cloud draft' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = request.headers.get('x-writer-token') || body.token;
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const draft = {
      editingPostId: body.editingPostId || null,
      title: String(body.title || ''),
      slug: String(body.slug || ''),
      category: String(body.category || 'Stories'),
      author: String(body.author || 'RYDA Team'),
      summary: String(body.summary || ''),
      seoTitle: String(body.seoTitle || ''),
      seoDescription: String(body.seoDescription || ''),
      focusKeyword: String(body.focusKeyword || ''),
      featured_image: body.featured_image || null,
      images: Array.isArray(body.images) ? body.images : [],
      tags: String(body.tags || ''),
      content_html: String(body.content_html || ''),
      device: String(body.device || 'Web'),
      updatedAt: Number(body.updatedAt || Date.now()),
    };

    globalThis._rydaMemoryDraft = draft;
    const r = await getRedis();
    if (r) {
      await r.set(DRAFT_KEY, JSON.stringify(draft));
    }

    return NextResponse.json({ success: true, storage: r ? 'redis' : 'memory', updatedAt: draft.updatedAt });
  } catch (err) {
    console.error('PUT /api/drafts error:', err);
    return NextResponse.json({ error: err.message || 'Failed to save cloud draft' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const token = request.headers.get('x-writer-token');
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    globalThis._rydaMemoryDraft = null;
    const r = await getRedis();
    if (r) {
      await r.del(DRAFT_KEY);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/drafts error:', err);
    return NextResponse.json({ error: err.message || 'Failed to clear cloud draft' }, { status: 500 });
  }
}
