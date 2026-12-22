// The production build supplies files and build. Installation is opt-in.
const scope = self.registration.scope
const prefix = 'apex:' + scope + ':'
const cacheName = prefix + build
const urls = new Set(files.map(file => new URL(file, scope).href))

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' && request.method !== 'HEAD') return
  const url = new URL(request.url)
  url.search = ''
  if (url.href === scope) url.pathname += 'index.html'
  if (!urls.has(url.href)) return
  // Online previews must always see the current build.
  event.respondWith(fetch(request).catch(async error => {
    const cached = await caches.match(url.href, { cacheName })
    if (!cached) throw error
    return request.method === 'HEAD' ? new Response(null, { headers: cached.headers }) : cached
  }))
})
