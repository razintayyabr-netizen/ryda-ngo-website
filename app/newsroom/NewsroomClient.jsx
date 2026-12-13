'use client';

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Footer from '@/components/Footer';

/* ─── helpers ─────────────────────────────────────────────── */
function fmtDate(iso, style = 'long') {
  try {
    const opts = style === 'short'
      ? { month: 'short', day: 'numeric', year: 'numeric' }
      : { year: 'numeric', month: 'long', day: 'numeric' };
    return new Intl.DateTimeFormat('en-US', opts).format(new Date(iso));
  } catch {
    return iso || '';
  }
}

function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (!t) return '';
  const diff = Date.now() - t;
  const h = Math.floor(diff / 3600000);
  if (h < 1) return 'Just now';
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return fmtDate(iso, 'short');
}

const CAT_ALIASES = { report: 'Reports', article: 'Articles', story: 'Stories', statement: 'Statements', 'media coverage': 'Media' };
function normCat(c) {
  const raw = String(c || '').trim();
  return CAT_ALIASES[raw.toLowerCase()] || raw || 'News';
}

const CAT_TONE = {
  Reports: 'red', 'Field Reports': 'red', Emergency: 'red', Documentation: 'red',
  Stories: 'amber', Campaigns: 'amber', Media: 'amber',
  Articles: 'green', Statements: 'ink', Advocacy: 'ink',
  Training: 'blue', Leadership: 'blue', Research: 'blue', Humanitarian: 'green',
};
const tone = (c) => CAT_TONE[normCat(c)] || 'green';

function readMins(post) {
  const words = String(post.content || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

const postDate = (p) => p.date || p.createdAt;
const hrefOf = (p) => `/${p.slug || p.id}`;

/* ─── icons ───────────────────────────────────────────────── */
const IconSearch = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
);
const IconEye = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12Z" /><circle cx="12" cy="12" r="3.2" /></svg>
);
const IconClock = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
const IconArrow = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
const IconClose = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
);

/* ─── small pieces ────────────────────────────────────────── */
function Kicker({ post }) {
  const c = normCat(post.category);
  return <span className={`nx-kicker nx-tone-${tone(c)}`}>{c}</span>;
}

function Meta({ post, views, compact = false }) {
  return (
    <div className="nx-meta">
      {!compact && post.author && <span className="nx-meta-author">{post.author}</span>}
      <time dateTime={postDate(post)}>{timeAgo(postDate(post))}</time>
      {!compact && <span className="nx-meta-item"><IconClock />{readMins(post)} min read</span>}
      {views > 0 && <span className="nx-meta-item"><IconEye />{views.toLocaleString('en-US')}</span>}
    </div>
  );
}

function Thumb({ post, ratio = 'wide', eager = false }) {
  const c = normCat(post.category);
  const [broken, setBroken] = useState(false);
  if (post.featured_image && !broken) {
    return (
      <div className={`nx-thumb nx-ratio-${ratio}`}>
        <img src={post.featured_image} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(true)} />
      </div>
    );
  }
  return (
    <div className={`nx-thumb nx-ratio-${ratio} nx-thumb-empty nx-tone-bg-${tone(c)}`} aria-hidden="true">
      <span>{c}</span>
    </div>
  );
}

function WriterTools({ post, onDelete, deleting }) {
  return (
    <div className="nx-writer-tools">
      <Link href={`/writer?edit=${encodeURIComponent(post.id || post.slug)}`} onClick={(e) => e.stopPropagation()}>Edit</Link>
      <button type="button" onClick={(e) => onDelete(e, post)} disabled={deleting}>{deleting ? '…' : 'Delete'}</button>
    </div>
  );
}

