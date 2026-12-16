import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
});

const dev = process.env.NODE_ENV === 'development';

// Your Supabase project (auth, database, stored narration audio). Nothing else gets a wildcard.
const supabase = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin; } catch { return ''; }
})();
const supabaseWs = supabase.replace(/^https:/, 'wss:');
// Lesson images: keep in step with lib/imagehosts.ts
const images = 'https://upload.wikimedia.org https://*.staticflickr.com https://api.openverse.org';
// Google profile photos (Account, Admin)
const avatars = 'https://*.googleusercontent.com';

/**
 * Content Security Policy: the browser refuses to run or load anything not listed here,
 * so injected scripts, foreign iframes and data sent to strange servers are blocked.
 * 'unsafe-inline' scripts are needed for Next.js's own inline bootstrap and the theme script.
 */
const csp = [
  "default-src 'self'",
  // challenges.cloudflare.com: the invisible Turnstile bot check on guest lessons
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${images} ${avatars} ${supabase}`.trim(),
  `media-src 'self' data: blob: ${supabase}`.trim(),
  `connect-src 'self' ${supabase} ${supabaseWs} ${images} https://challenges.cloudflare.com${dev ? ' ws: http://localhost:*' : ''}`.trim(),
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${supabase}`.trim(),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['elkjs'],
  // which build this is, so a phone holding an older saved copy of the app can notice and refresh itself
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA || '' },
  images: { unoptimized: true },
  // Don't write AGENTS.md files into the project on dev start.
  agentRules: false,
  // Let phones on your Wi-Fi load the dev server (Next blocks other origins in dev otherwise).
  allowedDevOrigins: ['10.*.*.*', '192.168.*.*', '172.*.*.*', '*.local'],
  // Don't advertise the framework.
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default withSerwist(nextConfig);
