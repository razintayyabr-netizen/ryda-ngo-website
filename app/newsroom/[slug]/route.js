import { NextResponse } from 'next/server';
import { getPostByIdOrSlug } from '@/lib/postsStore';
import { SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const rawSlug = params?.slug || '';
  const post = await getPostByIdOrSlug(rawSlug).catch(() => null);
  const target = post && (post.slug || post.id)
    ? `${SITE_URL}/${post.slug || post.id}`
    : `${SITE_URL}/newsroom`;
  return NextResponse.redirect(target, 301);
}
