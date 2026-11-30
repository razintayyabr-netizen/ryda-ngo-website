import { NextResponse } from 'next/server';
import { createClient } from 'redis';
import { put } from '@vercel/blob';
import sharp from 'sharp';
import { saveInMemoryImage } from '@/lib/imageStore';
import { isValidWriterToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

// Allow up to 10MB raw buffer (Vercel Serverless limits HTTP body to ~4.5MB, client keeps >3.8MB within limit)
const MAX_SIZE = 10 * 1024 * 1024;

/**
 * Automatically reduce megapixels & file size on the server WITHOUT cropping.
 * - Auto-rotates EXIF orientation (fixes sideways phone photos)
 * - Fits inside 1440x1440 (~1.5 - 2.0 MP max, never crops, never upscales)
 * - Flattens transparency onto white and encodes crisp mozjpeg (~100-250KB)
 */
async function optimizeImageBuffer(inputBuffer, mime) {
  if (mime === 'image/gif') {
    return { buffer: inputBuffer, mime: 'image/gif', ext: 'gif' };
  }
  try {
    const outBuffer = await sharp(inputBuffer, { failOn: 'none' })
      .rotate()
      .resize({
        width: 1440,
        height: 1440,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();

    if (outBuffer && outBuffer.length > 500) {
      return { buffer: outBuffer, mime: 'image/jpeg', ext: 'jpg' };
    }
  } catch (err) {
    console.warn('Sharp optimization skipped, keeping original buffer:', err?.message || err);
  }
  const fallbackExt = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return { buffer: inputBuffer, mime, ext: fallbackExt };
}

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

    const allowedTypes = [
      'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
      'image/gif', 'image/avif', 'image/heic', 'image/heif'
    ];
    const urls = [];
    const hasBlobToken = !!process.env.BLOB_READ_WRITE_TOKEN;
    const r = hasBlobToken ? null : await getRedis();

    for (const file of files) {
      if (typeof file === 'string') continue;
      const rawMime = (file.type || 'image/jpeg').toLowerCase();
      const mime = rawMime === 'application/octet-stream' ? 'image/jpeg' : rawMime;
      if (!allowedTypes.includes(mime) && !mime.startsWith('image/')) {
        return NextResponse.json(
          { error: `File "${file.name}" has unsupported type (${mime}). Please upload an image.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_SIZE) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds 10MB limit.` },
          { status: 400 }
        );
      }

      const rawBytes = Buffer.from(await file.arrayBuffer());
      const { buffer: finalBuffer, mime: finalMime, ext } = await optimizeImageBuffer(rawBytes, mime);
      const imgId = 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

      // 1. Prefer Vercel Blob CDN if configured (uses zero Redis memory)
      if (hasBlobToken) {
        try {
          const blob = await put(`ryda/${imgId}.${ext}`, finalBuffer, {
            access: 'public',
            contentType: finalMime,
          });
          urls.push(blob.url);
          continue;
        } catch (blobErr) {
          console.warn('Vercel Blob upload failed, falling back to Redis:', blobErr?.message || blobErr);
        }
      }

      const base64 = finalBuffer.toString('base64');
      const dataUrl = `data:${finalMime};base64,${base64}`;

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
                ? 'Cloud image storage (Redis) is full! Go to Admin Tools & Backup -> "Clean Unused Images" to free space.'
                : `Cloud storage write failed: ${msg || 'Database error'}`,
            },
            { status: isFull ? 507 : 500 }
          );
        }
      } else {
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
