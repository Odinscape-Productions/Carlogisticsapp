const shellCache='relay-web-shell-2';
const shellFiles=['/','/app.js','/desk.js','/fleet-map.js','/desk.css','/app.css','/designs.css','/manrope.woff2','/relay-road.webp','/relay-192.png','/relay-512.png','/manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(shellCache);
  await cache.addAll(shellFiles);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('relay-web-shell-')&&name!==shellCache)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin||!shellFiles.includes(u.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(shellCache);
    try{
      const fresh=await fetch(event.request);
      if(fresh.ok&&!fresh.redirected)await cache.put(u.pathname,fresh.clone()).catch(()=>{});
      return fresh;
    }catch{return await cache.match(u.pathname)||Response.error()}
  })());
});
self.addEventListener('push',event=>{
  let message={};
  try{message=event.data?.json()||{}}catch{}
  const notice={
    late:{body:'A delivery may be late. Open the assistant for details.',tag:'relay-arrival',screen:'assist'},
    pickup:{body:'A collection checklist needs attention. Open Relay when it is safe.',tag:'relay-collection',screen:'jobs'},
    delivery:{body:'Your assigned jobs have changed. Check Relay when parked.',tag:'relay-job-details',screen:'updates'},
    'office-review':{body:'A dispatch item needs your review.',tag:'relay-office-review',screen:'attention'},
    'owner-review':{body:'The office escalated an item for your review.',tag:'relay-owner-review',screen:'attention'},
    'owner-digest':{body:Number.isSafeInteger(message.count)&&message.count>0?'Shift update. '+message.count+' '+(message.count===1?'review remains':'reviews remain')+' unresolved.':'Shift update. Reviews are waiting.',tag:'relay-owner-digest',screen:'attention'},
    'review-question':{body:'The office asked about a review. Reply in Relay when parked.',tag:'relay-review-question',screen:'updates'},
    'office-review-reply':{body:'A driver replied to a review.',tag:'relay-review-reply',screen:'attention'},
    'driver-off-shift':{body:'You have a job underway and are clocked off. Check Relay when parked.',tag:'relay-driver-readiness',screen:'jobs'},
    'driver-location':{body:'Relay has no current shared location for your job. Check location sharing when parked.',tag:'relay-driver-readiness',screen:'jobs'},
    'incident-response':{body:'Dispatch updated your incident report.',tag:'relay-incident',screen:'jobs'},
    support:{body:'A new support message is ready to read.',tag:'relay-support',screen:'support'}
  };
  const {body,tag,screen}=Object.hasOwn(notice,message.kind)?notice[message.kind]:notice.support;
  event.waitUntil(self.registration.showNotification('Relay Dispatch',{
    body,tag,icon:'/relay-192.png',badge:'/relay-192.png',data:{route:'/?screen='+screen}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const screen=event.notification.data?.screen;
    const target=new URL(['jobs','support','updates','device','live','attention'].includes(screen)?'/?screen='+screen:event.notification.data?.route||'/',self.location.origin);
    if(target.origin!==self.location.origin)return;
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>new URL(client.url).origin===target.origin);
    if(existing){
      existing.postMessage({type:'relay-navigate',screen:target.searchParams.get('screen')});
      await existing.focus();
    }else await self.clients.openWindow(target.href);
  })());
});

