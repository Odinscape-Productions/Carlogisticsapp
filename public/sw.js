self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
  let message={};
  try{message=event.data?.json()||{}}catch{}
  const notice={
    pickup:{body:'A collection checklist needs attention. Open Relay when it is safe.',tag:'relay-collection',screen:'jobs'},
    delivery:{body:'Your assigned jobs have changed. Check Relay when parked.',tag:'relay-job-details',screen:'updates'},
    'office-review':{body:'A dispatch item needs your review.',tag:'relay-office-review',screen:'attention'},
    'owner-review':{body:'The office escalated an item for your review.',tag:'relay-owner-review',screen:'attention'},
    'owner-digest':{body:Number.isSafeInteger(message.count)&&message.count>0?'Shift update. '+message.count+' '+(message.count===1?'review remains':'reviews remain')+' unresolved.':'Shift update. Reviews are waiting.',tag:'relay-owner-digest',screen:'attention'},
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

