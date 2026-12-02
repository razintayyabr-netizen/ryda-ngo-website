import { headers } from 'next/headers';
import { permanentRedirect } from 'next/navigation';
import { getPostByIdOrSlug } from '@/lib/postsStore';
import { buildArticleMetadata } from '@/lib/seo';

export const revalidate = 60;

async function resolveBaseUrl() {
  let reqHost = 'rydarohingya.org';
  try {
    const headersList = headers();
    reqHost = headersList.get('host') || headersList.get('x-forwarded-host') || 'rydarohingya.org';
  } catch {}
  const protocol = reqHost.includes('localhost') ? 'http' : 'https';
  return process.env.NEXT_PUBLIC_SITE_URL || `${protocol}://${reqHost}`;
}

export async function generateMetadata({ params }) {
  const post = await getPostByIdOrSlug(params?.slug).catch(() => null);
  if (post && (post.slug || post.id)) {
    permanentRedirect(`/${post.slug || post.id}`);
  }
  const baseUrl = await resolveBaseUrl();
  return buildArticleMetadata(post, baseUrl);
}

export default async function LegacyNewsroomArticleRedirect({ params }) {
  const post = await getPostByIdOrSlug(params?.slug).catch(() => null);
  if (post && (post.slug || post.id)) {
    permanentRedirect(`/${post.slug || post.id}`);
  }
  permanentRedirect('/newsroom');
}
