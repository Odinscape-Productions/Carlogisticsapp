const previewCache='relay-pages-preview-assistant-v4';
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(previewCache);
    await cache.add(new URL('./',self.registration.scope));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    await caches.delete('relay-pages-preview-fleet');
    await caches.delete('relay-pages-preview-dispatch-v5');
    await caches.delete('relay-pages-preview-internal-v1');
    await caches.delete('relay-pages-preview-journeys-v1');
    await caches.delete('relay-pages-preview-mileage-v1');
    await caches.delete('relay-pages-preview-assistant-v3');
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||new URL(event.request.url).pathname!==new URL(self.registration.scope).pathname)return;
  event.respondWith(fetch(event.request).catch(async()=>{
    const cache=await caches.open(previewCache);
    return await cache.match(new URL('./',self.registration.scope))||Response.error();
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL('./',self.registration.scope);
  const screen=event.notification.data?.screen;
  if(['jobs','support','updates','device','live','attention'].includes(screen))target.searchParams.set('screen',screen);
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>client.url.startsWith(self.registration.scope));
    if(existing){
      existing.postMessage({type:'relay-navigate',screen});
      await existing.focus();
    }else await self.clients.openWindow(target.href);
  })());
});

