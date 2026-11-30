import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { isValidWriterToken } from '@/lib/auth';
import { getRedis, getAllActivePosts, getDynamicPosts, saveDynamicPosts } from '@/lib/postsStore';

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

export async function GET(request) {
  try {
    const token = request.headers.get('x-writer-token');
    if (!isValidWriterToken(token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const r = await getRedis();
    const posts = await getAllActivePosts();
    const usedIds = collectReferencedImageIds(posts);

    let memoryInfo = null;
    let totalImageKeys = 0;
    let totalImageBytes = 0;
    let orphanKeys = [];
    let orphanBytes = 0;
    const existingImageIds = new Set();

    if (r) {
      try {
        const infoStr = await r.info('memory');
        const usedMatch = infoStr.match(/used_memory_human:([^\r\n]+)/);
        const maxMatch = infoStr.match(/maxmemory_human:([^\r\n]+)/);
        const usedNum = infoStr.match(/used_memory:(\d+)/);
        const maxNum = infoStr.match(/maxmemory:(\d+)/);
        memoryInfo = {
          usedHuman: usedMatch ? usedMatch[1].trim() : null,
          maxHuman: maxMatch ? maxMatch[1].trim() : null,
          usedBytes: usedNum ? Number(usedNum[1]) : null,
          maxBytes: maxNum ? Number(maxNum[1]) : null,
        };
      } catch {}

      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');
      totalImageKeys = imgKeys.length;

      // Check sizes & orphans in batches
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

    // Find posts with missing / 404 image references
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

    return NextResponse.json({
      success: true,
      storage: r ? 'redis' : 'memory',
      hasBlob: !!process.env.BLOB_READ_WRITE_TOKEN,
      memory: memoryInfo,
      totalPosts: posts.length,
      referencedImages: usedIds.size,
      storedImages: totalImageKeys,
      storedImagesMB: +(totalImageBytes / (1024 * 1024)).toFixed(2),
      orphanImages: orphanKeys.length,
      orphanMB: +(orphanBytes / (1024 * 1024)).toFixed(2),
      brokenPosts,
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
      const imgKeys = await scanRedisKeys(r, 'ryda:image:*');
      const existingIds = new Set(imgKeys.map((k) => k.replace(/^ryda:image:/, '')));
      const dynamicPosts = await getDynamicPosts();
      let repairedCount = 0;

      const isAliveUrl = (u) => {
        if (!u || typeof u !== 'string') return false;
        const m = u.match(/\/api\/image\/(img-[a-z0-9-]+)/i);
        if (!m) return true; // external URL or blob URL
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
          // Remove broken <figure> blocks whose image no longer exists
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
