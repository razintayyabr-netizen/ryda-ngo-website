import sharp from 'sharp';

export const runtime = 'nodejs';

// Serves RYDA's own Blob photos resized and compressed (WebP).
// Vercel's CDN caches each size for a year, so each photo is processed once.
const ALLOWED_HOST = 'xybxt6fqk5j8sqes.public.blob.vercel-storage.com';
const WIDTHS = [320, 480, 640, 800, 1200, 1600];
const MAX_INPUT = 25 * 1024 * 1024;

function pickWidth(raw) {
  const n = parseInt(raw || '800', 10) || 800;
  return WIDTHS.reduce((best, w) => (Math.abs(w - n) < Math.abs(best - n) ? w : best), WIDTHS[0]);
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  let src;
  try {
    src = new URL(searchParams.get('src') || '');
  } catch {
    return new Response('Bad image source', { status: 400 });
  }
  if (src.protocol !== 'https:' || src.hostname !== ALLOWED_HOST) {
    return new Response('Image source not allowed', { status: 400 });
  }
  const width = pickWidth(searchParams.get('w'));

  try {
    const res = await fetch(src.toString(), { cache: 'no-store' });
    if (!res.ok) return new Response('Image not found', { status: 404 });
    const input = Buffer.from(await res.arrayBuffer());
    if (input.length > MAX_INPUT) return Response.redirect(src.toString(), 302);

    const out = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72, effort: 4 })
      .toBuffer();

    return new Response(out, {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
      },
    });
  } catch {
    return Response.redirect(src.toString(), 302);
  }
}
