'use client';

import { useEffect } from 'react';
import { upload } from '@vercel/blob/client';

export default function BlobUploadBridge() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__rydaDirectBlobUpload = async (file, writerToken) => {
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
