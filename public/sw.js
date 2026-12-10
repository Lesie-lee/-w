/* 小W · 轻量静态壳缓存 Service Worker
   红线：仅缓存静态资源；任何 /api 动态请求与所有非 GET 请求一律放行，不拦截、不缓存。 */
const CACHE_NAME = 'xiaow-shell-v1'
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
      .catch(() => undefined),
  )
})

function isDynamicRequest(request) {
  if (request.method !== 'GET') return true
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return true
  // 任何带 /api 的路径（含 /api/xxx、多层前缀）都不缓存、不拦截
  if (url.pathname.split('/').includes('api')) return true
  if (/\/(api|health)(\/|$)/i.test(url.pathname)) return true
  return false
}

self.addEventListener('fetch', (event) => {
  if (isDynamicRequest(event.request)) return

  const request = event.request
  const isNavigation = request.mode === 'navigate'

  if (isNavigation) {
    // 导航：网络优先，弱网/离线回退缓存的静态壳，避免白屏
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => undefined)
          }
          return response
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || Response.error())),
    )
    return
  }

  // 静态资源：缓存优先，后台补新
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined)
        }
        return response
      })
    }),
  )
})
