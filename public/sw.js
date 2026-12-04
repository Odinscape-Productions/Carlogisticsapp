self.addEventListener('push',event=>{
  let message={};
  try{message=event.data?.json()||{}}catch{}
  event.waitUntil(self.registration.showNotification('Relay Dispatch',{
    body:message.kind==='pickup'?'A collection checklist needs attention. Open Relay when it is safe.':'A new support message is ready to read.',
    tag:message.kind==='pickup'?'relay-collection':'relay-support',
    icon:'/relay-192.png',badge:'/relay-192.png',
    data:{route:message.kind==='pickup'?'/?screen=jobs':'/?screen=support'}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const target=new URL(event.notification.data?.route||'/',self.location.origin);
    if(target.origin!==self.location.origin)return;
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>new URL(client.url).origin===target.origin);
    if(existing){
      existing.postMessage({type:'relay-navigate',screen:target.searchParams.get('screen')});
      await existing.focus();
    }else await self.clients.openWindow(target.href);
  })());
});
