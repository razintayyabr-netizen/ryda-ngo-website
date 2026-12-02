import { headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import STATIC_NEWS from '@/lib/staticNews';
import { getPostByIdOrSlug } from '@/lib/postsStore';
import {
  RESERVED_SLUGS,
  SITE_URL,
  buildArticleJsonLd,
  buildArticleMetadata,
  getArticleCanonicalUrl,
  normalizeArticleContentHtml,
  normalizeTags,
} from '@/lib/seo';
import ArticleClient from '@/app/newsroom/[slug]/ArticleClient';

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

async function getPost(slugOrId) {
  try {
    const post = await getPostByIdOrSlug(slugOrId);
    if (post) return post;
  } catch {}
  return null;
}

export async function generateMetadata({ params }) {
  const rawSlug = params?.slug || '';
  let decoded = rawSlug;
  try { decoded = decodeURIComponent(rawSlug); } catch {}
  const cleanSlug = decoded.replace(/\/+$/, '').toLowerCase().trim();
  if (!cleanSlug || cleanSlug.includes('.') || RESERVED_SLUGS.has(cleanSlug)) {
    return {};
  }

  const baseUrl = await resolveBaseUrl();
  const post = await getPost(decoded);
  if (post) {
    const canonicalSlug = (post.slug || post.id || '').trim();
    if (canonicalSlug && cleanSlug !== canonicalSlug.toLowerCase()) {
      permanentRedirect(`/${canonicalSlug}`);
    }
  }
  return buildArticleMetadata(post, baseUrl);
}

export async function generateStaticParams() {
  return STATIC_NEWS.filter(p => p.slug).map(post => ({ slug: post.slug }));
}

export default async function RootArticlePage({ params }) {
  const rawSlug = params?.slug || '';
  let decoded = rawSlug;
  try { decoded = decodeURIComponent(rawSlug); } catch {}
  const cleanSlug = decoded.replace(/\/+$/, '').toLowerCase().trim();

  if (!cleanSlug || cleanSlug.includes('.') || RESERVED_SLUGS.has(cleanSlug)) {
    notFound();
  }

  const post = await getPost(decoded);
  if (!post) {
    notFound();
  }

  const canonicalSlug = (post.slug || post.id || '').trim();
  if (canonicalSlug && cleanSlug !== canonicalSlug.toLowerCase()) {
    permanentRedirect(`/${canonicalSlug}`);
  }

  const baseUrl = await resolveBaseUrl();
  const normalizedPost = {
    ...post,
    slug: canonicalSlug,
    tags: normalizeTags(post.tags),
    content: normalizeArticleContentHtml(post.content, post.title),
  };

  const canonicalUrl = getArticleCanonicalUrl(normalizedPost, SITE_URL);
  const jsonLd = buildArticleJsonLd(normalizedPost, baseUrl);

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <ArticleClient post={normalizedPost} slug={canonicalSlug} canonicalUrl={canonicalUrl} />
    </>
  );
}
