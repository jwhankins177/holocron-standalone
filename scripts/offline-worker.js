const scope = self.registration.scope;
const url = path => new URL(path,scope).href;
const manifestUrl = url('offline-manifest.json');
const readyUrl = url('offline-art-ready');
let transfer;

let preparing;
async function loadManifest(cache){
 const cached=await cache.match(manifestUrl);
 if(cached)return cached.json();
 const response=await fetch(manifestUrl,{cache:'no-store',credentials:'same-origin'});
 if([401,403,423].includes(response.status))return null;
 if(!response.ok)throw Error('Unable to download the offline manifest.');
 return response.json();
}
async function ensureShell(){
 if(preparing)return preparing;
 preparing=(async()=>{
  const cache=await caches.open(cacheKey);
  if(await cache.match(manifestUrl))return true;
  const manifest=await loadManifest(cache);
  // Install the recovery worker even when the owner cookie is missing.
  // Application files remain protected and will be saved only after unlock.
  if(!manifest)return false;
  if(manifest.key!==cacheKey)throw Error('Offline files are from different builds.');
  await cache.addAll(manifest.shell.map(url));
  await cache.put(manifestUrl,new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/json'}}));
  return true;
 })();
 try{return await preparing}finally{preparing=undefined}
}
async function offlineMatch(request){
 const current=await (await caches.open(cacheKey)).match(request,{ignoreSearch:true});
 if(current)return current;
 // Preserve the previous installed shell if the update happened while locked/offline.
 const keys=(await caches.keys()).filter(key=>key!==cacheKey&&key.startsWith('holocron-standalone-')).reverse();
 for(const key of keys){const old=await (await caches.open(key)).match(request,{ignoreSearch:true});if(old)return old}
}
self.addEventListener('install',event=>event.waitUntil(ensureShell()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const {request}=event;
 if(request.method!=='GET'||!request.url.startsWith(scope))return;
 const pathname=new URL(request.url).pathname;
 if(pathname==='/unlock'||pathname.startsWith('/api/')||pathname==='/sw.js')return;
 if(request.mode==='navigate'){
  // Always check the live access gate when connected, never substitute an old
  // cached page for an HTTP authentication failure. Offline data stays local.
  event.respondWith((async()=>{
   try{
    const response=await fetch(request);
    if(response.ok&&!response.redirected&&new URL(response.url||request.url).pathname!=='/unlock'){
     // Preparing a cache is optional for navigation and may race another deployment.
     void ensureShell().catch(()=>{});
    }
    return response;
   }catch(error){const saved=await offlineMatch(request);if(saved)return saved;throw error}
  })());
  return;
 }
 event.respondWith((async()=>{
  const cache=await caches.open(cacheKey);
  const saved=await cache.match(request,{ignoreSearch:true});
  if(saved)return saved;
  try{return await fetch(request)}catch(error){const previous=await offlineMatch(request);if(previous)return previous;throw error}
 })());
});

self.addEventListener('message',event=>{
 if(event.data==='skip-waiting'){
  event.waitUntil(self.skipWaiting());
  return;
 }
 const client=event.ports[0];
 if(!client||!['status','install-art'].includes(event.data))return;
 event.waitUntil((async()=>{
  if(!await ensureShell())throw Error('Private site locked. Unlock the website before saving offline files.');
  const cache=await caches.open(cacheKey);
  const manifest=await loadManifest(cache);
  if(!manifest)throw Error('Private site locked. Unlock the website before saving offline files.');
  const {art}=manifest;
  const total=art.length;
  if(await cache.match(readyUrl)){
   client.postMessage({done:total,total});
   return;
  }
  if(event.data==='status'){
   client.postMessage({done:0,total});
   return;
  }
  if(transfer)throw Error('Artwork is already being saved in another window.');
  let done=0;
  const entries=art.values();
  transfer=Promise.allSettled(Array.from({length:8},async()=>{
   for(const path of entries){
    const image=url(path);
    if(!await cache.match(image))await cache.add(image);
    done++;
    if(done%100===0&&done<total)client.postMessage({done,total});
   }
  }));
  try{
   const results=await transfer;
   if(results.some(result=>result.status==='rejected')||done!==total){
    throw Error('Artwork download paused. Reopen this menu to retry.');
   }
   await cache.put(readyUrl,new Response('ready'));
   client.postMessage({done,total});
  }finally{
   transfer=undefined;
  }
 })().catch(error=>client.postMessage({done:0,total:0,error:error.message})));
});
