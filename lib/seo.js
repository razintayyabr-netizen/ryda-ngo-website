export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://rydarohingya.org').replace(/\/+$/, '');
export const SITE_NAME = 'RYDA — Rohingya Youth Development Association';
export const SITE_SHORT_NAME = 'RYDA';
export const ORGANIZATION_NAME = 'Rohingya Youth Development Association';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/ryda-og-default.jpg`;
export const LOGO_PNG_URL = `${SITE_URL}/assets/ryda-logo.png`;

export const RESERVED_SLUGS = new Set([
  'about',
  'newsroom',
  'sitemap',
  'writer',
  'api',
  'assets',
  'feed',
  'feed.xml',
  'rss',
  'rss.xml',
  'robots.txt',
  'sitemap.xml',
  'favicon.ico',
  'tag',
  'category',
  'author',
]);

export function decodeBasicEntities(str = '') {
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#8217;|&rsquo;/gi, "'")
    .replace(/&#8216;|&lsquo;/gi, "'")
    .replace(/&#8220;|&ldquo;|&#8221;|&rdquo;/gi, '"')
    .replace(/&#8211;|&ndash;/gi, '–')
    .replace(/&#8212;|&mdash;/gi, '—')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

export function stripHtml(html = '') {
  return decodeBasicEntities(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convert an article headline or custom slug into a clean, lowercase,
 * keyword-friendly SEO URL slug (no random IDs, no trailing hyphens).
 */
export function slugifyTitle(input = '', { stripTrailingHash = false } = {}) {
  let text = decodeBasicEntities(String(input || ''))
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]s\b/gi, 's')
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  if (stripTrailingHash) {
    // Strip legacy base36 timestamp suffixes like -mx38puv0 or -mwt505hk (7-9 alnum chars containing digits)
    text = text.replace(/-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/, '');
  }

  return text || 'article';
}

/**
 * Generate a unique SEO slug for a post, avoiding collisions with reserved routes
 * and other active posts. Appends -2, -3 only if an exact duplicate exists.
 */
export function generateUniqueSlug(titleOrSlug, existingPosts = [], excludeId = null) {
  let base = slugifyTitle(titleOrSlug, { stripTrailingHash: false });
  if (RESERVED_SLUGS.has(base)) {
    base = `${base}-article`;
  }

  const used = new Set();
  for (const p of existingPosts) {
    if (!p) continue;
    if (excludeId && (p.id === excludeId || p.slug === excludeId)) continue;
    if (p.slug) used.add(String(p.slug).toLowerCase().trim());
  }

  let candidate = base;
  let n = 2;
  while (used.has(candidate) || RESERVED_SLUGS.has(candidate)) {
    candidate = `${base}-${n}`;
    n++;
  }
  return candidate;
}

/**
 * Normalize raw tags from either comma-separated strings, space-separated #hashtags,
 * or arrays into clean individual keywords (no # prefix, proper spacing).
 */
export function normalizeTags(rawTags) {
  const list = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
      ? [rawTags]
      : [];

  const tokens = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'string') continue;
    const str = entry.trim();
    if (!str) continue;

    // Split on commas first; if a chunk has multiple #hashtags separated by spaces, split those too
    const commaParts = str.split(',');
    for (const part of commaParts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const hashParts = trimmed.includes('#')
        ? trimmed.split(/(?=#)|\s+#/).map(s => s.replace(/^#+/, '').trim()).filter(Boolean)
        : [trimmed];

      for (let tag of hashParts) {
        tag = tag.replace(/^#+/, '').replace(/\s+/g, ' ').trim();
        if (!tag) continue;
        // Expand CamelCase / PascalCase single hashtag tokens (e.g. RohingyaRefugees -> Rohingya Refugees)
        if (!tag.includes(' ') && /[a-z][A-Z]/.test(tag)) {
          tag = tag
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
            .trim();
        }
        tokens.push(tag);
      }
    }
  }

  const seen = new Set();
  const out = [];
  for (const t of tokens) {
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

/**
 * Build a clean SEO meta description (max ~160 chars on a word boundary).
 */
export function buildMetaDescription(post, maxLen = 160) {
  if (!post) {
    return 'Read human rights documentation, survivor stories, reports, and updates from the Rohingya Youth Development Association (RYDA).';
  }
  const raw = String(post.seoDescription || post.summary || stripHtml(post.content || '')).replace(/\s+/g, ' ').trim();
  if (!raw) {
    return 'Read the latest report and story from the Rohingya Youth Development Association (RYDA).';
  }
  if (raw.length <= maxLen) return raw;
  const cut = raw.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 90 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:!?\-\s]+$/, '') + '…';
}

/**
 * Compute reading time in minutes (200 wpm) and word count.
 */
export function getArticleReadingStats(post) {
  if (!post) return { wordCount: 0, readTimeMinutes: 1 };
  const text = stripHtml(`${post.summary || ''} ${post.content || ''}`);
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));
  return { wordCount, readTimeMinutes };
}

/**
 * Clean & structure writer-produced HTML into semantic <p>, <h2>, <h3>,
 * <blockquote>, <figure>, and ensure every <img> has descriptive alt text.
 */
export function normalizeArticleContentHtml(rawHtml = '', fallbackTitle = 'RYDA Article Photo') {
  let html = String(rawHtml || '').trim();
  if (!html) return '<p><em>Content not available.</em></p>';

  // Remove writer UI controls and contenteditable attributes
  html = html
    .replace(/<div class="inline-fig-controls"[\s\S]*?<\/div>/gi, '')
    .replace(/\scontenteditable="(?:true|false)"/gi, '');

  // Wrap bare leading text (before the first block tag) in a <p>
  if (!/^\s*<(?:p|div|h[1-6]|blockquote|figure|ul|ol|hr)\b/i.test(html)) {
    const firstBlockIdx = html.search(/<(?:p|div|h[1-6]|blockquote|figure|ul|ol|hr)\b/i);
    if (firstBlockIdx > 0) {
      const lead = html.slice(0, firstBlockIdx).trim();
      if (lead) {
        html = `<p>${lead}</p>` + html.slice(firstBlockIdx);
      }
    } else if (firstBlockIdx === -1) {
      // Plain text with possible line breaks
      const parts = html.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
      html = parts.map(p => `<p>${p.replace(/\n/g, '<br />')}</p>`).join('');
    }
  }

  // Remove empty spacer blocks like <div><br></div> or <p>&nbsp;</p>
  html = html
    .replace(/<(?:div|p)>\s*(?:<br\s*\/?>|&nbsp;|\u00a0)*\s*<\/(?:div|p)>/gi, '')
    .replace(/^(?:\s*<br\s*\/?>)+/gi, '');

  // Repeatedly unwrap/convert plain <div>...</div> blocks (handling nested <div> wrappers from mobile paste)
  for (let pass = 0; pass < 4; pass++) {
    const prev = html;
    html = html.replace(/<div>([\s\S]*?)<\/div>/gi, (match, inner) => {
      const trimmed = inner.trim().replace(/^(?:<br\s*\/?>|\s|&nbsp;|\u00a0)+/gi, '').trim();
      if (!trimmed) return '';
      if (/<(?:p|div|h[1-6]|blockquote|figure|ul|ol|table|section)\b/i.test(trimmed)) {
        // Unwrap plain container div so inner semantic blocks sit at top level
        return trimmed;
      }
      return `<p>${trimmed}</p>`;
    });
    if (html === prev) break;
  }

  // Wrap any newly exposed bare text between block tags in <p>
  html = html.replace(/<\/(?:p|h[1-6]|blockquote|figure|ul|ol)>\s*([^<][^<]*(?:<(?!\/?(?:p|div|h[1-6]|blockquote|figure|ul|ol|table|section)\b)[^>]*>[^<]*)*)/gi, (full, trailing) => {
    const t = trailing.trim();
    if (!t) return full.replace(trailing, '');
    return full.slice(0, full.length - trailing.length) + `<p>${t}</p>`;
  });

  // Ensure every <figure> <img> without alt gets figcaption text or fallbackTitle
  html = html.replace(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/gi, (full, attrs, body) => {
    const capMatch = body.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i);
    const capText = capMatch ? stripHtml(capMatch[1]).slice(0, 160) : '';
    const altText = (capText || fallbackTitle || 'Article photo').replace(/"/g, '&quot;');
    const updatedBody = body.replace(/<img\b([^>]*)>/gi, (imgTag, imgAttrs) => {
      if (/\balt=(["'])(?:(?!\1).)+\1/i.test(imgAttrs)) return imgTag;
      const cleanedAttrs = imgAttrs.replace(/\balt=(["'])\s*\1/i, '').trim();
      return `<img ${cleanedAttrs} alt="${altText}" loading="lazy">`;
    });
    return `<figure${attrs}>${updatedBody}</figure>`;
  });

  // Ensure any remaining standalone <img> tags also have a non-empty alt
  const safeAlt = String(fallbackTitle || 'Article photo').replace(/"/g, '&quot;');
  html = html.replace(/<img\b([^>]*)>/gi, (imgTag, imgAttrs) => {
    if (/\balt=(["'])(?:(?!\1).)+\1/i.test(imgAttrs)) return imgTag;
    const cleanedAttrs = imgAttrs.replace(/\balt=(["'])\s*\1/i, '').trim();
    return `<img ${cleanedAttrs} alt="${safeAlt}">`;
  });

  return html.trim();
}

export function inferImageMime(url = '', explicitType = '') {
  if (explicitType) return explicitType;
  const clean = String(url).split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

export function toAbsoluteImageUrl(rawUrl, baseUrl = SITE_URL) {
  let url = typeof rawUrl === 'string' ? rawUrl.trim() : (rawUrl?.url || '').trim();
  if (!url) return '';
  if (url.includes('/api/image/')) {
    url = url.replace(/\/+$/, '');
    if (!url.match(/\.(jpg|jpeg|png|webp|gif|avif)$/i)) {
      url = `${url}.jpg`;
    }
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = `${baseUrl.replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return url;
}

