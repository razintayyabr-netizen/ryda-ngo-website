import { NextResponse } from 'next/server';
import { createClient } from 'redis';
import { put } from '@vercel/blob';
import { saveInMemoryImage } from '@/lib/imageStore';
import { isValidWriterToken } from '@/lib/auth';

let redis = null;
let redisPromise = null;

async function getRedis() {
  if (redis && redis.isOpen) return redis;
  const url = process.env.REDIS_URL || process.env.KV_URL;
  if (!url) return null;
  if (!redisPromise) {
    redisPromise = (async () => {
      try {
        redis = createClient({ url });
        redis.on('error', (err) => console.error('Redis client error:', err));
        await redis.connect();
        return redis;
      } catch (e) {
        console.error('Redis connect error:', e);
        redisPromise = null;
        return null;
      }
    })();
  }
  return redisPromise;
}

// Max image size: 6MB (client compresses phone photos down to ~150-300KB before upload)
const MAX_SIZE = 6 * 1024 * 1024;

export async function POST(request) {
  try {
    const formData = await request.formData();
    const token = formData.get('token') || request.headers.get('x-writer-token');

    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized: Invalid writer access token' }, { status: 401 });
    }

    let files = formData.getAll('files');
    if (!files || files.length === 0) {
      const singleFile = formData.get('file');
      if (singleFile) files = [singleFile];
    }

    if (!files || files.length === 0) {
      return NextResponse.json({ error: 'No files provided for upload.' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    const urls = [];
    const hasBlobToken = !!process.env.BLOB_READ_WRITE_TOKEN;
    const r = hasBlobToken ? null : await getRedis();

    for (const file of files) {
      if (typeof file === 'string') continue;
      const mime = (file.type || 'image/jpeg').toLowerCase();
      if (!allowedTypes.includes(mime)) {
        return NextResponse.json(
          { error: `File "${file.name}" has unsupported type (${mime}). Please upload JPG, PNG, WebP, or GIF.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_SIZE) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds 6MB limit.` },
          { status: 400 }
        );
      }

      const imgId = 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';

      // 1. Prefer Vercel Blob CDN if configured (uses zero Redis memory)
      if (hasBlobToken) {
        try {
          const blob = await put(`ryda/${imgId}.${ext}`, file, {
            access: 'public',
            contentType: mime,
          });
          urls.push(blob.url);
          continue;
        } catch (blobErr) {
          console.warn('Vercel Blob upload failed, falling back to Redis:', blobErr?.message || blobErr);
        }
      }

      const bytes = await file.arrayBuffer();
      const base64 = Buffer.from(bytes).toString('base64');
      const dataUrl = `data:${mime === 'image/jpg' ? 'image/jpeg' : mime};base64,${base64}`;

      // 2. Save to Redis persistently (no 180-day auto-expiry so article photos stay live)
      const redisClient = r || (await getRedis());
      if (redisClient) {
        try {
          await redisClient.set(`ryda:image:${imgId}`, dataUrl);
        } catch (redisErr) {
          console.error('Redis image write failed:', redisErr?.message || redisErr);
          const msg = String(redisErr?.message || '');
          const isFull = /maxmemory|oom|quota|limit/i.test(msg);
          return NextResponse.json(
            {
              error: isFull
                ? 'Cloud image storage (Redis) is full! Go to Admin Tools & Backup -> "Clean Unused Images" to free space, or connect Vercel Blob.'
                : `Cloud storage write failed: ${msg || 'Database error'}`,
            },
            { status: isFull ? 507 : 500 }
          );
        }
      } else {
        // Local dev without Redis configured
        if (process.env.VERCEL) {
          return NextResponse.json(
            { error: 'No persistent cloud image storage is configured (REDIS_URL / BLOB_READ_WRITE_TOKEN missing).' },
            { status: 500 }
          );
        }
        saveInMemoryImage(imgId, dataUrl);
      }

      urls.push(`/api/image/${imgId}.${ext}`);
    }

    return NextResponse.json({
      success: true,
      url: urls[0],
      urls,
      count: urls.length,
    });
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ error: 'Upload failed: ' + (error.message || 'Unknown error') }, { status: 500 });
  }
}
