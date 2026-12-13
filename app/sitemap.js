import { getAllActivePosts } from '@/lib/postsStore';
import { SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function sitemap() {
  const baseUrl = SITE_URL;

  const staticEntries = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/newsroom`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/sitemap`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ];

  let postEntries = [];
  try {
    const posts = await getAllActivePosts();
    postEntries = posts.map(post => {
      const slug = encodeURIComponent(String(post.slug || post.id || '').replace(/^\/+|\/+$/g, '').trim());
      return {
        url: `${baseUrl}/${slug}`,
        lastModified: post.updatedAt || post.date || post.createdAt ? new Date(post.updatedAt || post.date || post.createdAt) : new Date(),
        changeFrequency: 'weekly',
        priority: 0.85,
      };
    });
  } catch (e) {
    console.error('Error loading posts for sitemap:', e);
  }

  return [...staticEntries, ...postEntries];
}