/**
 * Resolve all valid images for a post with dimensions, mime type, and alt text.
 */
export function resolvePostImages(post, baseUrl = SITE_URL) {
  const entries = [];
  const seen = new Set();

  const pushEntry = (item) => {
    if (!item) return;
    const rawUrl = typeof item === 'string' ? item : item.url;
    const absUrl = toAbsoluteImageUrl(rawUrl, baseUrl);
    if (!absUrl || seen.has(absUrl)) return;
    seen.add(absUrl);

    const caption = typeof item === 'object' ? (item.caption || '') : '';
    const alt = (typeof item === 'object' && item.alt) || caption || post?.title || SITE_NAME;
    const width = (typeof item === 'object' && Number(item.width)) || 1200;
    const height = (typeof item === 'object' && Number(item.height)) || 630;
    const type = inferImageMime(absUrl, typeof item === 'object' ? item.type : '');

    entries.push({ url: absUrl, secureUrl: absUrl, width, height, type, alt, caption });
  };

  if (post) {
    if (Array.isArray(post.images) && post.images.length > 0) {
      post.images.forEach(pushEntry);
    }
    if (post.featured_image) {
      pushEntry(post.featured_image);
    }
  }

  if (entries.length === 0) {
    entries.push({
      url: DEFAULT_OG_IMAGE,
      secureUrl: DEFAULT_OG_IMAGE,
      width: 1200,
      height: 630,
      type: 'image/jpeg',
      alt: post?.title || SITE_NAME,
      caption: '',
    });
  }

  return entries;
}

