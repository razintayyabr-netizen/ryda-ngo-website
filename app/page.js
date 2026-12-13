import Link from 'next/link';
import Footer from '@/components/Footer';
import ContactForm from '@/components/ContactForm';
import BackToTop from '@/components/BackToTop';
import LatestNews from '@/components/home/LatestNews';
import './home.css';
import './home-editorial.css';

const DONATE = 'mailto:ryda.rohingya@gmail.com?subject=Donation%20to%20RYDA';
import { photoUrl, photoSrcSet } from '@/lib/photo';

export const metadata = {
  alternates: {
    canonical: 'https://rydarohingya.org',
  },
};

// Refresh the server-rendered news list every 5 minutes.
export const revalidate = 300;

const BLOB = 'https://xybxt6fqk5j8sqes.public.blob.vercel-storage.com/ryda';
const PHOTOS = {
  hero: `${BLOB}/img-mwxx6g7z-5wzqg.jpg`,
  about: `${BLOB}/img-mwxx8oxj-z8xrz.jpg`,
  field: [
    `${BLOB}/img-mwxxd8vk-53mz2.jpg`,
    `${BLOB}/img-mwxxerue-dfifo.jpg`,
    `${BLOB}/img-mwxxfv2e-xk3rz.jpg`,
  ],
};

const stats = [
  { n: '50+', label: 'Partner organizations' },
  { n: '1,200+', label: 'People directly reached' },
  { n: '10', label: 'Active programs' },
  { n: '100%', label: 'Rohingya-led team' },
];

const partners = [
  'UNHCR',
  'Global Rights',
  'Human Rights Watch',
  'Amnesty International',
  'Fortify Rights',
];

const pillars = [
  { k: '01', t: 'Document', d: 'Record and verify human rights violations so the evidence is never lost.' },
  { k: '02', t: 'Advocate', d: 'Carry Rohingya voices to national and international decision makers.' },
  { k: '03', t: 'Lead', d: 'Train youths, girls and women to lead change in their own communities.' },
  { k: '04', t: 'Respond', d: 'Deliver food, shelter, medical and psychosocial support in emergencies.' },
];

const values = [
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Human Dignity',
    desc: 'We uphold the inherent dignity and fundamental rights of Rohingya communities through systematic documentation and reporting of violations.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M13 10V3L4 14h7v7l9-11h-7z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Youth Empowerment',
    desc: 'We strengthen the leadership, skills, and participation of Rohingya youths, girls, and women as agents of change in their communities.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Integrity & Accountability',
    desc: 'We ensure transparency, honesty, and ethical responsibility through evidence-based documentation and advocacy for justice.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Community Participation',
    desc: 'We place Rohingya communities at the center of our work, ensuring their voices and priorities guide all our actions.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Equality & Justice',
    desc: 'We stand for non-discrimination, fairness, and equal access to rights through advocacy, legal engagement, and international outreach.',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
        <path d="M14.5 10c-.83 0-1.5-.67-1.5-1.5v-5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v5c0 .83-.67 1.5-1.5 1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M20.5 10H19V8.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M9.5 14c.83 0 1.5.67 1.5 1.5v5c0 .83-.67 1.5-1.5 1.5S8 21.33 8 20.5v-5c0-.83.67-1.5 1.5-1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M3.5 14H5v1.5c0 .83-.67 1.5-1.5 1.5S2 16.33 2 15.5 2.67 14 3.5 14z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M14 14.5c0-.83.67-1.5 1.5-1.5h5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-5c-.83 0-1.5-.67-1.5-1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M15.5 19H14v1.5c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5-.67-1.5-1.5-1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M10 9.5C10 8.67 9.33 8 8.5 8h-5C2.67 8 2 8.67 2 9.5S2.67 11 3.5 11h5c.83 0 1.5-.67 1.5-1.5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M8.5 5H10V3.5C10 2.67 9.33 2 8.5 2S7 2.67 7 3.5 7.67 5 8.5 5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
    ),
    title: 'Humanitarian Assistance',
    desc: 'We respond to urgent humanitarian needs — food, water, shelter, medical care, and psychosocial support — prioritizing the most vulnerable.',
  },
];

