const CACHE_NAME = "koda-v2"

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => /^koda-v\d+$/.test(name) && name !== CACHE_NAME)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || request.mode === "navigate" || url.origin !== self.location.origin ||
      !url.pathname.startsWith("/_next/static/")) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    const cached = await cache.match(request)
    if (cached) return cached
    const response = await fetch(request)
    if (response.ok && !response.redirected && !/\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") ?? "")) {
      await cache.put(request, response.clone()).catch(() => {})
    }
    return response
  })())
})
