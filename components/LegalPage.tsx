import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Menu } from '@/components/Menu';

export const LEGAL_UPDATED = '14 December 2026';
export const CONTACT = 'faddahronnie@gmail.com';

export interface LegalSection { h: string; p: (string | string[])[] }

/** Plain reading page for Privacy, Terms and Refunds. Strings in arrays render as a list. */
export function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: LegalSection[] }) {
  return (
    <main className="screen page" aria-label={title}>
      <Menu />
      <div className="bar"><b>{title}</b></div>
      <article style={{ maxWidth: 680, lineHeight: 1.6, paddingBottom: 48 }}>
        <p className="muted" style={{ fontSize: 13 }}>Last updated {LEGAL_UPDATED}</p>
        <p>{intro}</p>
        {sections.map((s) => (
          <section key={s.h}>
            <h2 className="sec" style={{ marginTop: 26 }}>{s.h}</h2>
            {s.p.map((x, i) => Array.isArray(x)
              ? <ul key={i} style={{ paddingLeft: 20, margin: '8px 0' }}>{x.map((li) => <li key={li} style={{ margin: '4px 0' }}>{li}</li>)}</ul>
              : <p key={i}>{x}</p>)}
          </section>
        ))}
        <p className="muted" style={{ marginTop: 30, fontSize: 14 }}>
          Questions? Email <a href={`mailto:${CONTACT}`} style={{ textDecoration: 'underline' }}>{CONTACT}</a>.{' '}
          <Link href="/privacy" style={{ textDecoration: 'underline' }}>Privacy</Link> · <Link href="/terms" style={{ textDecoration: 'underline' }}>Terms</Link> · <Link href="/refunds" style={{ textDecoration: 'underline' }}>Refunds</Link>
        </p>
      </article>
    </main>
  );
}

/** Quiet consent line under sign-in buttons. */
export function AgreeLine({ style }: { style?: CSSProperties }) {
  const a = { textDecoration: 'underline', color: 'inherit' } as const;
  return (
    <p style={{ fontSize: 12, color: 'var(--dim)', textAlign: 'center', marginTop: 10, ...style }}>
      By continuing you agree to the <Link href="/terms" style={a}>Terms</Link> and <Link href="/privacy" style={a}>Privacy Policy</Link>.
    </p>
  );
}
