import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const domain=read('./domain.js').replace(/^import .*\n/,'').replace(/^export /gm,'');
const reportModules=['pay','activity','staff-report','walkthrough','routes'].map(name=>read('./'+name+'.js').replace(/^import .*\n/gm,'').replace(/^export /gm,'')).join('\n');
const map=read('../public/fleet-map.js').replace(/^export /gm,'');
const previewSource='{\n'+domain+'\n'+reportModules+'\n'+read('../preview/sample-routes.js')+'\n'+read('../preview/adapter.js')+'\n}\n'+map+'\n'+read('../public/app.js').replace(/^import .*\n/,'');
const coords={latitude:53.4412,longitude:-1.6283,accuracy:10};

test('fleet map fits the viewport to the driver locations',()=>{
  const translate=runInNewContext(map+'\n({project,unproject,fit:points=>{chooseView(points,640,420);return centre}});');
  const point={lat:53.383,lon:-1.466};
  const pixels=translate.project(point,7);
  const restored=translate.unproject(pixels.x,pixels.y,7);
  assert.ok(Math.abs(restored.lon-point.lon)<0.00001);
  assert.ok(Math.abs(restored.lat-point.lat)<0.00001);
  const centre=translate.fit([point,{lat:53.52,lon:-1.13}]);
  assert.ok(centre.lon>-1.466&&centre.lon<-1.13);
  assert.ok(centre.lat>53.383&&centre.lat<53.52);
});

test('map gestures support dragging, pinch zoom, wheel zoom and keyboard controls',()=>{
  const mapTools=runInNewContext(map+'\n({bindFleetMap,view:()=>({centre,zoom})});');
  const events={};
  mapTools.bindFleetMap({addEventListener:(type,fn)=>events[type]=fn,setPointerCapture(){},
    getBoundingClientRect:()=>({left:0,top:0,width:600,height:400})},()=>{});
  const pointer=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,pointerType:'touch'});
  events.pointerdown(pointer(1,200,200));
  events.pointermove(pointer(1,235,200));
  assert.ok(mapTools.view().centre.lon<-1.5);
  events.pointerdown(pointer(2,300,200));
  events.pointermove(pointer(2,375,200));
  assert.equal(mapTools.view().zoom,8);
  events.pointerup(pointer(2,375,200));
  events.pointerup(pointer(1,235,200));
  events.wheel({deltaY:110,deltaMode:0,clientX:300,clientY:200,preventDefault(){}});
  assert.equal(mapTools.view().zoom,7);
  events.keydown({key:'+',preventDefault(){}});
  assert.equal(mapTools.view().zoom,8);
});

function browser(storage,{notification='default',locationDenied=false,mobile=false}={}){
  const notices=[],root={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
  const modal={open:false,innerHTML:'',showModal(){this.open=true},close(){this.open=false}};
  const toast={textContent:''};
  const permission={state:'prompt',addEventListener(){}};
  let notificationRequests=0,locationRequests=0,watches=0;
  const events={},entries=[null];
  let index=0;
  const history={get state(){return entries[index]},
    replaceState(entry){entries[index]=entry},
    pushState(entry){entries.splice(++index,entries.length,entry)},
    back(){if(index>0)events.popstate({state:entries[--index]})}};
  const registration={showNotification:async(title,options)=>notices.push({title,...options})};
  const client=runInNewContext(previewSource+
    '\n({api,refresh,enableNotifications,disableNotifications,permissionSetup,devicePage,requestLocation,toggleGPS,jobById,setPage,driverJobs,navigationLink,show,closeModal,fixAtTime,speedLabel});',{
    document:{hidden:false,querySelector:selector=>({'#root':root,'#modal':modal,'#toast':toast}[selector]),activeElement:null,addEventListener(){},hasFocus:()=>false},
    window:{addEventListener:(type,fn)=>events[type]=fn},history,navigator:{
      onLine:true,
      permissions:{query:async()=>permission},
      serviceWorker:{register:async()=>registration,ready:Promise.resolve(registration),addEventListener(){}},
      geolocation:{
        getCurrentPosition(success,fail){locationRequests++;if(locationDenied)fail({code:1});else {permission.state='granted';success({coords})}},
        watchPosition(){watches++;return 1},
        clearWatch(){}
      }
    },
    Notification:{permission:notification,async requestPermission(){notificationRequests++;return this.permission='granted'}},
    isSecureContext:true,location:{href:'https://example.test/relay/',search:'',protocol:'https:'},
    URL,URLSearchParams,crypto:{randomUUID},matchMedia:query=>({matches:mobile&&query==='(pointer: coarse)'}),
    structuredClone,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){}
  });
  return {
    client,notices,toast,root,modal,history,
    stats:()=>({notificationRequests,locationRequests,watches}),
    async signIn(login){
      await client.refresh(true);
      await client.api('/api/login',{login,password:'relay-preview'});
      await client.refresh(true);
    }
  };
}

