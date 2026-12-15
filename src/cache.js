// Persistent Browser Local Cache (IndexedDB + Service Worker PWA registration +
// one-tap standalone offline HTML save) so heavy procedural 3D cloud volumes and
// terrain height grids are generated once, cached locally in the browser, and
// loaded in milliseconds on every subsequent visit without online re-fetching.

const DB_NAME='cloudystorm-local-v1'
const STORE='buffers'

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

// Registers the offline-first Service Worker so index.html & manifest are cached
// directly in Browser Cache Storage (zero online file fetches after first open).
export async function registerOfflineCache(onStatus){
 if(typeof window==='undefined')return false
 if(location.protocol==='file:'){
  onStatus?.('Local file · 100% Offline')
  return true
 }
 let cached=false
 if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
  try{
   const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'})
   reg.update?.().catch(()=>{})
   await navigator.serviceWorker.ready
   cached=!!reg
  }catch{}
 }
 // Warm Cache Storage API directly as well so main document is pinned locally
 if('caches' in window){
  try{
   const c=await caches.open('cloudystorm-shell-v3')
   await c.add(location.href)
   cached=true
  }catch{}
 }
 onStatus?.(cached?'Cached in browser · Offline ready':'Local memory ready')
 return cached
}

// Saves a complete self-contained offline copy of CloudyStorm.html to device storage.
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
