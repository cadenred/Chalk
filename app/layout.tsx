import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import 'katex/dist/katex.min.css';
import './globals.css';
import { AppProvider } from '@/lib/client/app';
import { HelpButton, HelpSheet } from '@/components/Help';

// Bundled locally (SIL Open Font License) so dev and build never need to reach Google Fonts.
const caveat = localFont({ src: './fonts/caveat.woff2', weight: '400 700', variable: '--font-caveat', display: 'swap' });

/** First usable site address: NEXT_PUBLIC_SITE_URL, then Vercel's own, then localhost. Never throws. */
function siteUrl(): URL {
  for (const raw of [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL]) {
    let v = (raw || '').trim().replace(/\/+$/, '');
    if (!v || /^https?:\/?\/?$/i.test(v)) continue;
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    try { const u = new URL(v); if (u.hostname) return u; } catch { /* try the next one */ }
  }
  return new URL('http://localhost:3000');
}
const description = 'Ask anything. Watch the answer drawn on a board while it talks you through it, step by step. Tap any part to ask about it.';

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: 'Creide: ask anything, watch the answer',
  description,
  openGraph: { title: 'Creide', description, siteName: 'Creide', type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Creide', description },
  applicationName: 'Creide',
  appleWebApp: { capable: true, title: 'Creide', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/v2-icon-192.png', apple: '/icons/v2-apple-touch-icon.png' },
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f1f1ee' }, { media: '(prefers-color-scheme: dark)', color: '#0c0d0e' }], width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'overlays-content' }; // the keyboard covers the page instead of shrinking it; lib/client/app.tsx lifts sheets and inputs above it (--kb)

/** Theme: 'system' (follows the phone), 'light' or 'dark', saved per device under chalk_theme. */
const THEME_SCRIPT = `(function(){try{
var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: light)');
function apply(){var p=localStorage.getItem('chalk_theme')||'system';var t=p==='system'?(m.matches?'light':'dark'):p;
d.dataset.theme=t;var c=t==='light'?'#f1f1ee':'#0c0d0e';
document.querySelectorAll('meta[name="theme-color"]').forEach(function(x){x.setAttribute('content',c);});}
apply();m.addEventListener('change',apply);window.addEventListener('chalk:theme',apply);
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__chalkBip=e;window.dispatchEvent(new Event('chalk:bip'));});
}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={caveat.variable} suppressHydrationWarning>
      <head>
        {/* Set the theme before anything paints, so there's no flash of the wrong one. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <AppProvider>
          {children}
          <HelpButton corner />
          <HelpSheet />
        </AppProvider>
      </body>
    </html>
  );
}