/**
 * Return the canonical article path `/slug` (root-level clean permalink).
 */
export function getArticlePath(post) {
  if (!post) return '/newsroom';
  const slug = post.slug || post.id;
  return `/${encodeURIComponent(slug)}`;
}

/**
 * Return full canonical article URL `https://rydarohingya.org/slug`.
 */
export function getArticleCanonicalUrl(post, baseUrl = SITE_URL) {
  const cleanBase = (baseUrl || SITE_URL).replace(/\/+$/, '');
  if (!post) return cleanBase;
  const slug = post.slug || post.id;
  return `${cleanBase}/${slug}`;
}

/**
 * Build Next.js Metadata for an article page matching Rank Math SEO structure.
 */
export function buildArticleMetadata(post, baseUrl = SITE_URL) {
  const cleanBase = (baseUrl || SITE_URL).replace(/\/+$/, '');

  if (!post) {
    return {
      title: { absolute: `Article Not Found — ${SITE_SHORT_NAME}` },
      description: 'The requested article could not be found on RYDA.',
      robots: { index: false, follow: true },
    };
  }

  const seoTitle = (post.seoTitle || post.title || 'Article').trim();
  const seoDescription = buildMetaDescription(post, 160);
  const canonicalUrl = getArticleCanonicalUrl(post, cleanBase);
  const tags = normalizeTags(post.tags);
  const category = (post.category || 'Articles').trim();
  const authorName = (post.author || 'RYDA Team').trim();
  const publishedIso = post.date || post.createdAt || new Date().toISOString();
  const modifiedIso = post.updatedAt || publishedIso;
  const { readTimeMinutes } = getArticleReadingStats(post);
  const images = resolvePostImages(post, cleanBase);
  const primaryImage = images[0];

  const keywordList = [
    ...(post.focusKeyword ? [String(post.focusKeyword).trim()] : []),
    ...tags,
    category,
    'RYDA',
    'Rohingya',
  ].filter(Boolean);
  const uniqueKeywords = Array.from(new Set(keywordList));

  return {
    title: {
      absolute: seoTitle,
    },
    description: seoDescription,
    keywords: uniqueKeywords,
    authors: [{ name: authorName, url: cleanBase }],
    creator: authorName,
    publisher: ORGANIZATION_NAME,
    category,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      googleBot: {
        index: true,
        follow: true,
        'max-snippet': -1,
        'max-video-preview': -1,
        'max-image-preview': 'large',
      },
    },
    openGraph: {
      title: seoTitle,
      description: seoDescription,
      url: canonicalUrl,
      siteName: ORGANIZATION_NAME,
      locale: 'en_US',
      type: 'article',
      publishedTime: publishedIso,
      modifiedTime: modifiedIso,
      section: category,
      authors: [authorName],
      tags,
      images: images.map(im => ({
        url: im.url,
        secureUrl: im.secureUrl,
        width: im.width,
        height: im.height,
        type: im.type,
        alt: im.alt,
      })),
    },
    twitter: {
      card: 'summary_large_image',
      title: seoTitle,
      description: seoDescription,
      site: '@RYDA35',
      creator: '@RYDA35',
      images: images.map(im => im.url),
    },
    other: {
      'og:updated_time': modifiedIso,
      'twitter:image': primaryImage.url,
      'twitter:image:src': primaryImage.url,
      'twitter:image:alt': primaryImage.alt,
      'twitter:label1': 'Written by',
      'twitter:data1': authorName,
      'twitter:label2': 'Time to read',
      'twitter:data2': `${readTimeMinutes} ${readTimeMinutes === 1 ? 'minute' : 'minutes'}`,
    },
  };
}

