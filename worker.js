// The generated allowlist only contains build assets. Never store reviews or API calls.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => /^(?:diffshift|diffinity|differ)-[0-9a-f]{12}$/.test(key) && key !== VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !FILES.includes(url.pathname) ||
    request.headers.has('PRIVATE-TOKEN')
  )
    return
  event.respondWith(
    caches.open(VERSION).then(async (cache) => (await cache.match(url.pathname)) || fetch(request)),
  )
})