const programs = [
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Human Rights Documentation & Reporting',
    desc: 'Systematically document, verify, and preserve evidence of human rights violations — killings, arbitrary detention, gender-based violence, and restrictions on freedom of expression, movement, and association. Produce reports and briefings for national and international stakeholders.',
    tag: 'Core Program',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M7 6v12M12 6v12M17 6v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Advocacy & International Engagement',
    desc: 'Conduct sustained advocacy to promote Rohingya rights. Engage international mechanisms and global human rights bodies to advance accountability, protection, and durable solutions for affected communities.',
    tag: 'Advocacy',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Youth Leadership & Capacity Building',
    desc: 'Provide training, mentorship, and leadership development programs for Rohingya youths, girls, and women. Build their capacity to engage in advocacy, documentation, and community initiatives.',
    tag: 'Flagship',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M12 14l9-5-9-5-9 5 9 5z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M21 10v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Education & Youth Development',
    desc: 'RYDA promotes access to education and learning opportunities for Rohingya youth, including girls and boys living in Bangladesh’s refugee camps. Our education work includes community-based learning, youth development, leadership and skills-building, human rights and statelessness education, and awareness-raising on the importance of education. RYDA also advocates for improved access to secondary and higher education and supports young Rohingya to develop the knowledge, skills, confidence, and leadership capacities needed to participate meaningfully in their communities and pursue their future aspirations.',
    tag: 'Education',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8"/>
        <path d="M21 21l-4.35-4.35" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M11 8v6M8 11h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
    ),
    title: 'Research & Analysis',
    desc: 'Carry out in-depth research on human rights conditions affecting Rohingya communities. Generate evidence-based analysis to support advocacy, policy recommendations, and informed decision-making.',
    tag: 'Research',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m4 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 8h6m-6 4h6m-6 4h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Journalism, Storytelling & Media',
    desc: 'RYDA supports community-based journalism and storytelling that documents and reports on issues affecting Rohingya communities. Through field reporting, interviews, human-interest stories, and issue-based coverage, RYDA produces and shares stories on the experiences, challenges, rights, and aspirations of Rohingya people. The program seeks to strengthen community journalism, support accurate and responsible reporting, and bring Rohingya perspectives and underreported issues to wider national and international audiences.',
    tag: 'Media & Stories',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75M9 7a4 4 0 110 8 4 4 0 010-8z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Community Engagement & Participation',
    desc: 'Actively engage with Rohingya communities to ensure meaningful participation. Conduct consultations, participatory research, and community-led initiatives that reflect their needs and priorities.',
    tag: 'Community',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Campaigns & Awareness Raising',
    desc: 'Organize advocacy campaigns, media engagement, and awareness initiatives. Amplify Rohingya voices and bring global attention to human rights violations and systemic discrimination.',
    tag: 'Campaigns',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Accountability & Justice Initiatives',
    desc: 'Advocate for accountability and justice for human rights violations. Support documentation and reporting processes that contribute to legal action and international justice mechanisms.',
    tag: 'Justice',
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
        <path d="M12 4.5L18.5 7.5V12C18.5 15.88 15.95 19.28 12 20.5C8.05 19.28 5.5 15.88 5.5 12V7.5L12 4.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M8.8 13.2H15.2M12 10V16.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
    ),
    title: 'Humanitarian Assistance in Emergencies',
    desc: 'Provide essential support to Rohingya refugees in Bangladesh — food, safe drinking water, shelter, sanitation, medical care, and psychosocial support — prioritizing women, children, elderly, and persons with disabilities.',
    tag: 'Humanitarian',
  },
];

