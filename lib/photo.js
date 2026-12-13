// Point RYDA's own Blob photos at /api/photo, which resizes and compresses them.
const BLOB_HOST = 'xybxt6fqk5j8sqes.public.blob.vercel-storage.com';

function isBlobPhoto(src) {
  try {
    const u = new URL(src);
    return u.protocol === 'https:' && u.hostname === BLOB_HOST && !/\.gif$/i.test(u.pathname);
  } catch {
    return false;
  }
}

export function photoUrl(src, w = 800) {
  if (!src || !isBlobPhoto(src)) return src;
  return `/api/photo?src=${encodeURIComponent(src)}&w=${w}`;
}

export function photoSrcSet(src, widths = [480, 800, 1200]) {
  if (!src || !isBlobPhoto(src)) return undefined;
  return widths.map((w) => `${photoUrl(src, w)} ${w}w`).join(', ');
}
