import Link from 'next/link';
import './footer.css';

const DONATE = 'mailto:ryda.rohingya@gmail.com?subject=Donation%20to%20RYDA';

const SOCIAL = [
  {
    href: 'https://x.com/RYDA35',
    label: 'RYDA on X',
    icon: <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.2h1.7L7.4 4.73H5.58L16.67 19.2Z" fill="currentColor" />,
  },
  {
    href: 'https://www.instagram.com/ryda.467/',
    label: 'RYDA on Instagram',
    icon: (
      <g fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r="0.6" fill="currentColor" />
      </g>
    ),
  },
  {
    href: 'https://www.facebook.com/share/1B9sauUHNF/',
    label: 'RYDA on Facebook',
    icon: <path d="M13.5 21v-7.6h2.6l.4-3h-3V8.5c0-.87.25-1.46 1.5-1.46h1.6V4.36A21 21 0 0 0 14.3 4.2c-2.3 0-3.86 1.4-3.86 3.98v2.22H7.8v3h2.64V21h3.06Z" fill="currentColor" />,
  },
];

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="ft">
      <div className="ft-wrap">
        <div className="ft-top">
          <div className="ft-brand">
            <Link href="/" className="ft-logo">
              <img src="/assets/ryda-logo.svg" alt="" width="32" height="32" />
              <span>RYDA</span>
            </Link>
            <p className="ft-name">Rohingya Youth Development Association</p>
            <p className="ft-blurb">A Rohingya-led organization in Cox&apos;s Bazar documenting rights violations, building young leaders and delivering aid.</p>
            <a href={DONATE} className="ft-donate">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" fill="currentColor" /></svg>
              Donate to RYDA
            </a>
          </div>

          <nav className="ft-cols" aria-label="Footer">
            <div className="ft-col">
              <h4>Organization</h4>
              <ul>
                <li><Link href="/about">About us</Link></li>
                <li><Link href="/#programs">Programs</Link></li>
                <li><Link href="/#values">Our values</Link></li>
                <li><Link href="/newsroom">Newsroom</Link></li>
              </ul>
            </div>
            <div className="ft-col">
              <h4>Get involved</h4>
              <ul>
                <li><a href={DONATE}>Donate</a></li>
                <li><Link href="/#contact">Partner with us</Link></li>
                <li><Link href="/#contact">Volunteer</Link></li>
                <li><Link href="/#contact">Media inquiries</Link></li>
                <li><Link href="/writer" target="_blank">Writer</Link></li>
              </ul>
            </div>
            <div className="ft-col">
              <h4>Contact</h4>
              <ul>
                <li><a href="mailto:ryda.rohingya@gmail.com">ryda.rohingya@gmail.com</a></li>
                <li><span>Cox&apos;s Bazar, Bangladesh</span></li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="ft-bottom">
          <span>© {year} RYDA. All rights reserved.</span>
          <div className="ft-social">
            {SOCIAL.map((s) => (
              <a key={s.href} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{s.icon}</svg>
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