export default function Home() {
  return (
    <main className="hm">
      {/* HERO */}
      <section className="hm-hero" aria-labelledby="hm-hero-title">
        <img className="hm-hero-img" src={photoUrl(PHOTOS.hero, 1200)} srcSet={photoSrcSet(PHOTOS.hero, [640, 1200, 1600])} sizes="100vw" alt="" fetchPriority="high" decoding="async" width="1600" height="1000" />
        <div className="hm-hero-shade" aria-hidden="true"></div>
        <div className="hm-wrap hm-hero-inner">
          <span className="hm-badge">Rohingya-led · Cox&apos;s Bazar, Bangladesh</span>
          <h1 id="hm-hero-title">Justice for the Rohingya, through evidence and action.</h1>
          <p className="hm-hero-lead">
            RYDA documents human rights violations, amplifies refugee voices, builds young leaders
            and delivers humanitarian support where it matters most.
          </p>
          <div className="hm-actions">
            <a className="hm-btn hm-btn-primary" href={DONATE}>Donate to RYDA</a>
            <Link className="hm-btn hm-btn-ghost" href="/#contact">Partner with us</Link>
          </div>
          <Link className="hm-hero-more" href="/newsroom">Read our latest reports <span aria-hidden="true">→</span></Link>
        </div>
        <div className="hm-wrap">
          <ul className="hm-stats" aria-label="RYDA at a glance">
            {stats.map((s) => (
              <li key={s.label}>
                <strong>{s.n}</strong>
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* PARTNERS */}
      <section className="hm-partners" aria-label="Organizations we work with">
        <div className="hm-wrap">
          <p className="hm-partners-label">Working in collaboration with</p>
          <ul className="hm-partners-list">
            {partners.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </div>
      </section>

      {/* ABOUT */}
      <section className="hm-section" id="about" aria-labelledby="hm-about-title">
        <div className="hm-wrap hm-split">
          <figure className="hm-split-media">
            <img src={photoUrl(PHOTOS.about, 800)} srcSet={photoSrcSet(PHOTOS.about, [480, 800, 1200])} sizes="(min-width: 960px) 45vw, 100vw" alt="Participants at a RYDA human rights training session" loading="lazy" decoding="async" width="900" height="700" />
            <figcaption>Photo: RYDA</figcaption>
          </figure>
          <div className="hm-split-text">
            <span className="hm-eyebrow">About RYDA</span>
            <h2 id="hm-about-title">A Rohingya-led voice for rights, dignity and a fair future.</h2>
            <p>
              The Rohingya Youth Development Association (RYDA) is a civil society organization working
              exclusively for the Rohingya community. We document and publicly report violations, carry out
              research, and take part in international advocacy to push for accountability.
            </p>
            <p>
              We give youths, girls and women the training, mentorship and platforms to organize, lead and take
              part in the decisions that shape their lives, and we respond with emergency aid when crises hit the camps.
            </p>
            <ul className="hm-pillars">
              {pillars.map((p) => (
                <li key={p.k}>
                  <span className="hm-pillar-k">{p.k}</span>
                  <div><h3>{p.t}</h3><p>{p.d}</p></div>
                </li>
              ))}
            </ul>
            <Link href="/about" className="hm-link-arrow">More about us <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </section>

      {/* PROGRAMS */}
      <section className="hm-section hm-alt" id="programs" aria-labelledby="hm-prog-title">
        <div className="hm-wrap">
          <div className="hm-head">
            <span className="hm-eyebrow">Programs</span>
            <h2 id="hm-prog-title">Our work</h2>
            <p>From documentation to youth leadership, from advocacy to emergency relief.</p>
          </div>
          <ol className="hm-prog-grid">
            {programs.map((prog, i) => (
              <li className="hm-prog" key={prog.title}>
                <span className="hm-prog-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <span className="hm-prog-icon" aria-hidden="true">{prog.icon}</span>
                <div className="hm-prog-text">
                  <span className="hm-prog-tag">{prog.tag}</span>
                  <h3>{prog.title}</h3>
                  <p>{prog.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* NEWS (server-rendered) */}
      <LatestNews />

      {/* FIELD PHOTOS */}
      <section className="hm-section hm-field" aria-labelledby="hm-field-title">
        <div className="hm-wrap">
          <div className="hm-head">
            <span className="hm-eyebrow">In the field</span>
            <h2 id="hm-field-title">Building knowledge, together</h2>
            <p>Moments from RYDA&apos;s human rights trainings with young Rohingya leaders.</p>
          </div>
          <div className="hm-gallery">
            {PHOTOS.field.map((src, i) => (
              <figure key={src} className={i === 0 ? 'is-wide' : ''}>
                <img src={photoUrl(src, 800)} srcSet={photoSrcSet(src, [480, 800])} sizes="(min-width: 960px) 33vw, (min-width: 640px) 50vw, 100vw" alt="RYDA human rights training session" loading="lazy" decoding="async" width="800" height="600" />
              </figure>
            ))}
          </div>
          <p className="hm-credit">Photos: RYDA</p>
        </div>
      </section>

      {/* VALUES */}
      <section className="hm-section" id="values" aria-labelledby="hm-values-title">
        <div className="hm-wrap">
          <div className="hm-head">
            <span className="hm-eyebrow">Core values</span>
            <h2 id="hm-values-title">What we stand for</h2>
          </div>
          <div className="hm-values">
            {values.map((v) => (
              <div className="hm-value" key={v.title}>
                <span className="hm-value-icon" aria-hidden="true">{v.icon}</span>
                <h3>{v.title}</h3>
                <p>{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="hm-cta" aria-labelledby="hm-cta-title">
        <div className="hm-wrap hm-cta-inner">
          <h2 id="hm-cta-title">Stand with Rohingya youth.</h2>
          <p>Partner with RYDA, volunteer your skills, or help us tell the stories the world needs to hear.</p>
          <div className="hm-actions">
            <a className="hm-btn hm-btn-primary" href={DONATE}>Donate to RYDA</a>
            <Link className="hm-btn hm-btn-ghost" href="/#contact">Partner or volunteer</Link>
          </div>
        </div>
      </section>

      {/* CONTACT */}
      <section className="hm-section is-contact" id="contact" aria-labelledby="hm-contact-title">
        <div className="hm-wrap">
          <div className="hm-head">
            <span className="hm-eyebrow">Contact</span>
            <h2 id="hm-contact-title">Get in touch</h2>
            <p>Whether you want to partner, volunteer, or simply learn more, we&apos;d love to hear from you.</p>
          </div>
          <div className="hm-contact">
            <ul className="hm-contact-info">
              <li><span>Office</span>Cox&apos;s Bazar, Bangladesh</li>
              <li><span>Email</span><a href="mailto:ryda.rohingya@gmail.com">ryda.rohingya@gmail.com</a></li>
              <li><span>Website</span>rydarohingya.org</li>
            </ul>
            <ContactForm />
          </div>
        </div>
      </section>

      <Footer />
      <BackToTop />
    </main>
  );
}
