import { createClient } from 'redis';
import { put, list } from '@vercel/blob';
import STATIC_NEWS from './staticNews';

let redis = null;
let redisPromise = null;

export async function getRedis() {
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

const POSTS_KEY = 'ryda:posts';
const DELETED_POSTS_KEY = 'ryda:deleted_posts';
const BLOB_MAP_KEY = 'ryda:blob_map';
const SNAPSHOT_PATH = 'ryda-system/posts-snapshot.json';

if (!globalThis._rydaMemoryDeleted) {
  globalThis._rydaMemoryDeleted = new Set();
}
if (!globalThis._rydaMemoryPosts) {
  globalThis._rydaMemoryPosts = [];
}
if (!globalThis._rydaMemoryBlobMap) {
  globalThis._rydaMemoryBlobMap = {};
}
if (!globalThis._rydaSnapshotRestored) {
  globalThis._rydaSnapshotRestored = false;
}

async function syncSnapshotToBlob(r) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    let posts = globalThis._rydaMemoryPosts;
    let deletedIds = Array.from(globalThis._rydaMemoryDeleted);
    let blobMap = globalThis._rydaMemoryBlobMap;

    if (r) {
      const [rawPosts, rawDeleted, rawMap] = await Promise.all([
        r.get(POSTS_KEY).catch(() => null),
        r.get(DELETED_POSTS_KEY).catch(() => null),
        r.get(BLOB_MAP_KEY).catch(() => null),
      ]);
      if (rawPosts) {
        try { posts = JSON.parse(rawPosts); } catch {}
      }
      if (rawDeleted) {
        try { deletedIds = JSON.parse(rawDeleted); } catch {}
      }
      if (rawMap) {
        try { blobMap = JSON.parse(rawMap); } catch {}
      }
    }

    const payload = JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      posts: Array.isArray(posts) ? posts : [],
      deletedIds: Array.isArray(deletedIds) ? deletedIds : [],
      blobMap: blobMap && typeof blobMap === 'object' ? blobMap : {},
    });

    await put(SNAPSHOT_PATH, payload, {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  } catch (err) {
    console.warn('Blob snapshot sync skipped:', err?.message || err);
  }
}

async function restoreFromBlobIfNeeded(r) {
  if (globalThis._rydaSnapshotRestored || !process.env.BLOB_READ_WRITE_TOKEN) return null;
  globalThis._rydaSnapshotRestored = true;
  try {
    const res = await list({ prefix: SNAPSHOT_PATH, limit: 1 });
    const blob = res?.blobs?.[0];
    if (!blob?.url) return null;
    const snapRes = await fetch(blob.url, { cache: 'no-store' });
    if (!snapRes.ok) return null;
    const snap = await snapRes.json();
    if (!snap || typeof snap !== 'object') return null;

    const posts = Array.isArray(snap.posts) ? snap.posts : [];
    const deletedIds = Array.isArray(snap.deletedIds) ? snap.deletedIds : [];
    const blobMap = snap.blobMap && typeof snap.blobMap === 'object' ? snap.blobMap : {};

    if (posts.length) globalThis._rydaMemoryPosts = posts;
    deletedIds.forEach(d => globalThis._rydaMemoryDeleted.add(d));
    globalThis._rydaMemoryBlobMap = { ...blobMap, ...globalThis._rydaMemoryBlobMap };

    if (r) {
      if (posts.length) await r.set(POSTS_KEY, JSON.stringify(posts)).catch(() => {});
      if (deletedIds.length) await r.set(DELETED_POSTS_KEY, JSON.stringify(deletedIds)).catch(() => {});
      if (Object.keys(blobMap).length) await r.set(BLOB_MAP_KEY, JSON.stringify(blobMap)).catch(() => {});
    }
    return snap;
  } catch (err) {
    console.warn('Blob snapshot restore failed:', err?.message || err);
    return null;
  }
}

export async function getBlobMap() {
  try {
    const r = await getRedis();
    if (!r) return globalThis._rydaMemoryBlobMap;
    const raw = await r.get(BLOB_MAP_KEY);
    if (!raw) {
      await restoreFromBlobIfNeeded(r);
      return globalThis._rydaMemoryBlobMap;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      globalThis._rydaMemoryBlobMap = parsed;
      return parsed;
    }
    return globalThis._rydaMemoryBlobMap;
  } catch {
    return globalThis._rydaMemoryBlobMap;
  }
}

