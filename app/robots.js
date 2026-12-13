export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/api/image/'],
        disallow: ['/writer', '/api/'],
      },
    ],
    sitemap: 'https://rydarohingya.org/sitemap.xml',
  };
}
