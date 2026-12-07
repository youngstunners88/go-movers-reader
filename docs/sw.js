'use strict';

const scope = self.registration.scope;
const cachePrefix = 'go-movers-2018:' + scope + ':';
const cacheName = cachePrefix + '7ef2b1496cf5e6df';
const bookVersion = '729552b49b457226';
// Reuse the original reader's saved pages while the scans are identical.
const bookCacheName = cachePrefix + (bookVersion === '729552b49b457226' ? '3e8e5826d41c781b' : 'book:' + bookVersion);
const entry = new URL('index.html', scope).href;
const pagePattern = /^book\/page-\d{3}\.jpg$/;
const core = [
  'index.html', 'reader.css', 'reader.js', 'downloads.js', 'book-data.json', 'listening.json',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'
];
const coreUrls = new Set(core.map(name => new URL(name, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...coreUrls].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName && key !== bookCacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const path = new URL(request.url).pathname.slice(new URL(scope).pathname.length);
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(entry)).then(response => response || fetch(request)));
    return;
  }
  const isBookPage = pagePattern.test(path);
  if (!coreUrls.has(request.url) && !isBookPage) return;
  event.respondWith((async () => {
    const cache = await caches.open(isBookPage ? bookCacheName : cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && isBookPage) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // The page can still be read when device storage is full.
      }
    }
    return response;
  })());
});

let activeSave;
const listeners = new Set();
function report(message) {
  for (const listener of listeners) listener.postMessage(message);
}
async function saveBook() {
  const metadata = await caches.match(new URL('book-data.json', scope), {cacheName});
  if (!metadata) throw new Error('Missing metadata');
  const {pages} = await metadata.json();
  const cache = await caches.open(bookCacheName);
  const urls = pages.map(page => {
    if (!pagePattern.test(page.image)) throw new Error('Unexpected book image path');
    return new URL(page.image, scope).href;
  });
  for (let index = 0; index < urls.length; index += 6) {
    const batch = urls.slice(index, index + 6);
    const found = await Promise.all(batch.map(url => cache.match(url)));
    const missing = batch.filter((_, i) => !found[i]);
    if (missing.length) await cache.addAll(missing);
    report({type: 'progress', done: index + batch.length, total: urls.length});
  }
}
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (event.data?.type !== 'SAVE_BOOK' || !port) return;
  if (!event.source?.url.startsWith(scope)) return;
  listeners.add(port);
  if (!activeSave) {
    activeSave = saveBook()
      .then(() => report({type: 'complete'}), () => report({type: 'error'}))
      .finally(() => {
        for (const listener of listeners) listener.close();
        listeners.clear();
        activeSave = undefined;
      });
  }
  event.waitUntil(activeSave);
});