test('mobile Back closes a dialog, restores the previous screen and stays on the Jobs hub',async()=>{
  const {client,modal,history,root,signIn}=browser(new Map(),{mobile:true});
  await signIn('driver');
  client.setPage('shifts');
  client.show('test','','Test dialog','');
  assert.equal(modal.open,true);
  history.back();
  assert.equal(modal.open,false);
  assert.equal(history.state.screen,'shifts');
  history.back();
  assert.match(root.innerHTML,/<h1>My deliveries<\/h1>/);
  history.back();
  history.back();
  assert.equal(history.state.screen,'jobs');
  assert.match(root.innerHTML,/<h1>My deliveries<\/h1>/);
});

test('journey playback uses the original fix and reports missing speeds and gaps',()=>{
  const {fixAtTime,speedLabel}=browser(new Map()).client;
  const parked={at:1000,segment:0,speedMps:0},moving={at:5000,segment:0,speedMps:15};
  const resumed={at:30000,segment:1,speedMps:null};
  const points=[parked,moving,resumed];
  assert.equal(fixAtTime(points,3000),parked);
  assert.equal(fixAtTime(points,5500),null);
  assert.equal(fixAtTime(points,30000),resumed);
  assert.equal(speedLabel(parked.speedMps),'0 mph');
  assert.equal(speedLabel(moving.speedMps),'34 mph');
  assert.match(speedLabel(resumed.speedMps),/unavailable/i);
});

test('the internal walkthrough clears old browser data and offers dedicated staff sections',async()=>{
  const storage=new Map([['relay-walkthrough-v4',JSON.stringify({jobs:[{car:'Obsolete sample'}]})],['other-app','preserved']]);
  const demo=browser(storage);
  const primary=()=>[...demo.root.innerHTML.matchAll(/class="nav" data-action="page" data-id="([^"]+)"/g)].map(match=>match[1]);
  await demo.signIn('owner');
  assert.equal(storage.has('relay-walkthrough-v4'),false);
  assert.equal(storage.get('other-app'),'preserved');
  assert.doesNotMatch(demo.root.innerHTML,/Obsolete sample|Driver board|Workspace design/);
  assert.deepEqual(primary(),['jobs','live','vehicles','support','attention','shifts','pay','team','activity']);
  assert.match(demo.root.innerHTML,/Škoda Octavia Estate/);
  assert.doesNotMatch(demo.root.innerHTML,/Customer requests|Live dispatch map|Pay period/);
  demo.client.setPage('live');
  assert.match(demo.root.innerHTML,/Recorded route|Driver locations/);
  assert.doesNotMatch(demo.root.innerHTML,/Vehicle register|Pay period/);
  await demo.client.api('/api/logout',{});
  await demo.signIn('driver');
  assert.deepEqual(primary(),['jobs','support','shifts']);
});

