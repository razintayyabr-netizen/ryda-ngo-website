import { NextResponse } from 'next/server';
import { getAllActivePosts } from '@/lib/postsStore';
import {
  ORGANIZATION_NAME,
  SITE_URL,
  buildMetaDescription,
  getArticleCanonicalUrl,
  normalizeTags,
  resolvePostImages,
} from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function escXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const posts = await getAllActivePosts().catch(() => []);
  const itemsXml = posts.slice(0, 50).map(post => {
    const link = getArticleCanonicalUrl(post, SITE_URL);
    const pubDate = new Date(post.date || post.createdAt || Date.now()).toUTCString();
    const desc = buildMetaDescription(post, 220);
    const tags = normalizeTags(post.tags);
    const images = resolvePostImages(post, SITE_URL);
    const primaryImg = images[0];
    const cats = [post.category, ...tags].filter(Boolean);

    return `
    <item>
      <title>${escXml(post.title)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="true">${escXml(link)}</guid>
      <pubDate>${escXml(pubDate)}</pubDate>
      <author>ryda.rohingya@gmail.com (${escXml(post.author || 'RYDA Team')})</author>
      ${cats.map(c => `<category>${escXml(c)}</category>`).join('\n      ')}
      <description>${escXml(desc)}</description>
      ${primaryImg?.url ? `<enclosure url="${escXml(primaryImg.url)}" type="${escXml(primaryImg.type || 'image/jpeg')}" />` : ''}
    </item>`;
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escXml(ORGANIZATION_NAME)} — Newsroom</title>
    <link>${escXml(SITE_URL)}</link>
    <atom:link href="${escXml(`${SITE_URL}/feed.xml`)}" rel="self" type="application/rss+xml" />
    <description>Human rights documentation, survivor stories, emergency updates, and reports from RYDA.</description>
    <language>en-us</language>
    <lastBuildDate>${escXml(new Date().toUTCString())}</lastBuildDate>
    ${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
