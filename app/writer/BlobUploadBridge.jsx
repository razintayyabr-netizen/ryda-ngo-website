'use client';

import { useEffect } from 'react';
import { upload } from '@vercel/blob/client';

// Shrink big photos in the browser before they go straight to Blob storage,
// so large phone photos never land in storage at full size.
async function shrinkImage(file) {
  try {
    if (!file || !/^image\/(jpe?g|png|webp|heic|heif|avif)$/i.test(file.type || '')) return file;
    if (file.size < 1.5 * 1024 * 1024) return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const MAX = 2000;
    const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    if (bitmap.close) bitmap.close();
    const out = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    if (!out || out.size < 4096 || out.size >= file.size) return file;
    const base = String(file.name || 'photo').replace(/\.[^.]+$/, '');
    return new File([out], `${base}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export default function BlobUploadBridge() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__rydaDirectBlobUpload = async (rawFile, writerToken) => {
      const file = await shrinkImage(rawFile);
      const extMatch = String(file?.name || '').match(/\.(jpe?g|png|webp|gif|avif|heic|heif)$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
      const imgId = 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
      const blob = await upload(`ryda/${imgId}.${ext}`, file, {
        access: 'public',
        handleUploadUrl: '/api/upload/blob',
        clientPayload: JSON.stringify({ token: writerToken }),
        headers: { 'x-writer-token': writerToken || '' },
      });
      return blob;
    };
    return () => {
      try { delete window.__rydaDirectBlobUpload; } catch {}
    };
  }, []);

  return null;
}