/* ─── page ────────────────────────────────────────────────── */
export default function NewsroomClient() {
  const searchParams = useSearchParams();
  const [allNews, setAllNews] = useState([]);
  const [activeFilter, setActiveFilter] = useState('');
  const [activeTag, setActiveTag] = useState(searchParams.get('tag') || '');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [loading, setLoading] = useState(true);
  const [isWriter, setIsWriter] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [adminToast, setAdminToast] = useState(null);
  const [viewMap, setViewMap] = useState({});
  const [shown, setShown] = useState(12);
  const [today, setToday] = useState('');

  useEffect(() => {
    setActiveTag(searchParams.get('tag') || '');
    const q = searchParams.get('q');
    if (q !== null) setSearchQuery(q);
  }, [searchParams]);

  useEffect(() => {
    try {
      const token = sessionStorage.getItem('ryda_writer_token') || localStorage.getItem('ryda_writer_token');
      setIsWriter(!!token);
    } catch {}
    try {
      setToday(new Intl.DateTimeFormat('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date()));
    } catch {}
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/posts');
        if (res.ok) {
          const data = await res.json();
          setAllNews(Array.isArray(data) ? data : (data.posts || []));
        }
      } catch (err) {
        console.error('Failed to load news:', err);
      } finally {
        setLoading(false);
      }
    })();
    fetch('/api/views?all=1', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : {}))
      .then(d => setViewMap(d && typeof d === 'object' ? d : {}))
      .catch(() => {});
    const safety = setTimeout(() => setLoading(false), 8000);
    return () => clearTimeout(safety);
  }, []);

  useEffect(() => { setShown(12); }, [activeFilter, activeTag, searchQuery]);

  const handleDelete = async (e, post) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Permanently delete post:\n"${post.title}"?\n\nThis will remove it from the live website immediately.`)) return;
    setDeletingId(post.id);
    try {
      const token = sessionStorage.getItem('ryda_writer_token') || localStorage.getItem('ryda_writer_token') || '';
      const res = await fetch(`/api/posts/${encodeURIComponent(post.id || post.slug)}`, {
        method: 'DELETE',
        headers: { 'x-writer-token': token },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setAllNews(prev => prev.filter(p => p.id !== post.id && p.slug !== post.slug));
      setAdminToast(`Deleted “${post.title}”.`);
      setTimeout(() => setAdminToast(null), 3500);
    } catch (err) {
      alert('Could not delete post: ' + (err.message || 'Unknown error'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleLogout = () => {
    if (!confirm('Log out from Writer Mode?')) return;
    try { sessionStorage.removeItem('ryda_writer_token'); } catch {}
    try { localStorage.removeItem('ryda_writer_token'); } catch {}
    setIsWriter(false);
  };

  const sorted = useMemo(
    () => [...allNews].sort((a, b) => new Date(postDate(b) || 0) - new Date(postDate(a) || 0)),
    [allNews]
  );

  // Sections that actually have posts, most used first
  const categories = useMemo(() => {
    const counts = {};
    sorted.forEach(p => { const c = normCat(p.category); counts[c] = (counts[c] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [sorted]);

  const q = searchQuery.trim().toLowerCase();
  const tagQ = activeTag.toLowerCase().replace(/^#+/, '').trim();
  const filtered = sorted.filter(n => {
    if (activeFilter && normCat(n.category) !== activeFilter) return false;
    if (tagQ && !(Array.isArray(n.tags) && n.tags.some(t => String(t).toLowerCase().replace(/^#+/, '').includes(tagQ)))) return false;
    if (!q) return true;
    return [n.title, n.summary, n.category, n.author, ...(Array.isArray(n.tags) ? n.tags : [])]
      .some(v => v && String(v).toLowerCase().includes(q));
  });

  const isFront = !activeFilter && !tagQ && !q;
  const withImg = sorted.filter(p => p.featured_image);
  const lead = isFront ? (withImg[0] || sorted[0]) : null;
  const side = isFront ? sorted.filter(p => p !== lead).slice(0, 4) : [];
  const used = new Set([lead, ...side].filter(Boolean).map(p => p.id));
  const stories = isFront ? sorted.filter(p => normCat(p.category) === 'Stories' && p.featured_image && !used.has(p.id)).slice(0, 8) : [];
  const mostRead = [...sorted]
    .filter(p => (viewMap[p.id] || 0) > 0)
    .sort((a, b) => (viewMap[b.id] || 0) - (viewMap[a.id] || 0))
    .slice(0, 5);
  const latest = isFront ? sorted.filter(p => !used.has(p.id)) : filtered;
  const visible = latest.slice(0, shown);

  const chip = (key, label) => (
    <button
      key={key || 'all'}
      type="button"
      role="tab"
      aria-selected={activeFilter === key}
      className={`nx-chip ${activeFilter === key ? 'is-active' : ''}`}
      onClick={() => { setActiveFilter(key); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
    >
      {label}
    </button>
  );

  return (
    <>
      {adminToast && <div className="nx-toast" role="status">{adminToast}</div>}

      {isWriter && (
        <div className="nx-writer-bar">
          <span className="nx-writer-badge">Writer mode</span>
          <span className="nx-writer-note">You can edit or delete posts from this page.</span>
          <div className="nx-writer-actions">
            <Link href="/writer" className="nx-btn nx-btn-primary nx-btn-sm">＋ Create new post</Link>
            <button type="button" className="nx-btn nx-btn-ghost nx-btn-sm" onClick={handleLogout}>Log out</button>
          </div>
        </div>
      )}

      <main className="nx">
        <header className="nx-masthead">
          <div className="nx-wrap">
            <div className="nx-dateline">
              <span>{today}</span>
              <span className="nx-dateline-place">Cox&apos;s Bazar · Arakan</span>
            </div>
            <h1 className="nx-title">The RYDA Newsroom</h1>
            <p className="nx-tagline">Reports, survivor stories and statements from the Rohingya camps and Arakan, written by Rohingya youth.</p>
          </div>
        </header>

        <nav className="nx-bar" aria-label="Newsroom sections">
          <div className="nx-wrap nx-bar-inner">
            <div className="nx-chips" role="tablist" aria-label="Sections">
              {chip('', 'Top stories')}
              {categories.map(c => chip(c, c))}
            </div>
            <label className="nx-search">
              <IconSearch />
              <input
                type="search"
                placeholder="Search the newsroom"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search the newsroom"
              />
            </label>
          </div>
        </nav>

        <div className="nx-wrap">
          {loading && (
            <div className="nx-skeleton" aria-busy="true" aria-label="Loading stories">
              <div className="nx-sk nx-sk-lead" />
              <div className="nx-sk-col">{[1, 2, 3].map(i => <div className="nx-sk nx-sk-row" key={i} />)}</div>
            </div>
          )}

          {!loading && sorted.length === 0 && (
            <div className="nx-empty"><p>No stories have been published yet.</p></div>
          )}

          {!loading && lead && (
            <section className="nx-front" aria-label="Top stories">
              <article className="nx-lead">
                <Link href={hrefOf(lead)} className="nx-lead-link">
                  <Thumb post={lead} ratio="lead" eager />
                  <div className="nx-lead-body">
                    <Kicker post={lead} />
                    <h2 className="nx-lead-title">{lead.title}</h2>
                    {lead.summary && <p className="nx-lead-summary">{lead.summary}</p>}
                    <Meta post={lead} views={viewMap[lead.id]} />
                  </div>
                </Link>
                {isWriter && <WriterTools post={lead} onDelete={handleDelete} deleting={deletingId === lead.id} />}
              </article>

              <div className="nx-side">
                <h2 className="nx-section-label">Top headlines</h2>
                {side.map(p => (
                  <article className="nx-side-item" key={p.id}>
                    <Link href={hrefOf(p)} className="nx-side-link">
                      <div className="nx-side-text">
                        <Kicker post={p} />
                        <h3>{p.title}</h3>
                        <Meta post={p} views={viewMap[p.id]} compact />
                      </div>
                      <Thumb post={p} ratio="square" />
                    </Link>
                    {isWriter && <WriterTools post={p} onDelete={handleDelete} deleting={deletingId === p.id} />}
                  </article>
                ))}
              </div>
            </section>
          )}

          {!loading && stories.length > 0 && (
            <section className="nx-stories" aria-label="Human stories">
              <div className="nx-section-head">
                <h2 className="nx-section-title">Human stories</h2>
                <button type="button" className="nx-link-btn" onClick={() => setActiveFilter('Stories')}>All stories <IconArrow /></button>
              </div>
              <div className="nx-stories-track">
                {stories.map(p => (
                  <Link href={hrefOf(p)} className="nx-story" key={p.id}>
                    <img src={p.featured_image} alt="" loading="lazy" decoding="async" />
                    <div className="nx-story-shade" />
                    <div className="nx-story-text">
                      <span className="nx-story-kicker">Story</span>
                      <h3>{p.title}</h3>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {!loading && sorted.length > 0 && (
            <section className="nx-main">
              {!(isFront && latest.length === 0) && (<div className="nx-latest">
                <div className="nx-section-head">
                  <h2 className="nx-section-title">
                    {isFront ? 'Latest' : q ? `Results for “${searchQuery.trim()}”` : tagQ ? `Tagged “${activeTag}”` : activeFilter}
                  </h2>
                  {!isFront && (
                    <span className="nx-count">{filtered.length} {filtered.length === 1 ? 'story' : 'stories'}</span>
                  )}
                </div>

                {(tagQ || q || activeFilter) && (
                  <div className="nx-active-filters">
                    {activeFilter && <button type="button" className="nx-pill" onClick={() => setActiveFilter('')}>{activeFilter} <IconClose /></button>}
                    {tagQ && <button type="button" className="nx-pill" onClick={() => setActiveTag('')}>#{activeTag} <IconClose /></button>}
                    {q && <button type="button" className="nx-pill" onClick={() => setSearchQuery('')}>“{searchQuery.trim()}” <IconClose /></button>}
                  </div>
                )}

                {visible.length === 0 && (
                  <div className="nx-empty">
                    <p>Nothing matches that yet.</p>
                    <button type="button" className="nx-btn nx-btn-outline" onClick={() => { setActiveFilter(''); setActiveTag(''); setSearchQuery(''); }}>Show all stories</button>
                  </div>
                )}

                <div className="nx-list">
                  {visible.map((p, i) => (
                    <article className={`nx-row ${!isFront && i === 0 && p.featured_image ? 'nx-row-feature' : ''}`} key={p.id}>
                      <Link href={hrefOf(p)} className="nx-row-link">
                        <Thumb post={p} ratio={!isFront && i === 0 ? 'lead' : 'wide'} />
                        <div className="nx-row-body">
                          <Kicker post={p} />
                          <h3 className="nx-row-title">{p.title}</h3>
                          {p.summary && <p className="nx-row-summary">{p.summary}</p>}
                          <Meta post={p} views={viewMap[p.id]} />
                        </div>
                      </Link>
                      {isWriter && <WriterTools post={p} onDelete={handleDelete} deleting={deletingId === p.id} />}
                    </article>
                  ))}
                </div>

                {latest.length > shown && (
                  <div className="nx-more">
                    <button type="button" className="nx-btn nx-btn-outline" onClick={() => setShown(s => s + 12)}>
                      Load more stories
                    </button>
                  </div>
                )}
              </div>)}

              <aside className="nx-aside" aria-label="Most read">
                {mostRead.length > 0 && (
                  <div className="nx-mostread">
                    <h2 className="nx-section-label">Most read</h2>
                    <ol>
                      {mostRead.map((p, i) => (
                        <li key={p.id}>
                          <span className="nx-rank">{i + 1}</span>
                          <Link href={hrefOf(p)}>
                            <span className="nx-mr-title">{p.title}</span>
                            <span className="nx-mr-meta"><IconEye />{(viewMap[p.id] || 0).toLocaleString('en-US')} views</span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                <div className="nx-about-card">
                  <h2>Reporting from the camps</h2>
                  <p>RYDA documents rights violations and shares the voices of Rohingya families in Bangladesh and Myanmar.</p>
                  <Link href="/#contact" className="nx-btn nx-btn-primary nx-btn-block">Send us a tip or story</Link>
                  <a href="/feed.xml" className="nx-rss">Follow with RSS</a>
                </div>
              </aside>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
