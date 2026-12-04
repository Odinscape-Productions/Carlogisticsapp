const previewCache='relay-pages-preview-v4';
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(previewCache);
    await cache.add(new URL('./',self.registration.scope));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate')return;
  event.respondWith(fetch(event.request).catch(async()=>{
    const cache=await caches.open(previewCache);
    return await cache.match(new URL('./',self.registration.scope))||Response.error();
  }));
});
