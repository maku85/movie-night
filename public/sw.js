// Caches only the build's static files (JS, CSS, fonts). Pages, API responses and anything that
// depends on who is signed in always go to the network.
const CACHE = "movie-night-static-v3";
const MAX_ENTRIES = 150;
// The dev server does not hash file names, so a cached copy would hide every code change.
const LOCAL = ["localhost", "127.0.0.1"].includes(self.location.hostname);

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Caches left by earlier versions of this worker.
      for (const name of await caches.keys()) {
        if (name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

// File names under /_next/static/ contain a content hash, so an old entry is never stale, only
// useless after a deploy. Keep the newest ones and drop the rest.
async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) {
    await cache.delete(key);
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (LOCAL || event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/_next/static/")) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) {
        try {
          await cache.put(event.request, response.clone());
          await trim(cache);
        } catch {
          // A full or unavailable cache must never break the page.
        }
      }
      return response;
    }),
  );
});
