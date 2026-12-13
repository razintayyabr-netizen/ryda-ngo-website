import Link from 'next/link';
import * as store from '@/lib/postsStore';
import STATIC_NEWS from '@/lib/staticNews';
import { photoUrl, photoSrcSet } from '@/lib/photo';

function stripHtml(html = '') {
  return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function fmtDate(d) {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function loadPosts() {
  try {
    const fn = store.getAllActivePosts;
    if (typeof fn === 'function') {
      const posts = await Promise.race([
        fn(),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      if (Array.isArray(posts) && posts.length) return posts;
    }
  } catch (err) {
    console.error('Home news load failed:', err);
  }
  return [...STATIC_NEWS].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

export default async function LatestNews() {
  const posts = (await loadPosts())
    .filter((p) => p && p.title)
    .slice(0, 6);

  if (!posts.length) return null;
  const [lead, ...rest] = posts;
  const leadHref = `/${lead.slug || lead.id}`;
  const leadSummary = lead.summary || lead.excerpt || stripHtml(lead.content).slice(0, 220);

  return (
    <section className="hm-section hm-news" id="newsroom" aria-labelledby="hm-news-title">
      <div className="hm-wrap">
        <div className="hm-head hm-head-row">
          <div>
            <span className="hm-eyebrow">Newsroom</span>
            <h2 id="hm-news-title">Latest from the field</h2>
          </div>
          <Link href="/newsroom" className="hm-link-arrow">All stories <span aria-hidden="true">→</span></Link>
        </div>

        <div className="hm-news-grid">
          <Link href={leadHref} className="hm-news-lead">
            {lead.featured_image && (
              <div className="hm-news-img">
                <img src={photoUrl(lead.featured_image, 800)} srcSet={photoSrcSet(lead.featured_image, [480, 800, 1200])} sizes="(min-width: 960px) 55vw, 100vw" alt="" loading="lazy" decoding="async" width="800" height="500" />
              </div>
            )}
            <div className="hm-news-body">
              <div className="hm-news-meta">
                {lead.category && <span className="hm-chip">{lead.category}</span>}
                <time dateTime={lead.date || ''}>{fmtDate(lead.date || lead.createdAt)}</time>
              </div>
              <h3>{lead.title}</h3>
              {leadSummary && <p>{leadSummary}</p>}
            </div>
          </Link>

          <div className="hm-news-list">
            {rest.slice(0, 4).map((p) => (
              <Link key={p.id || p.slug} href={`/${p.slug || p.id}`} className="hm-news-item">
                {p.featured_image && (
                  <div className="hm-news-thumb">
                    <img src={photoUrl(p.featured_image, 320)} alt="" loading="lazy" decoding="async" width="160" height="120" />
                  </div>
                )}
                <div>
                  <div className="hm-news-meta">
                    {p.category && <span className="hm-chip hm-chip-sm">{p.category}</span>}
                    <time dateTime={p.date || ''}>{fmtDate(p.date || p.createdAt)}</time>
                  </div>
                  <h4>{p.title}</h4>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