export async function saveBlobMapEntries(entries = {}) {
  if (!entries || typeof entries !== 'object') return;
  const current = await getBlobMap();
  const next = { ...current, ...entries };
  globalThis._rydaMemoryBlobMap = next;
  try {
    const r = await getRedis();
    if (r) {
      await r.set(BLOB_MAP_KEY, JSON.stringify(next));
      await syncSnapshotToBlob(r);
    }
  } catch (e) {
    console.error('Redis save blob map error:', e);
  }
}

export async function getDeletedIds() {
  try {
    const r = await getRedis();
    if (!r) return Array.from(globalThis._rydaMemoryDeleted);
    let raw = await r.get(DELETED_POSTS_KEY);
    if (!raw) {
      await restoreFromBlobIfNeeded(r);
      raw = await r.get(DELETED_POSTS_KEY).catch(() => null);
    }
    const listArr = raw ? JSON.parse(raw) : [];
    const set = new Set([...listArr, ...globalThis._rydaMemoryDeleted]);
    return Array.from(set);
  } catch (e) {
    console.error('Redis read deleted error:', e);
    return Array.from(globalThis._rydaMemoryDeleted);
  }
}

export async function markAsDeleted(idOrSlug) {
  if (!idOrSlug) return;
  const cleanKey = String(idOrSlug).trim();
  if (!cleanKey) return;

  const dynamicPosts = await getDynamicPosts();
  const foundDynamic = dynamicPosts.find(
    p => p.id === cleanKey || p.slug === cleanKey || (Array.isArray(p.legacySlugs) && p.legacySlugs.includes(cleanKey))
  );
  const foundStatic = STATIC_NEWS.find(
    p => p.id === cleanKey || p.slug === cleanKey || (Array.isArray(p.legacySlugs) && p.legacySlugs.includes(cleanKey))
  );
  const targetPost = foundDynamic || foundStatic;

  const idsToMark = new Set([cleanKey]);
  if (targetPost) {
    if (targetPost.id) idsToMark.add(targetPost.id);
    if (targetPost.slug) idsToMark.add(targetPost.slug);
    if (Array.isArray(targetPost.legacySlugs)) {
      targetPost.legacySlugs.forEach(s => s && idsToMark.add(s));
    }
  }

  for (const k of idsToMark) {
    globalThis._rydaMemoryDeleted.add(k);
  }

  let r = null;
  try {
    r = await getRedis();
    if (r) {
      const current = await getDeletedIds();
      for (const k of idsToMark) {
        if (!current.includes(k)) current.push(k);
      }
      await r.set(DELETED_POSTS_KEY, JSON.stringify(current));
    }
  } catch (e) {
    console.error('Redis save deleted error:', e);
  }

  const filtered = dynamicPosts.filter(
    p => !idsToMark.has(p.id) && !idsToMark.has(p.slug) && !(Array.isArray(p.legacySlugs) && p.legacySlugs.some(s => idsToMark.has(s)))
  );
  if (filtered.length !== dynamicPosts.length) {
    await saveDynamicPosts(filtered);
  } else {
    await syncSnapshotToBlob(r);
  }
}

export async function removeDeletedMark(idOrSlug) {
  if (!idOrSlug) return;
  const cleanKey = String(idOrSlug).trim();
  globalThis._rydaMemoryDeleted.delete(cleanKey);
  try {
    const r = await getRedis();
    if (!r) return;
    const current = await getDeletedIds();
    const filtered = current.filter(d => d !== cleanKey);
    await r.set(DELETED_POSTS_KEY, JSON.stringify(filtered));
    await syncSnapshotToBlob(r);
  } catch (e) {
    console.error('Redis remove deleted error:', e);
  }
}

export async function getDynamicPosts() {
  try {
    const r = await getRedis();
    if (!r) return globalThis._rydaMemoryPosts;
    let raw = await r.get(POSTS_KEY);
    if (!raw) {
      await restoreFromBlobIfNeeded(r);
      raw = await r.get(POSTS_KEY).catch(() => null);
    }
    if (!raw) return globalThis._rydaMemoryPosts;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      globalThis._rydaMemoryPosts = parsed;
      return parsed;
    }
    return globalThis._rydaMemoryPosts;
  } catch (e) {
    console.error('Redis read error:', e);
    return globalThis._rydaMemoryPosts;
  }
}

