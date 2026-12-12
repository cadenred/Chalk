import withSerwistInit from '@serwist/next';
import type { NextConfig } from 'next';

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
});

const nextConfig: NextConfig = {
  serverExternalPackages: ['elkjs'],
  images: { unoptimized: true },
  // Don't write AGENTS.md files into the project on dev start.
  agentRules: false,
  // Let phones on your Wi-Fi load the dev server (Next blocks other origins in dev otherwise).
  allowedDevOrigins: ['10.*.*.*', '192.168.*.*', '172.*.*.*', '*.local'],
};

export default withSerwist(nextConfig);
