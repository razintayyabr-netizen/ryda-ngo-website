'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import './header-menu.css';

const ic = (d) => <svg viewBox="0 0 24 24">{d}</svg>;
const MENU = [
  { href: '/#about', label: 'About', desc: 'Who we are and how we work', icon: ic(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></>) },
  { href: '/#programs', label: 'Programs', desc: 'Rights, youth, education and relief', icon: ic(<><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>) },
  { href: '/newsroom', label: 'Newsroom', desc: 'Reports and stories from the camps', icon: ic(<><rect x="3.5" y="5" width="13" height="14" rx="2" /><path d="M16.5 9H19a1.5 1.5 0 0 1 1.5 1.5V17a2 2 0 0 1-4 0M7 9h6M7 12.5h6M7 16h4" /></>) },
  { href: '/#values', label: 'Values', desc: 'What we stand for', icon: ic(<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" />) },
  { href: '/#contact', label: 'Contact', desc: 'Partner, volunteer or ask a question', icon: ic(<><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></>) },
];

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  const isActive = (href) => {
    if (href.startsWith('/#')) return false;
    return pathname === href;
  };

  if (pathname && pathname.startsWith('/writer')) return null;

  return (
    <>
      <header className={`is-header ${scrolled ? 'scrolled' : ''} ${menuOpen ? 'is-menu-open' : ''}`}>
        <div className="container is-nav-container">
          <Link href="/" className="is-logo">
            <img src="/assets/ryda-logo.svg" alt="RYDA" width="28" height="28" />
            <span className="is-logo-text">RYDA</span>
          </Link>

          <nav className="is-nav-links">
            <Link href="/#about" className={isActive('/#about') ? 'active' : ''}>About</Link>
            <Link href="/#programs" className={isActive('/#programs') ? 'active' : ''}>Programs</Link>
            <Link href="/newsroom" className={isActive('/newsroom') ? 'active' : ''}>Newsroom</Link>
            <Link href="/#values" className={isActive('/#values') ? 'active' : ''}>Values</Link>
            <Link href="/#contact" className={isActive('/#contact') ? 'active' : ''}>Contact</Link>
            <Link href="mailto:ryda.rohingya@gmail.com?subject=Donation%20to%20RYDA" className="is-nav-donate">
              Donate
            </Link>
          </nav>

          <div className="is-mobile-actions">
            <Link href="mailto:ryda.rohingya@gmail.com?subject=Donation%20to%20RYDA" className="is-mobile-donate">
              Donate
            </Link>
            <button
              className="is-hamburger"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? (
                <svg viewBox="0 0 24 24" fill="none" width="22" height="22"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" width="22" height="22"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              )}
            </button>
          </div>
        </div>
      </header>

      <div
        className={`is-mobile-menu mm ${menuOpen ? 'is-mobile-menu-open' : ''}`}
        aria-hidden={!menuOpen}
      >
        <div className="mm-inner">
          <p className="mm-kicker">Rohingya Youth Development Association</p>
          <nav className="mm-list" aria-label="Main menu">
            {MENU.map((item, i) => (
              <Link
                key={item.href}
                href={item.href}
                className={`mm-item ${isActive(item.href) ? 'active' : ''}`}
                style={{ '--i': i }}
                onClick={() => setMenuOpen(false)}
                tabIndex={menuOpen ? 0 : -1}
              >
                <span className="mm-icon" aria-hidden="true">{item.icon}</span>
                <span className="mm-text">
                  <span className="mm-label">{item.label}</span>
                  <span className="mm-desc">{item.desc}</span>
                </span>
                <svg className="mm-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            ))}
          </nav>

          <div className="mm-cta" style={{ '--i': MENU.length }}>
            <Link
              href="mailto:ryda.rohingya@gmail.com?subject=Donation%20to%20RYDA"
              className="is-mobile-donate-btn mm-donate"
              onClick={() => setMenuOpen(false)}
              tabIndex={menuOpen ? 0 : -1}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
              Donate to RYDA
            </Link>
            <p className="mm-cta-note">Your gift reaches Rohingya youth in Cox&apos;s Bazar.</p>
          </div>

          <div className="mm-foot" style={{ '--i': MENU.length + 1 }}>
            <a href="mailto:ryda.rohingya@gmail.com" className="mm-mail" tabIndex={menuOpen ? 0 : -1}>ryda.rohingya@gmail.com</a>
            <div className="mm-social">
              <a href="https://x.com/RYDA35" aria-label="RYDA on X" target="_blank" rel="noopener noreferrer" tabIndex={menuOpen ? 0 : -1}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M20 4L4 20" /></svg>
              </a>
              <a href="https://www.instagram.com/ryda.467/" aria-label="RYDA on Instagram" target="_blank" rel="noopener noreferrer" tabIndex={menuOpen ? 0 : -1}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5" /><circle cx="12" cy="12" r="3.6" /><circle cx="17" cy="7" r="0.6" /></svg>
              </a>
              <a href="https://www.facebook.com/share/1B9sauUHNF/" aria-label="RYDA on Facebook" target="_blank" rel="noopener noreferrer" tabIndex={menuOpen ? 0 : -1}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h2.5V4.5H14A3.5 3.5 0 0 0 10.5 8v2.5H8V14h2.5v6.5H14V14h2.5l.5-3.5h-3V8.6c0-.3.3-.6.6-.6z" /></svg>
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}