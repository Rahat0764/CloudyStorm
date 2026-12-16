// Offline-first Service Worker: caches the entire self-contained game locally in
// the browser on first visit so subsequent launches load instantly with zero network latency.
const CACHE='cloudystorm-pwa-v4'
const ASSETS=['./','./index.html','./manifest.webmanifest']

self.addEventListener('install',e=>{
 e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS).catch(()=>{})).then(()=>self.skipWaiting()))
})

self.addEventListener('activate',e=>{
 e.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
   .then(()=>self.clients.claim())
 )
})

self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return
 e.respondWith(
  caches.match(e.request,{ignoreSearch:true}).then(cached=>{
   const net=fetch(e.request).then(res=>{
    if(res&&res.ok){
     const copy=res.clone()
     caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{})
    }
    return res
   }).catch(()=>cached)
   return cached||net
  })
 )
})
