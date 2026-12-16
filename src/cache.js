// Persistent Browser Local Cache (IndexedDB + Service Worker PWA registration +
// one-tap standalone offline HTML save) so heavy procedural 3D cloud volumes and
// terrain height grids are generated once, cached locally in the browser, and
// loaded in milliseconds on every subsequent visit while HTML updates stay instant.

export const SW_CACHE_VERSION='cloudystorm-pwa-v5'
const DB_NAME='cloudystorm-local-v1'
const STORE='buffers'
let isPlayingFn=()=>false

function openDb(){
 return new Promise(resolve=>{
  if(typeof indexedDB==='undefined'){resolve(null);return}
  try{
   const req=indexedDB.open(DB_NAME,1)
   req.onupgradeneeded=()=>req.result.createObjectStore(STORE)
   req.onsuccess=()=>resolve(req.result)
   req.onerror=()=>resolve(null)
  }catch{resolve(null)}
 })
}

export async function loadCached(key){
 const db=await openDb()
 if(!db)return null
 return new Promise(resolve=>{
  try{
   const tx=db.transaction(STORE,'readonly')
   const req=tx.objectStore(STORE).get(key)
   req.onsuccess=()=>resolve(req.result||null)
   req.onerror=()=>resolve(null)
  }catch{resolve(null)}
 })
}

export async function saveCached(key,val){
 const db=await openDb()
 if(!db)return false
 return new Promise(resolve=>{
  try{
   const tx=db.transaction(STORE,'readwrite')
   tx.objectStore(STORE).put(val,key)
   tx.oncomplete=()=>resolve(true)
   tx.onerror=()=>resolve(false)
  }catch{resolve(false)}
 })
}

export function nextFrame(){
 return new Promise(r=>typeof requestAnimationFrame!=='undefined'?requestAnimationFrame(()=>setTimeout(r,0)):setTimeout(r,0))
}

// Kick off SW check & version handshake immediately (before heavy 3D boot even starts!)
export function initServiceWorkerSync(getPlaying){
 if(getPlaying)isPlayingFn=getPlaying
 if(typeof window==='undefined'||!('serviceWorker' in navigator))return
 navigator.serviceWorker.addEventListener('message',e=>{
  if(e.data?.type==='CS_SW_PING'&&e.ports?.[0]){
   e.ports[0].postMessage({cache:SW_CACHE_VERSION,playing:!!isPlayingFn()})
  }
 })
 if(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1'){
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
   reg.update?.().catch(()=>{})
  }).catch(()=>{})
 }
}

export async function registerOfflineCache(onStatus){
 if(typeof window==='undefined')return false
 if(location.protocol==='file:'){
  onStatus?.('Local file · 100% Offline')
  return true
 }
 let cached=false
 if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
  try{
   const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
   reg.update?.().catch(()=>{})
   await navigator.serviceWorker.ready
   cached=!!reg
  }catch{}
 }
 if('caches' in window){
  try{
   // Purge any legacy pre-v5 caches from client side too
   const keys=await caches.keys()
   await Promise.all(keys.filter(k=>k!==SW_CACHE_VERSION).map(k=>caches.delete(k)))
   const c=await caches.open(SW_CACHE_VERSION)
   const res=await fetch(location.href,{cache:'no-cache'})
   if(res&&res.ok){await c.put('./index.html',res.clone());await c.put('./',res)}
   cached=true
  }catch{}
 }
 onStatus?.(cached?'Cached in browser · Offline ready':'Local memory ready')
 return cached
}

export function saveStandaloneCopy(){
 if(typeof document==='undefined')return
 const html='<!doctype html>\n'+document.documentElement.outerHTML
 const blob=new Blob([html],{type:'text/html;charset=utf-8'})
 const url=URL.createObjectURL(blob)
 const a=document.createElement('a')
 a.href=url;a.download='CloudyStorm-Offline.html'
 document.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),4000)
}
