const CACHE_NAME = 'qumsays-v3-cache';
const FILES_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './api.js',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES_TO_CACHE)));
});

self.addEventListener('fetch', (event) => {
  // Network first, fallback to cache (skip API requests)
  if (event.request.url.includes(':3000')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});