export async function saveDynamicPosts(posts) {
  globalThis._rydaMemoryPosts = Array.isArray(posts) ? posts : [];
  try {
    const r = await getRedis();
    if (r) {
      await r.set(POSTS_KEY, JSON.stringify(globalThis._rydaMemoryPosts));
    }
    await syncSnapshotToBlob(r);
  } catch (e) {
    console.error('Redis write error:', e);
  }
}

export async function getAllActivePosts() {
  const deletedIds = await getDeletedIds();
  const deletedSet = new Set(deletedIds.map(d => String(d).toLowerCase().trim()));
  const dynamicPosts = await getDynamicPosts();

  const isDeleted = (p) => {
    if (!p) return true;
    if (p.id && deletedSet.has(String(p.id).toLowerCase().trim())) return true;
    if (p.slug && deletedSet.has(String(p.slug).toLowerCase().trim())) return true;
    if (Array.isArray(p.legacySlugs) && p.legacySlugs.some(s => deletedSet.has(String(s).toLowerCase().trim()))) return true;
    return false;
  };

  const activeDynamic = dynamicPosts.filter(p => !isDeleted(p));
  const activeStatic = STATIC_NEWS.filter(p => !isDeleted(p));

  const seenIds = new Set();
  const seenSlugs = new Set();
  const seenTitles = new Set();
  const all = [];

  const normalizeTitle = (t) => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const post of activeDynamic) {
    if (post.id) seenIds.add(String(post.id).toLowerCase());
    if (post.slug) seenSlugs.add(String(post.slug).toLowerCase());
    if (post.title) seenTitles.add(normalizeTitle(post.title));
    all.push(post);
  }

  for (const post of activeStatic) {
    const pId = post.id ? String(post.id).toLowerCase() : '';
    const pSlug = post.slug ? String(post.slug).toLowerCase() : '';
    const pTitle = normalizeTitle(post.title);

    if (!seenIds.has(pId) && (!pSlug || !seenSlugs.has(pSlug)) && (!pTitle || !seenTitles.has(pTitle))) {
      if (pId) seenIds.add(pId);
      if (pSlug) seenSlugs.add(pSlug);
      if (pTitle) seenTitles.add(pTitle);
      all.push(post);
    }
  }

  all.sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0));
  return all;
}

function matchesPostKey(post, clean) {
  if (!post) return false;
  if (post.id && String(post.id).toLowerCase().trim() === clean) return true;
  if (post.slug && String(post.slug).toLowerCase().trim() === clean) return true;
  if (Array.isArray(post.legacySlugs)) {
    if (post.legacySlugs.some(s => String(s).toLowerCase().trim() === clean)) return true;
  }
  return false;
}

export async function getPostByIdOrSlug(idOrSlug) {
  if (!idOrSlug) return null;
  let decoded = String(idOrSlug);
  try { decoded = decodeURIComponent(decoded); } catch {}
  const clean = decoded.replace(/\/+$/, '').toLowerCase().trim();
  if (!clean) return null;

  const deletedIds = await getDeletedIds();
  const deletedSet = new Set(deletedIds.map(d => String(d).toLowerCase().trim()));
  if (deletedSet.has(clean)) return null;

  const isPostDeleted = (p) => (
    deletedSet.has(String(p.id || '').toLowerCase()) ||
    (p.slug && deletedSet.has(String(p.slug).toLowerCase()))
  );

  const dynamicPosts = await getDynamicPosts();
  let found = dynamicPosts.find(p => matchesPostKey(p, clean));

  // Legacy fallback: if URL still has old trailing hash (-mx38puv0) or old "-s-" apostrophe form
  if (!found) {
    const strippedHash = clean.replace(/-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/, '');
    const strippedAlt = strippedHash.replace(/-s-/g, 's-').replace(/-s$/, 's');
    found = dynamicPosts.find(p => {
      const s = String(p.slug || '').toLowerCase().trim();
      return s === strippedHash || s === strippedAlt;
    });
  }

  if (found) {
    return isPostDeleted(found) ? null : found;
  }

  found = STATIC_NEWS.find(p => matchesPostKey(p, clean));
  if (!found) {
    const strippedHash = clean.replace(/-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/, '');
    found = STATIC_NEWS.find(p => String(p.slug || '').toLowerCase().trim() === strippedHash);
  }

  if (found) {
    return isPostDeleted(found) ? null : found;
  }

  return null;
}
