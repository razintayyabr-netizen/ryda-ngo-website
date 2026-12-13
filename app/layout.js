import './globals.css';
import './mobile-fixes.css';
import Header from '@/components/Header';
import CursorTracker from '@/components/CursorTracker';
import ViewTracker from '@/components/ViewTracker';
import { DEFAULT_OG_IMAGE, LOGO_PNG_URL, ORGANIZATION_NAME, SITE_URL } from '@/lib/seo';

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'RYDA — Rohingya Youth Development Association',
    template: '%s — RYDA',
  },
  description: 'Rohingya Youth Development Association (RYDA) — Human rights advocacy, documentation, research, leadership, education, and humanitarian response for Rohingya communities.',
  keywords: ['RYDA', 'Rohingya', 'human rights', 'refugee advocacy', 'youth development', "Cox's Bazar", 'documentation', 'humanitarian', 'NGO'],
  authors: [{ name: ORGANIZATION_NAME, url: SITE_URL }],
  creator: ORGANIZATION_NAME,
  publisher: ORGANIZATION_NAME,
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_URL,
    siteName: ORGANIZATION_NAME,
    title: 'RYDA — Rohingya Youth Development Association',
    description: 'Documenting violations, amplifying voices, building leaders, delivering relief.',
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: 'RYDA — Rohingya Youth Development Association',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RYDA — Rohingya Youth Development Association',
    description: 'Documenting violations, amplifying voices, building leaders, delivering relief.',
    images: [DEFAULT_OG_IMAGE],
    site: '@RYDA35',
    creator: '@RYDA35',
  },
  robots: {
    index: true,
    follow: true,
    'max-video-preview': -1,
    'max-image-preview': 'large',
    'max-snippet': -1,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    types: {
      'application/rss+xml': `${SITE_URL}/feed.xml`,
    },
  },
};

export const viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <link rel="icon" type="image/svg+xml" href="/assets/ryda-logo.svg" />
        <link rel="icon" type="image/png" href="/assets/ryda-logo.png" sizes="512x512" />
        <link rel="apple-touch-icon" href="/assets/ryda-logo.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,700;0,800;1,700&display=swap" rel="stylesheet" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('ryda-theme');
                  if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                    document.documentElement.classList.add('dark');
                  }
                } catch(e) {}
              })();
            `,
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": ["Organization", "NGO"],
            "@id": `${SITE_URL}/#organization`,
            "name": ORGANIZATION_NAME,
            "alternateName": "RYDA",
            "url": SITE_URL,
            "email": "ryda.rohingya@gmail.com",
            "telephone": "+880 1843-959525",
            "logo": {
              "@type": "ImageObject",
              "@id": `${SITE_URL}/#logo`,
              "url": LOGO_PNG_URL,
              "width": 512,
              "height": 512
            },
            "sameAs": [
              "https://x.com/RYDA35",
              "https://www.instagram.com/ryda.467/",
              "https://www.facebook.com/share/1B9sauUHNF/"
            ]
          })
        }} />
      </head>
      <body>
        <CursorTracker />
        <Header />
        <ViewTracker />
        {children}
      </body>
    </html>
  );
}
