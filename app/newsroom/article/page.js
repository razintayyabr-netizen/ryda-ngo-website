import { permanentRedirect, redirect } from 'next/navigation';
import { getPostByIdOrSlug } from '@/lib/postsStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ArticleRedirectPage({ searchParams }) {
  const rawId = typeof searchParams?.id === 'string' ? searchParams.id.trim() : '';
  if (!rawId) {
    redirect('/newsroom');
  }

  const post = await getPostByIdOrSlug(rawId).catch(() => null);
  if (post && (post.slug || post.id)) {
    const slug = String(post.slug || post.id).replace(/^\/+|\/+$/g, '').trim();
    permanentRedirect(`/${encodeURIComponent(slug)}`);
  }

  redirect('/newsroom');
}
