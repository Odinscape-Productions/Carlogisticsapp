const previewCache='relay-pages-preview-fleet';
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

