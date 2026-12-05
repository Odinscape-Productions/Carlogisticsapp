import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { makeRelay } from './index.js';
import { applyAction, viewFor } from './domain.js';

test('shared workspace, owner privileges, pickup exceptions and photo permissions',async t=>{
  const origin='https://relay.test';
  const demoPassword='example-demo-password';
  const ownerPassword='separate-owner-password';
  const delivered=[];
  const pushSend=async(subscription,payload,vapid)=>delivered.push({subscription,payload,vapid});
  const {server,close}=makeRelay({dbPath:':memory:',origin,secure:true,ownerLogin:'owner',ownerPassword,demo:true,demoPassword,pushSend});
  t.after(close);
  const handler=server.listeners('request')[0];
  async function request(path,body,cookie='',overrideOrigin=origin){
    const headers={};
    const result={status:0,headers,body:null};
    const res={
      headersSent:false,
      setHeader(name,value){headers[name.toLowerCase()]=value},
      writeHead(status,newHeaders){result.status=status;this.headersSent=true;for(const [key,value] of Object.entries(newHeaders))this.setHeader(key,value)},
      end(value){result.body=headers['content-type']?.startsWith('application/json')?JSON.parse(value):value}
    };
    const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);
    Object.assign(req,{method:body===undefined?'GET':'POST',url:path,socket:{remoteAddress:'test'},headers:{cookie,origin:overrideOrigin,'content-type':'application/json'}});
    await handler(req,res);
    return result;
  }
  const state=cookie=>request('/api/state',undefined,cookie);
  const action=(cookie,action,details)=>request('/api/action',{action,...details},cookie);
  async function login(login,password){
    const result=await request('/api/login',{login,password});
    assert.equal(result.status,200);
    assert.match(result.headers['set-cookie'],/HttpOnly.*SameSite=Strict.*Secure/);
    return result.headers['set-cookie'].split(';')[0];
  }

  assert.equal((await request('/')).status,200);
  assert.equal((await request('/app.js')).status,200);
  assert.match((await request('/manifest.webmanifest')).headers['content-type'],/application\/manifest/);
  assert.equal((await request('/relay-192.png')).status,200);
  assert.equal((await request('/sw.js')).status,200);
  assert.equal((await state('')).status,401);
  assert.equal((await request('/api/login',{login:'owner',password:ownerPassword},'','https://unrelated.test')).status,403);
  assert.equal((await request('/api/login',{login:'owner',password:demoPassword})).status,401);
  const owner=await login('owner',ownerPassword),office=await login('office',demoPassword);
  const driver=await login('driver',demoPassword),otherDriver=await login('taylor',demoPassword);
  assert.equal((await action(driver,'live-position',{tab:'off-shift',fix:{lat:53,lon:-1,accuracy:10}})).status,409);
  assert.equal((await action(driver,'clock-in',{})).status,200);
  assert.equal((await action(office,'clock-in',{})).status,200);
  assert.equal((await action(driver,'clock-in',{})).status,409);
  assert.ok((await state(owner)).body.shiftHistory.some(shift=>shift.user==='office'));
  assert.match((await state(driver)).body.pushKey,/^B[A-Za-z0-9_-]{86}$/);
  const provider=(url)=>({endpoint:url,keys:{p256dh:'B'+'a'.repeat(86),auth:'a'.repeat(22)}});
  const officeDevice='https://fcm.googleapis.com/fcm/send/office-test';
  const driverDevice='https://fcm.googleapis.com/fcm/send/driver-test';
  assert.equal((await action(office,'push-subscribe',{subscription:provider('https://localhost/private')})).status,400);
  assert.equal((await action(office,'push-subscribe',{subscription:provider(officeDevice)})).status,200);
  assert.equal((await action(driver,'push-subscribe',{subscription:provider(driverDevice)})).status,200);

  await action(office,'presence',{tab:'office-tab-123'});
  await action(office,'availability',{available:true});
  assert.equal((await state(driver)).body.online,true);
  assert.equal((await state(owner)).body.people.find(person=>person.id==='office').activeNow,true);
  await action(office,'presence',{tab:'office-tab-123',closed:true});
  assert.equal((await state(owner)).body.people.find(person=>person.id==='office').activeNow,false);
  assert.ok((await state(driver)).body.jobs.every(job=>job.driver==='jamie'));
  assert.doesNotMatch(JSON.stringify((await state(owner)).body),/passwordHash|example-demo-password|separate-owner-password/);

  const id='RL-1045';
  const draft={car:'Test car',plate:'DEMO 050',from:'York',to:'Leeds',client:'Example dealer',pick:'10:00',due:'12:00',driver:'jamie',
    collectionAddress:'Unit 1, Sample Lane\nYork\nYO26 4AA',deliveryAddress:'Unit 2, Example Road\nLeeds\nLS9 0AA'};
  assert.equal((await action(office,'job',{...draft,deliveryAddress:''})).status,400);
  assert.equal((await action(office,'job',draft)).status,200);
  assert.deepEqual(delivered.at(-1).payload,{kind:'delivery'});
  assert.equal(delivered.at(-1).subscription.endpoint,driverDevice);
  const changed={...draft,id:'RL-1046',revision:1,due:'13:30',deliveryAddress:'Unit 3, Example Road\nLeeds\nLS9 0AA'};
  assert.equal((await action(office,'job',changed)).status,200);
  const updated=(await state(driver)).body.jobUpdates[0];
  assert.deepEqual(updated.changes.map(change=>change.label),['Delivery address','Delivery deadline']);
  assert.equal(updated.changes[0].after,changed.deliveryAddress);
  assert.equal(updated.read,false);
  assert.equal((await action(otherDriver,'read-job-update',{updateId:updated.id})).status,404);
  assert.equal((await action(driver,'read-job-update',{updateId:updated.id})).status,200);
  assert.equal((await state(driver)).body.jobUpdates[0].read,true);
  const afterEdit=delivered.length;
  assert.equal((await action(office,'job',{...changed,revision:2})).status,200);
  assert.equal(delivered.length,afterEdit);
  assert.match(JSON.stringify((await state(driver)).body.jobs),/DEMO 050/);
  assert.equal((await action(driver,'job',{car:'Unauthorised'})).status,403);
  assert.equal((await action(otherDriver,'step',{id,from:0,location:'Barnsley'})).status,404);
  assert.equal((await action(driver,'step',{id,from:0,location:'Barnsley'})).status,200);
  assert.equal((await action(driver,'step',{id,from:0,location:'Barnsley'})).status,409);
  assert.equal((await action(driver,'send',{id,message:'Can you check the collection details?'})).status,200);
  assert.equal(delivered.at(-1).subscription.endpoint,officeDevice);
  assert.deepEqual(delivered.at(-1).payload,{kind:'support'});
  const queued=(await state(office)).body.threads[id];
  assert.equal(queued.status,'open');
  assert.equal(queued.messages[0].side,'driver');
  assert.equal((await action(office,'claim',{id})).status,200);
  assert.equal((await action(office,'send',{id,message:'Please use the side entrance.'})).status,200);
  assert.equal(delivered.at(-1).subscription.endpoint,driverDevice);
  const reply=(await state(driver)).body.threads[id].messages.at(-1);
  assert.equal(reply.side,'office');
  assert.equal((await action(driver,'read',{id,through:reply.id})).status,200);
  assert.equal((await state(driver)).body.read[id],reply.id);

  const location={id,mode:'anchor',siteRevision:0,lat:53.552,lon:-1.48,accuracy:8};
  assert.equal((await action(otherDriver,'site',location)).status,404);
  assert.equal((await action(driver,'site',location)).status,200);
  const monitored=(await state(driver)).body.jobs.find(job=>job.id===id);
  assert.equal(monitored.siteStatus,'Inside collection site');
  assert.equal(monitored.site,undefined);
  assert.equal(monitored.siteConfigured,true);
  await action(driver,'site',{id,lat:53.563,lon:-1.48,accuracy:210});
  assert.equal((await state(driver)).body.jobs.find(job=>job.id===id).warning,undefined);
  await action(driver,'site',{id,lat:53.563,lon:-1.48,accuracy:8});
  assert.equal((await state(driver)).body.jobs.find(job=>job.id===id).warning,undefined);
  await action(driver,'site',{id,lat:53.563,lon:-1.48,accuracy:8});
  assert.match((await state(office)).body.jobs.find(job=>job.id===id).warning.text,/confirmation and collection photo/);
  assert.deepEqual(delivered.slice(-2).map(event=>event.payload.kind),['pickup','pickup']);
  assert.equal((await action(office,'override',{id,scope:'job',mute:true,reason:'Test',hours:1})).status,403);
  assert.equal((await action(owner,'override',{id,scope:'job',confirmation:true,photo:true,reason:'Client exception',hours:2})).status,200);
  assert.deepEqual((await state(driver)).body.jobs.find(job=>job.id===id).outstanding,[]);
  assert.equal((await action(owner,'override',{id,scope:'job',clear:true})).status,200);

  assert.equal((await action(driver,'step',{id,from:1,location:'Barnsley'})).status,200);
  const sample='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X/n8AAAAASUVORK5CYII=';
  assert.equal((await action(driver,'photo',{id,stage:'Collection',data:sample})).status,200);
  const fetched=(await state(office)).body.jobs.find(job=>job.id===id);
  assert.equal(fetched.warning,undefined);
  assert.equal(fetched.issue,'');
  const photo='/api/photo/'+fetched.photos[0].id;
  assert.equal((await request(photo,undefined,office)).status,200);
  assert.equal((await request(photo,undefined,otherDriver)).status,404);
  assert.equal((await request(photo)).status,401);

  const gps={lat:53.5123,lon:-1.1321,accuracy:13};
  assert.equal((await action(office,'live-position',{tab:'office-tab',fix:gps})).status,403);
  assert.equal((await action(driver,'live-position',{tab:'driver-tab',fix:{...gps,accuracy:5000}})).status,400);
  assert.equal((await action(driver,'live-position',{tab:'driver-tab',fix:gps})).status,200);
  const live=(await state(office)).body.livePositions.jamie;
  assert.equal(live.lat,gps.lat);
  assert.equal(live.fresh,true);
  assert.equal(live.tab,undefined);
  assert.equal((await state(owner)).body.livePositions.jamie.lon,gps.lon);
  assert.deepEqual((await state(otherDriver)).body.livePositions,{});
  assert.equal((await action(driver,'live-stop',{tab:'different-tab'})).status,200);
  assert.ok((await state(office)).body.livePositions.jamie);

  assert.equal((await action(driver,'report-incident',{kind:'Breakdown',where:'Near the service area',details:'Need recovery',jobId:'RL-1043'})).status,404);
  assert.equal((await action(driver,'report-incident',{kind:'Breakdown',where:'Near the service area',details:'Need recovery',jobId:id})).status,200);
  assert.deepEqual(delivered.at(-1).payload,{kind:'incident'});
  const incident=(await state(office)).body.incidents[0];
  assert.equal(incident.fix.lat,gps.lat);
  assert.equal((await state(otherDriver)).body.incidents.length,0);
  assert.equal((await action(driver,'report-incident',{kind:'Stranded'})).status,409);
  assert.equal((await action(driver,'live-stop',{tab:'driver-tab'})).status,200);
  assert.equal((await state(owner)).body.livePositions.jamie.fresh,false);
  assert.equal((await action(driver,'resolve-incident',{id:incident.id})).status,403);
  assert.equal((await action(office,'acknowledge-incident',{id:incident.id})).status,200);
  assert.deepEqual(delivered.at(-1).payload,{kind:'incident-response'});
  assert.equal((await action(owner,'resolve-incident',{id:incident.id,note:'Recovery arranged'})).status,200);
  assert.equal((await state(driver)).body.incidents[0].history[1].note,'Recovery arranged');
  assert.equal((await action(otherDriver,'report-incident',{kind:'Stranded',where:'Near the depot'})).status,200);
  assert.equal((await state(office)).body.incidents[0].fix,null);
  assert.equal((await action(driver,'clock-out',{})).status,200);
  assert.equal((await action(driver,'live-position',{tab:'driver-tab',fix:gps})).status,409);
  const flag=(await state(owner)).body.workFlags.find(item=>item.jobId===id);
  assert.equal(flag.kind,'Delivery unconfirmed at clock-off');
  assert.equal((await action(office,'review-work-flag',{id:flag.id,note:'Reviewed'})).status,403);
  assert.equal((await action(owner,'review-work-flag',{id:flag.id,note:'Confirmed with driver'})).status,200);
  assert.equal((await state(driver)).body.workFlags[0].review.note,'Confirmed with driver');
  assert.equal((await request('/api/route/'+id,undefined,otherDriver)).status,404);
  assert.equal((await request('/api/route/'+id,undefined,office)).body.points.length,1);

  const staff={id:'jamie',name:'Jamie Cole',role:'driver',login:'driver',active:false};
  assert.equal((await action(office,'staff',staff)).status,403);
  assert.equal((await action(owner,'staff',staff)).status,200);
  assert.equal((await state(driver)).status,401);
  const sent=delivered.length;
  assert.equal((await action(office,'send',{id,message:'This cannot reach the disabled account.'})).status,200);
  assert.equal(delivered.length,sent);
  assert.ok((await state(owner)).body.audit.some(item=>item.event==='Disabled staff access'));

  const issueJob='RL-1043';
  const viewIssue=async session=>(await state(session)).body.jobs.find(job=>job.id===issueJob);
  const initialIssue=(await viewIssue(owner)).issue;
  const edit={id:issueJob,revision:0,issue:'Reception asked for the collection reference.',note:'Called reception.'};
  assert.equal((await action(office,'update-issue',edit)).status,200);
  assert.equal((await action(office,'resolve',{id:issueJob,revision:0,note:'Stale form'})).status,409);
  assert.equal((await action(office,'resolve',{id:issueJob,revision:1,note:'Sent the reference and confirmed pickup can proceed.'})).status,200);
  let recorded=await viewIssue(owner);
  assert.equal(recorded.issue,'');
  assert.deepEqual(recorded.attentionHistory.map(event=>[event.kind,event.by]),[['Updated issue','Morgan Ellis'],['Resolved issue','Morgan Ellis']]);
  assert.equal(recorded.attentionHistory[0].before.issue,initialIssue);
  assert.equal(recorded.attentionHistory[1].note,'Sent the reference and confirmed pickup can proceed.');
  assert.ok(Number.isSafeInteger(recorded.attentionHistory[1].at));
  assert.equal((await viewIssue(otherDriver)).attentionHistory,undefined);
  assert.equal((await action(office,'undo-issue',{id:issueJob,revision:2})).status,403);
  assert.equal((await action(owner,'undo-issue',{id:issueJob,revision:1})).status,409);
  assert.equal((await action(otherDriver,'check',{id:issueJob,location:'Darnall',status:'Available'})).status,200);
  assert.equal((await action(owner,'undo-issue',{id:issueJob,revision:2})).status,200);
  recorded=await viewIssue(owner);
  assert.equal(recorded.issue,edit.issue);
  assert.equal(recorded.location,'Darnall');
  assert.equal(recorded.attentionHistory.at(-1).by,'Company owner');
  assert.equal(recorded.attentionHistory.at(-1).kind,'Undid issue change');
  assert.equal(recorded.attentionHistory.at(-1).before.issue,'');
  assert.equal((await action(owner,'undo-issue',{id:issueJob,revision:3})).status,409);
  assert.equal((await action(office,'update-issue',{id:issueJob,revision:3,issue:'Check both keys.',note:'Customer clarification.'})).status,200);
  assert.equal((await action(owner,'undo-issue',{id:issueJob,revision:4})).status,200);
  assert.equal((await viewIssue(owner)).issue,edit.issue);
});

