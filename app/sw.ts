/// <reference lib="webworker" />
import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { CacheableResponsePlugin, CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Lessons you've watched: the network first, so they're always fresh, and the saved
    // copy when there's no connection, so you can rewatch them with no data.
    // Oldest lessons are dropped first, and everything is dropped if the phone runs low on space.
    {
      matcher: ({ url, request }) => request.method === 'GET' && /^\/api\/lessons\/[^/]+(\/steps\/\d+)?$/.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'chalk-lessons',
        // on a weak connection, don't wait long before playing the saved copy
        networkTimeoutSeconds: 5,
        plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true })],
      }),
    },
    // the library list, My lessons and the app settings: fresh when the network answers fast, the last copy otherwise
    {
      matcher: ({ url, request }) => request.method === 'GET' && /^\/api\/(lessons|config)$/.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'chalk-lists',
        networkTimeoutSeconds: 4,
        plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
    // pages: every screen opens on a bad connection or none (the saved copy after 3 seconds)
    {
      matcher: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/auth') && !url.pathname.startsWith('/api'),
      handler: new NetworkFirst({
        cacheName: 'chalk-pages',
        networkTimeoutSeconds: 3,
        plugins: [new CacheableResponsePlugin({ statuses: [200] }), new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
    // never cache questions, payments, auth or anything else under /api
    { matcher: ({ url }) => url.pathname.startsWith('/api/'), handler: new NetworkOnly() },
    // narration audio never changes once written: keep it for offline replays
    {
      matcher: ({ url }) => /\.mp3$/.test(url.pathname) || url.pathname.includes('/lesson-audio/'),
      handler: new CacheFirst({
        cacheName: 'chalk-audio',
        plugins: [new CacheableResponsePlugin({ statuses: [0, 200] }), new ExpirationPlugin({ maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true })],
      }),
    },
    // lesson pictures from Wikimedia and Openverse
    {
      matcher: ({ url, request }) => request.destination === 'image' && /(^|\.)(wikimedia\.org|openverse\.org|staticflickr\.com)$/.test(url.hostname),
      handler: new CacheFirst({
        cacheName: 'chalk-images',
        plugins: [new CacheableResponsePlugin({ statuses: [0, 200] }), new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true })],
      }),
    },
    ...defaultCache,
  ],
});

serwist.addEventListeners();
