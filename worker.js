// The generated allowlist only contains build assets. Never store reviews or API calls.
const scope = new URL(self.registration.scope)
const paths = new Set(FILES.map((file) => new URL(file, scope).pathname))
const prefix = 'diffshift:' + scope.pathname + ':'
const cacheName = prefix + VERSION
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...paths])))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(prefix) && key !== cacheName) ||
                (scope.pathname === '/' && /^(?:diffshift|diffinity|differ)-[0-9a-f]{12}$/.test(key)),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  const path = url.pathname === scope.pathname + 'index.html' ? scope.pathname : url.pathname
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !paths.has(path) ||
    request.headers.has('PRIVATE-TOKEN')
  )
    return
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(path)) || fetch(request)),
  )
})
