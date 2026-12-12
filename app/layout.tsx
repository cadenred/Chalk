import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import 'katex/dist/katex.min.css';
import './globals.css';
import { AppProvider } from '@/lib/client/app';
import { HelpButton, HelpSheet } from '@/components/Help';

// Bundled locally (SIL Open Font License) so dev and build never need to reach Google Fonts.
const caveat = localFont({ src: './fonts/caveat.woff2', weight: '400 700', variable: '--font-caveat', display: 'swap' });

export const metadata: Metadata = {
  title: 'Chalk',
  description: 'Ask anything. Watch the answer.',
  applicationName: 'Chalk',
  appleWebApp: { capable: true, title: 'Chalk', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#0c0d0e', width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={caveat.variable}>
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