/**
 * Build Rank Math-style JSON-LD @graph structured data for an article page.
 */
export function buildArticleJsonLd(post, baseUrl = SITE_URL) {
  if (!post) return null;
  const cleanBase = (baseUrl || SITE_URL).replace(/\/+$/, '');
  const canonicalUrl = getArticleCanonicalUrl(post, cleanBase);
  const seoTitle = (post.seoTitle || post.title || '').trim();
  const seoDescription = buildMetaDescription(post, 160);
  const category = (post.category || 'Articles').trim();
  const authorName = (post.author || 'RYDA Team').trim();
  const authorSlug = slugifyTitle(authorName);
  const tags = normalizeTags(post.tags);
  const publishedIso = post.date || post.createdAt || new Date().toISOString();
  const modifiedIso = post.updatedAt || publishedIso;
  const { wordCount, readTimeMinutes } = getArticleReadingStats(post);
  const images = resolvePostImages(post, cleanBase);
  const primaryImage = images[0];

  const keywordsStr = [
    ...(post.focusKeyword ? [String(post.focusKeyword).trim()] : []),
    ...tags,
  ]
    .filter(Boolean)
    .join(', ') || seoTitle;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Organization', 'NGO'],
        '@id': `${cleanBase}/#organization`,
        name: ORGANIZATION_NAME,
        alternateName: SITE_SHORT_NAME,
        url: cleanBase,
        email: 'ryda.rohingya@gmail.com',
        telephone: '+880 1843-959525',
        sameAs: [
          'https://x.com/RYDA35',
          'https://www.instagram.com/ryda.467/',
          'https://www.facebook.com/share/1B9sauUHNF/',
        ],
        logo: {
          '@type': 'ImageObject',
          '@id': `${cleanBase}/#logo`,
          url: LOGO_PNG_URL,
          contentUrl: LOGO_PNG_URL,
          caption: ORGANIZATION_NAME,
          inLanguage: 'en-US',
          width: 512,
          height: 512,
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${cleanBase}/#website`,
        url: cleanBase,
        name: ORGANIZATION_NAME,
        alternateName: SITE_SHORT_NAME,
        publisher: { '@id': `${cleanBase}/#organization` },
        inLanguage: 'en-US',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${cleanBase}/newsroom?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'ImageObject',
        '@id': primaryImage.url,
        url: primaryImage.url,
        contentUrl: primaryImage.url,
        width: primaryImage.width,
        height: primaryImage.height,
        caption: primaryImage.caption || primaryImage.alt || seoTitle,
        inLanguage: 'en-US',
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: cleanBase,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Newsroom',
            item: `${cleanBase}/newsroom`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: seoTitle,
            item: canonicalUrl,
          },
        ],
      },
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: seoTitle,
        description: seoDescription,
        datePublished: publishedIso,
        dateModified: modifiedIso,
        isPartOf: { '@id': `${cleanBase}/#website` },
        primaryImageOfPage: { '@id': primaryImage.url },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
        inLanguage: 'en-US',
      },
      {
        '@type': 'Person',
        '@id': `${cleanBase}/#author-${authorSlug}`,
        name: authorName,
        url: `${cleanBase}/newsroom`,
        worksFor: { '@id': `${cleanBase}/#organization` },
      },
      {
        '@type': ['NewsArticle', 'BlogPosting'],
        '@id': `${canonicalUrl}#richSnippet`,
        headline: seoTitle,
        name: seoTitle,
        description: seoDescription,
        keywords: keywordsStr,
        wordCount,
        timeRequired: `PT${readTimeMinutes}M`,
        datePublished: publishedIso,
        dateModified: modifiedIso,
        articleSection: category,
        author: {
          '@id': `${cleanBase}/#author-${authorSlug}`,
          name: authorName,
        },
        publisher: { '@id': `${cleanBase}/#organization` },
        isPartOf: { '@id': `${canonicalUrl}#webpage` },
        mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
        image: images.map(im => ({
          '@type': 'ImageObject',
          url: im.url,
          width: im.width,
          height: im.height,
        })),
        isAccessibleForFree: true,
        inLanguage: 'en-US',
      },
    ],
  };
}