test('office and owner open Jobs, and driver navigation follows the current vehicle leg',async()=>{
  const storage=new Map(),office=browser(storage),owner=browser(storage),driver=browser(storage);
  for(const [session,role] of [[office,'office'],[owner,'owner']]){
    await session.signIn(role);
    assert.match(session.root.innerHTML,/<h1>Jobs<\/h1>/);
    assert.match(session.root.innerHTML,/Open RL-1042/);
    session.client.setPage('pay');
    assert.match(session.root.innerHTML,/<h1>Payments<\/h1>/);
    if(role==='office')assert.match(session.root.innerHTML,/Record or edit mileage for RL-1042/);
    assert.equal((await session.client.api('/api/job-mileage?job=RL-1042')).driver,'jamie');
    const route=await session.client.api('/api/route/RL-1042');
    assert.ok(route.points.length>50);
    assert.ok(route.road?.shape.length>10);
    assert.equal(route.sample,true);
  }
  await driver.signIn('driver');
  assert.match(driver.root.innerHTML,/<h1>My deliveries<\/h1>/);
  assert.match(driver.client.driverJobs(),/Škoda Octavia Estate[\s\S]*Navigate to drop-off with Google Maps[\s\S]*Vauxhall Corsa/);
  const link=job=>new URL(driver.client.navigationLink(job).match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'));
  const delivery=link(driver.client.jobById('RL-1042'));
  assert.equal(delivery.origin,'https://www.google.com');
  assert.equal(delivery.searchParams.get('dir_action'),'navigate');
  assert.equal(delivery.searchParams.get('travelmode'),'driving');
  assert.equal(delivery.searchParams.get('destination'),'BCA Leeds, Pontefract Lane, Cross Green Business Park, Leeds, LS9 0PS');
  const pickup=link(driver.client.jobById('RL-1045'));
  assert.equal(pickup.searchParams.get('destination'),'Hull Paragon station, Ferensway, Hull, HU1 3QX');
  assert.equal(driver.client.navigationLink({...driver.client.jobById('RL-1045'),step:4}),'');
});

test('preview asks for permissions, shows local update alerts and keeps GPS coordinates out of browser storage',async()=>{
  const storage=new Map(),driver=browser(storage),office=browser(storage);
  await driver.signIn('driver');
  assert.match(driver.client.permissionSetup(),/Allow notifications/);
  assert.match(driver.client.permissionSetup(),/Allow location/);
  assert.deepEqual(driver.stats(),{notificationRequests:0,locationRequests:0,watches:0});
  await driver.client.enableNotifications();
  assert.equal(driver.stats().notificationRequests,1);
  assert.equal(driver.notices[0].data.screen,'device');
  assert.match(driver.client.devicePage(),/On while Relay is open/);
  await driver.client.requestLocation();
  assert.equal(driver.stats().locationRequests,1);
  assert.match(driver.client.devicePage(),/Allowed/);
  assert.equal(driver.stats().watches,0);
  assert.doesNotMatch(storage.get('relay-walkthrough-v5'),/53\.4412/);

  await office.signIn('office');
  const job=office.client.jobById('RL-1045');
  await office.client.api('/api/action',{...job,action:'job',due:'19:00'});
  await driver.client.refresh(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(driver.notices.at(-1).data.screen,'updates');
  assert.doesNotMatch(driver.notices.at(-1).body,/Vauxhall Corsa|19:00|Doncaster/);
  await assert.rejects(driver.client.api('/api/action',{action:'step',id:job.id,from:0,location:'Hull'}),/Clock on or confirm/);
  await driver.client.api('/api/action',{action:'step',id:job.id,from:0,location:'Hull',readinessAcknowledged:'off-shift'});
  await driver.client.api('/api/action',{action:'clock-in'});
  await driver.client.refresh(true);
  await driver.client.toggleGPS(driver.client.jobById(job.id));
  assert.equal(driver.stats().watches,1);
  assert.equal(driver.client.jobById(job.id).siteConfigured,true);
  assert.doesNotMatch(storage.get('relay-walkthrough-v5'),/53\.4412|1\.6283/);

  await driver.client.disableNotifications();
  const previous=driver.notices.length;
  await office.client.api('/api/action',{...job,action:'job',due:'20:00'});
  await driver.client.refresh(true);
  assert.equal(driver.notices.length,previous);
});

test('blocked permissions show settings guidance and avoid repeated prompts',async()=>{
  const driver=browser(new Map(),{notification:'denied',locationDenied:true});
  await driver.signIn('driver');
  await driver.client.enableNotifications();
  assert.equal(driver.stats().notificationRequests,0);
  assert.match(driver.toast.textContent,/browser settings/);
  await driver.client.requestLocation();
  assert.match(driver.toast.textContent,/Location is blocked/);
  assert.match(driver.client.devicePage(),/Allow location in this site/);
});

test('simulated driver failures alert the office and stay quiet for the owner until escalated',async()=>{
  const storage=new Map(),driver=browser(storage),office=browser(storage),owner=browser(storage);
  await driver.signIn('driver');
  await office.signIn('office');
  await owner.signIn('owner');
  const id='RL-1045';
  await driver.client.api('/api/action',{action:'clock-in'});
  await driver.client.api('/api/action',{action:'step',id,from:0,location:'Hull',readinessAcknowledged:'location'});
  await driver.client.api('/api/action',{action:'site',id,mode:'arrive'});
  await driver.client.api('/api/action',{action:'site',id,mode:'leave'});
  await office.client.refresh(true);
  await owner.client.refresh(true);
  assert.match(office.toast.textContent,/new item needs review/);
  assert.equal(owner.toast.textContent,'');
  const review=(await office.client.api('/api/state')).reviews.find(item=>item.jobId===id);
  assert.match(review.description,/Left collection site/);
  await office.client.api('/api/action',{action:'review-question',id:review.id,message:'Why was the checklist incomplete?'});
  await driver.client.refresh(true);
  assert.match(driver.toast.textContent,/office asked about a review/);
  await driver.client.api('/api/action',{action:'review-reply',id:review.id,message:'Reception asked me to use the other entrance.'});
  await office.client.refresh(true);
  assert.match(office.toast.textContent,/driver replied to a review/);
  await owner.client.refresh(true);
  assert.equal(owner.toast.textContent,'');
  await office.client.api('/api/action',{action:'escalate-review',id:review.id,note:'Review a client exception.'});
  await owner.client.refresh(true);
  assert.match(owner.toast.textContent,/Office escalated 1 item/);
  await office.client.api('/api/action',{action:'review-decision',id:review.id,revision:1,outcome:'Confirmed with driver',note:'Confirmed the handover with the driver.'});
  const resolved=(await owner.client.api('/api/state')).reviews.find(item=>item.id===review.id);
  assert.equal(resolved.resolved,true);
  assert.equal(resolved.by,'Ellie Morris');
  await driver.client.api('/api/action',{action:'check',id,location:'Hull',status:'Delayed',note:'Reception is closed.',flag:true});
  await office.client.refresh(true);
  office.toast.textContent='';
  await driver.client.api('/api/action',{action:'site',id,mode:'arrive'});
  await driver.client.api('/api/action',{action:'site',id,mode:'leave'});
  await office.client.refresh(true);
  assert.match(office.toast.textContent,/new item needs review/);
  const combined=(await office.client.api('/api/state')).reviews.find(item=>item.jobId===id&&item.type==='job');
  assert.match(combined.description,/Reception is closed.*Left collection site/);
});
