'use strict';

// Cache only the public home shell on install, never a live request from a visitor.
// Change the revision together with the shell's ?v= suffix when shipping an update.
const prefix = 'naiwa-home-';
const revision = 'harbour-5';
const cacheName = prefix + revision;
const home = new Set(['/', '/index.html']);
const files = new Set([
  '/manifest.webmanifest',
  '/local-network.js',
  ...['main','scene','shortcuts','portal','maps','install','local-weather'].flatMap(name => ['/' + name + '.js','/' + name + '.css']),
  ...['harbour.webp','harbour-day.webp','hi.svg','icons.svg','naiwa.svg',
      'world.svg','icon-192.png','icon-512.png'].map(name => '/assets/' + name)
]);

function shellKey(path) {
  if (home.has(path)) return '/';
  return /\.(css|js)$/.test(path) ? path + '?v=' + revision : path;
}

self.addEventListener('install', event => {
  const resources = ['/', ...files].map(path => new Request(shellKey(path), {
    cache: 'reload', credentials: 'omit', mode: 'same-origin', redirect: 'error'
  }));
  // The addition is atomic. If an asset is missing, the last working version remains available.
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(resources)));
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
    if (!files.has(url.pathname) || (url.search && url.search !== '?v=' + revision)) return;
  }
  event.respondWith((async () => {
    // Prefer the live response (including 404s) to respect deployments and rollbacks.
    try { return await fetch(req); }
    catch (error) {
      const response = await caches.match(shellKey(url.pathname), {cacheName});
      if (response) return response;
      throw error;
    }
  })());
});
