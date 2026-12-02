import Link from 'next/link';
import Footer from '@/components/Footer';
import { getAllActivePosts } from '@/lib/postsStore';
import { SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Sitemap — RYDA',
  description: 'Site navigation and directory of pages and published articles for the Rohingya Youth Development Association (RYDA).',
  alternates: {
    canonical: 'https://rydarohingya.org/sitemap',
  },
};

export default async function Sitemap() {
  const baseUrl = SITE_URL;
  const posts = await getAllActivePosts().catch(() => []);

  const links = [
    { href: '/', url: baseUrl, label: 'Home' },
    { href: '/about', url: `${baseUrl}/about`, label: 'About RYDA' },
    { href: '/newsroom', url: `${baseUrl}/newsroom`, label: 'Newsroom & Articles' },
    { href: '/feed.xml', url: `${baseUrl}/feed.xml`, label: 'RSS News Feed' },
    { href: '/sitemap.xml', url: `${baseUrl}/sitemap.xml`, label: 'XML Sitemap' },
  ];

  return (
    <>
      <main style={{
        minHeight: '80vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 20px',
        background: '#FFFFFF'
      }}>
        <div style={{
          maxWidth: '720px',
          width: '100%',
          textAlign: 'center'
        }}>
          <span style={{
            display: 'inline-flex',
            padding: '6px 14px',
            borderRadius: '999px',
            border: '1px solid rgba(37, 99, 235, 0.2)',
            background: 'rgba(37, 99, 235, 0.06)',
            color: '#2563EB',
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: '0.72rem',
            fontWeight: 600,
            letterSpacing: '0.12em',
            textTransform: 'uppercase'
          }}>Sitemap</span>
          <h1 style={{
            fontFamily: '"Outfit", sans-serif',
            fontSize: '2.4rem',
            fontWeight: 800,
            color: '#0F172A',
            marginTop: '16px',
            marginBottom: '40px'
          }}>Site Navigation</h1>
          <ul style={{
            listStyle: 'none',
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            textAlign: 'left'
          }}>
            {links.map(link => (
              <li key={link.href}>
                <Link href={link.href} style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '20px 24px',
                  borderRadius: '16px',
                  border: '1px solid rgba(15, 23, 42, 0.08)',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  textDecoration: 'none',
                  fontFamily: '"Outfit", sans-serif',
                  fontSize: '1.05rem',
                  fontWeight: 600,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)'
                }}>{link.label}
                  <span style={{ color: '#94A3B8', fontSize: '0.8rem', fontFamily: '"JetBrains Mono", monospace' }}>{link.url}</span>
                </Link>
              </li>
            ))}
          </ul>

          {posts.length > 0 && (
            <div style={{ marginTop: '48px', textAlign: 'left' }}>
              <h2 style={{
                fontFamily: '"Outfit", sans-serif',
                fontSize: '1.35rem',
                fontWeight: 700,
                color: '#0F172A',
                marginBottom: '16px'
              }}>Published Articles ({posts.length})</h2>
              <ul style={{
                listStyle: 'none',
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}>
                {posts.map(p => (
                  <li key={p.id || p.slug}>
                    <Link href={`/${p.slug || p.id}`} style={{
                      display: 'block',
                      padding: '14px 18px',
                      borderRadius: '12px',
                      border: '1px solid rgba(15, 23, 42, 0.08)',
                      background: '#F8FAFC',
                      color: '#0B4D41',
                      textDecoration: 'none',
                      fontWeight: 600,
                      fontSize: '0.96rem',
                    }}>
                      {p.title}
                      <span style={{ display: 'block', marginTop: '4px', color: '#64748B', fontSize: '0.76rem', fontFamily: '"JetBrains Mono", monospace', wordBreak: 'break-all' }}>
                        {baseUrl}/{p.slug || p.id}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
