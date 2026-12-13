import { NextResponse } from 'next/server';
import { getPostByIdOrSlug } from '@/lib/postsStore';
import { SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';

function resolveOrigin(request) {
  try {
    const url = new URL(request.url);
    const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host || '').toLowerCase();
    if (host.includes('localhost') || host.includes('127.0.0.1') || host.endsWith('.vercel.app')) {
      const proto = request.headers.get('x-forwarded-proto') || (host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  } catch {}
  return SITE_URL;
}

export async function GET(request, { params }) {
  const rawSlug = params?.slug || '';
  const origin = resolveOrigin(request);
  const post = await getPostByIdOrSlug(rawSlug).catch(() => null);
  if (post && (post.slug || post.id)) {
    const slug = String(post.slug || post.id).replace(/^\/+|\/+$/g, '').trim();
    return NextResponse.redirect(`${origin}/${encodeURIComponent(slug)}`, 301);
  }
  return NextResponse.redirect(`${origin}/newsroom`, {
    status: 307,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
