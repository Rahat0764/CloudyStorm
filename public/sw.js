// Offline-ready + Always-Fresh Service Worker:
// - Online: fast 900ms-raced network-first HTML navigation so new deploys load on the very first visit.
// - Offline / slow network: instant local Cache Storage fallback with zero network dependency.
// - Preserves `cloudystorm-assets-*` persistent game asset caches across code deployments!
const CACHE = 'cloudystorm-pwa-v24'
const ASSET_CACHE_PREFIX = 'cloudystorm-assets-'
const ASSETS = ['./', './index.html', './manifest.webmanifest']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await Promise.all(
        ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' })
            if (res && res.ok) await c.put(url, res)
          } catch {}
        }),
      )
    }).then(() => self.skipWaiting()),
  )
})

function pingClient(client) {
  return new Promise((resolve) => {
    const ch = new MessageChannel()
    const timer = setTimeout(() => resolve(null), 250)
    ch.port1.onmessage = (ev) => { clearTimeout(timer); resolve(ev.data || null) }
    try { client.postMessage({ type: 'CS_SW_PING', cache: CACHE }, [ch.port2]) }
    catch { clearTimeout(timer); resolve(null) }
  })
}

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    const stale = keys.filter((k) => k !== CACHE && !k.startsWith(ASSET_CACHE_PREFIX))
    const hadOld = stale.length > 0
    await Promise.all(stale.map((k) => caches.delete(k)))
    await self.clients.claim()
    if (hadOld) {
      const clients = await self.clients.matchAll({ type: 'window' })
      for (const client of clients) {
        const info = await pingClient(client)
        if (!info || (info.cache !== CACHE && !info.playing)) {
          try { await client.navigate(client.url) } catch {}
        }
      }
    }
  })())
})

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const accept = e.request.headers.get('accept') || ''
  const isNav = e.request.mode === 'navigate' || accept.includes('text/html')
  if (isNav) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const cached = (await cache.match('./index.html')) || (await cache.match(e.request, { ignoreSearch: true }))
      const netPromise = fetch(e.request, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok) {
          cache.put('./index.html', res.clone()).catch(() => {})
          cache.put('./', res.clone()).catch(() => {})
        }
        return res
      }).catch(() => null)
      if (!cached) {
        const fresh = await netPromise
        return fresh || Response.error()
      }
      const raced = await Promise.race([netPromise, new Promise((r) => setTimeout(() => r(null), 900))])
      return raced || cached
    })())
    return
  }

  // Check persistent installed asset cache first for `/assets/(tex|models|hdri)/` files
  const isGameAsset = /\/assets\/(tex|models|hdri)\//.test(e.request.url)
  e.respondWith((async () => {
    if (isGameAsset) {
      const assetCache = await caches.open('cloudystorm-assets-v1')
      const hit = await assetCache.match(e.request, { ignoreSearch: true })
      if (hit) return hit
    }
    const cache = await caches.open(CACHE)
    const cached = await cache.match(e.request, { ignoreSearch: true })
    const net = fetch(e.request).then((res) => {
      if (res && res.ok && !isGameAsset) cache.put(e.request, res.clone()).catch(() => {})
      return res
    }).catch(() => cached)
    return cached || net
  })())
})
