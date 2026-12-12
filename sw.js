// versão: checklist-frota-4
const CACHE_NAME = "simonetti-" + Date.now();
const urlsToCache = [
  "./",
  "./index.html",
  "./menu.html",
  "./manifest.json",
  "./auth-check.js",
  "./js/menu.js",          // <--- ADICIONE ESTE
  "./js/firebase-config.js", // <--- ADICIONE ESTE (o menu depende dele)
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Tenta baixar um por um para não travar tudo se algo faltar
      return Promise.allSettled(
        urlsToCache.map(url => cache.add(url))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => 
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(
    caches.match(event.request).then((res) => res || fetch(event.request))
  );
});
