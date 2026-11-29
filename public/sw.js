// Keeps the app usable on a weak network.
// - App files (/_next/static, icons, item photos): from the phone first, because they never change at the same URL.
// - Pages: from the network first. If the network fails or is too slow, the last saved copy opens.
// Orders are not sent through here. The order screen keeps unsent orders on the phone and sends them later.

const STATIC_CACHE = "godown-static-v1";
const PAGE_CACHE = "godown-pages-v1";
const PAGE_TIMEOUT_MS = 6000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => ![STATIC_CACHE, PAGE_CACHE].includes(key)).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  // The app sends this on logout, so the next person does not see saved pages.
  if (event.data === "clear-pages") event.waitUntil(caches.delete(PAGE_CACHE));
});

function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /^\/api\/items\/[^/]+\/photo$/.test(url.pathname);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), PAGE_TIMEOUT_MS))]);
    if (response.ok && !response.redirected) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isStatic(url)) event.respondWith(cacheFirst(request));
  else if (request.mode === "navigate" && url.pathname === "/shop") event.respondWith(networkFirst(request));
});
