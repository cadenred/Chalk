import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Creide',
    short_name: 'Creide',
    description: 'Ask anything. Watch the answer.',
    start_url: '/',
    display: 'standalone',
    background_color: '#1F2A24',
    theme_color: '#0c0d0e',
    orientation: 'portrait',
    icons: [
      { src: '/icons/v2-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/v2-icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/v2-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
