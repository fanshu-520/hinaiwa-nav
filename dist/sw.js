'use strict';

// Cache only the public home shell on install, never a live request from a visitor.
// Change the revision together with the shell's ?v= suffix when shipping an update.
const prefix = 'naiwa-home-';
const revision = 'harbour-10-polish';
const cacheName = prefix + revision;
const home = new Set(['/', '/index.html']);
const files = new Set([
  '/manifest.webmanifest',
  '/local-network.js',
  ...['main','scene','shortcuts','portal','maps','install','local-weather'].flatMap(name => ['/' + name + '.js','/' + name + '.css']),
  ...['hi.svg','icons.svg','naiwa.svg','world.svg','icon-192.png','icon-512.png'].map(name => '/assets/' + name)
]);
// The harbour pictures outweigh the rest of the shell. Keep those this visitor has seen
// instead of downloading day and night again for every release.
const pictures = new Set(['harbour','harbour-day'].flatMap(name => ['avif','webp'].map(type => '/assets/' + name + '.' + type)));

function shellKey(path) {
  if (home.has(path)) return '/';
  return /\.(css|js)$/.test(path) ? path + '?v=' + revision : path;
}

async function keepPicture(path, response) {
  if (response.status !== 200 || response.redirected) return;
  const cache = await caches.open(cacheName);
  const kept = await cache.match(path);
  // A picture may change under the same name: replace the copy when its ETag differs.
  if (!kept || kept.headers.get('etag') !== response.headers.get('etag')) await cache.put(path, response);
}

self.addEventListener('install', event => {
  const resources = ['/', ...files].map(path => new Request(shellKey(path), {
    cache: 'reload', credentials: 'omit', mode: 'same-origin', redirect: 'error'
  }));
  event.waitUntil((async () => {
    // The addition is atomic. If an asset is missing, the last working version remains available.
    await (await caches.open(cacheName)).addAll(resources);
    // only-if-cached never uses the network: it takes the copy the page has just loaded, or fails.
    await Promise.allSettled([...pictures].map(async path => keepPicture(path, await fetch(new Request(path, {
      cache: 'only-if-cached', mode: 'same-origin', redirect: 'error'
    })))));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== cacheName).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range') || req.headers.has('authorization')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (!home.has(url.pathname) || url.search) return;
  } else {
    if (!files.has(url.pathname) && !pictures.has(url.pathname)) return;
    if (url.search && url.search !== '?v=' + revision) return;
  }
  event.respondWith((async () => {
    // Prefer the live response (including 404s) to respect deployments and rollbacks.
    try {
      const response = await fetch(req);
      if (pictures.has(url.pathname) && !url.search) event.waitUntil(keepPicture(url.pathname, response.clone()));
      return response;
    } catch (error) {
      const response = await caches.match(shellKey(url.pathname), {cacheName}) ||
        // Visitors of earlier releases may only hold the WebP original of this picture.
        (pictures.has(url.pathname) && await caches.match(url.pathname.replace('.avif', '.webp'), {cacheName}));
      if (response) return response;
      throw error;
    }
  })());
});
