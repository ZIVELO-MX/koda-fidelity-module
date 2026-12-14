const CACHE_NAME = "koda-v3"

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
  if (request.method !== "GET" || request.mode === "navigate" ||
      request.cache === "reload" || request.cache === "no-store" || url.origin !== self.location.origin ||
      !url.pathname.startsWith("/_next/static/")) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    const cached = await cache.match(request)
    if (cached) return cached
    const response = await fetch(request)
    // Development bundles can reuse their URL between checkouts. Cache only
    // resources the server explicitly marks safe to reuse without revalidation.
    const policy = response.headers.get("cache-control") ?? ""
    if (response.ok && !response.redirected && /\bimmutable\b/i.test(policy) &&
        !/\b(?:private|no-store|no-cache)\b/i.test(policy)) {
      await cache.put(request, response.clone()).catch(() => {})
    }
    return response
  })())
})
