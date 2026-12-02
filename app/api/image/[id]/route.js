import { NextResponse } from 'next/server';
import { getInMemoryImage } from '@/lib/imageStore';
import { getRedis, getBlobMap } from '@/lib/postsStore';

export async function GET(request, { params }) {
  const rawId = params.id || '';
  const id = rawId.replace(/\.(jpg|jpeg|png|webp|gif|avif)$/i, '');

  let dataUrl = null;

  try {
    const r = await getRedis();
    if (r) {
      dataUrl = await r.get(`ryda:image:${id}`);
    }
  } catch (e) {
    console.warn('Redis read failed:', e);
  }

  // Fallback to migrated Vercel Blob URL map (permanent redirect)
  if (!dataUrl) {
    try {
      const blobMap = await getBlobMap();
      const mappedUrl = blobMap?.[id];
      if (mappedUrl && (mappedUrl.startsWith('https://') || mappedUrl.startsWith('http://'))) {
        return NextResponse.redirect(mappedUrl, 301);
      }
    } catch {}
  }

  // Fallback to in-memory store
  if (!dataUrl) {
    dataUrl = getInMemoryImage(id);
  }

  if (!dataUrl) {
    return NextResponse.json({ error: 'Image not found' }, { status: 404 });
  }

  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/);
  if (!match) {
    return NextResponse.json({ error: 'Invalid image data' }, { status: 500 });
  }

  const contentType = match[1];
  const base64 = match[2];
  const buffer = Buffer.from(base64, 'base64');

  return new NextResponse(buffer, {
    headers: {
      'Content-Type': contentType,
      'Content-Length': buffer.length.toString(),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
