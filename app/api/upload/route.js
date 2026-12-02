import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import sharp from 'sharp';
import { saveInMemoryImage } from '@/lib/imageStore';
import { getRedis } from '@/lib/postsStore';
import { isValidWriterToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_SIZE = 10 * 1024 * 1024;

/**
 * Automatically reduce megapixels & file size on the server WITHOUT cropping.
 * - Auto-rotates EXIF orientation (fixes sideways phone photos)
 * - Fits inside 1600x1600 (~2.0 MP max, never crops, never upscales)
 * - Flattens transparency onto white and encodes crisp mozjpeg (~100-220KB)
 * - Returns dimensions { width, height } for SEO / OpenGraph metadata
 */
async function optimizeImageBuffer(inputBuffer, mime) {
  if (mime === 'image/gif') {
    const meta = await sharp(inputBuffer, { failOn: 'none' }).metadata().catch(() => null);
    return {
      buffer: inputBuffer,
      mime: 'image/gif',
      ext: 'gif',
      width: meta?.width || 1200,
      height: meta?.height || 630,
    };
  }
  try {
    const { data: outBuffer, info } = await sharp(inputBuffer, { failOn: 'none' })
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });

    if (outBuffer && outBuffer.length > 500) {
      return {
        buffer: outBuffer,
        mime: 'image/jpeg',
        ext: 'jpg',
        width: info?.width || 1200,
        height: info?.height || 630,
      };
    }
  } catch (err) {
    console.warn('Sharp optimization skipped, keeping original buffer:', err?.message || err);
  }
  const meta = await sharp(inputBuffer, { failOn: 'none' }).metadata().catch(() => null);
  const fallbackExt = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return {
    buffer: inputBuffer,
    mime,
    ext: fallbackExt,
    width: meta?.width || 1200,
    height: meta?.height || 630,
  };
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
    const media = [];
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
      const { buffer: finalBuffer, mime: finalMime, ext, width, height } = await optimizeImageBuffer(rawBytes, mime);
      const imgId = 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

      // 1. Prefer Vercel Blob CDN if configured (uses zero Redis memory)
      if (hasBlobToken) {
        try {
          const blob = await put(`ryda/${imgId}.${ext}`, finalBuffer, {
            access: 'public',
            contentType: finalMime,
            addRandomSuffix: false,
            allowOverwrite: true,
          });
          urls.push(blob.url);
          media.push({ url: blob.url, width, height, type: finalMime, size: finalBuffer.length });
          continue;
        } catch (blobErr) {
          console.warn('Vercel Blob upload failed, falling back to Redis:', blobErr?.message || blobErr);
        }
      }

      const base64 = finalBuffer.toString('base64');
      const dataUrl = `data:${finalMime};base64,${base64}`;

      // 2. Save to Redis persistently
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
                ? 'Cloud image storage (Redis) is full! Go to Admin Tools & Backup -> "Migrate Images to Cloud Blob" or "Clean Unused Images".'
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

      const relUrl = `/api/image/${imgId}.${ext}`;
      urls.push(relUrl);
      media.push({ url: relUrl, width, height, type: finalMime, size: finalBuffer.length });
    }

    return NextResponse.json({
      success: true,
      url: urls[0],
      urls,
      width: media[0]?.width || 1200,
      height: media[0]?.height || 630,
      type: media[0]?.type || 'image/jpeg',
      media,
      count: urls.length,
    });
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ error: 'Upload failed: ' + (error.message || 'Unknown error') }, { status: 500 });
  }
}