test('route mileage is measured only while clocked on between collection and delivery',()=>{
  const driver={id:'driver1',role:'driver',name:'Driver',active:true};
  const owner={id:'owner1',role:'owner',name:'Owner',active:true};
  const start=Date.UTC(2026,11,5,9),job={id:'RL-42',driver:driver.id,step:1,photos:[],site:null};
  const store={users:[driver,owner],jobs:[job],audit:[],threads:{},read:{}};
  const use=(time,action,params={})=>applyAction(store,driver,{action,...params},start+time*1000);
  const fix=(time,lon)=>use(time,'live-position',{tab:'test-tab',fix:{lat:53.5,lon,accuracy:10}});
  use(0,'clock-in');
  fix(1,-1.201);
  assert.equal(job.trip,undefined);
  use(5,'step',{id:job.id,from:1,location:'Barnsley'});
  fix(8,-1.2);fix(33,-1.198);fix(58,-1.196);
  assert.equal(job.trip.points.length,3);
  assert.ok(job.trip.metres>240&&job.trip.metres<310);
  use(60,'clock-out');
  assert.throws(()=>fix(65,-1.194),error=>error.status===409);
  assert.equal(viewFor(store,owner,{},start+65000).livePositions[driver.id].fresh,false);
  use(80,'clock-in');
  fix(83,-1.19);
  assert.equal(job.trip.gaps,1);
  assert.notEqual(job.trip.points[2].segment,job.trip.points[3].segment);
  use(90,'step',{id:job.id,from:2,acknowledged:true,location:'Barnsley'});
  use(98,'step',{id:job.id,from:3,location:'Sheffield'});
  fix(115,-1.184);
  assert.equal(job.trip.points.length,4);
  assert.ok(store.workFlags.some(flag=>flag.kind==='Delivery mileage record incomplete'));
});

test('overdue job records can be reviewed even if the assigned driver never clocks on',()=>{
  const driver={id:'driver1',role:'driver',name:'Driver',active:true};
  const owner={id:'owner1',role:'owner',name:'Owner',active:true};
  const job={id:'RL-42',driver:driver.id,step:0,workDate:'2026-12-05',pick:'10:00',due:'12:00',photos:[]};
  const store={users:[driver,owner],jobs:[job],audit:[],threads:{},read:{}};
  const before=Date.UTC(2026,11,5,9,45),after=Date.UTC(2026,11,5,10,5);
  assert.equal(viewFor(store,owner,{},before).workFlags.length,0);
  const flagged=viewFor(store,owner,{},after).workFlags[0];
  assert.equal(flagged.kind,'Scheduled collection unconfirmed');
  assert.match(flagged.scheduled,/10:00$/);
  applyAction(store,owner,{action:'review-work-flag',id:flagged.id,note:'Driver confirmed a reschedule.'},after);
  assert.equal(viewFor(store,owner,{},after).workFlags.length,1);
  assert.equal(viewFor(store,driver,{},after).workFlags[0].review.note,'Driver confirmed a reschedule.');
});

