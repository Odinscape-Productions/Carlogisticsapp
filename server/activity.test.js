import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { activityDay } from './activity.js';
import { makeRelay } from './index.js';

test('owners can filter, hide and export a staff history across a restart',async t=>{
  const path=mkdtempSync(join(tmpdir(),'relay-activity-'));
  const options={dbPath:join(path,'relay.sqlite'),origin:'https://relay.test',secure:true,
    demo:true,ownerLogin:'owner',ownerPassword:'test-owner-password',demoPassword:'test-driver-password'};
  let relay=makeRelay(options);
  relay.close();
  const db=new DatabaseSync(options.dbPath);
  const old=JSON.parse(db.prepare('SELECT json FROM workspace WHERE id=1').get().json);
  const summerMidnight=Date.parse('2025-07-01T23:30:00Z');
  old.audit=Array.from({length:500},(_,index)=>({user:'Jamie Cole',event:'Signed in',at:summerMidnight-index*1000,subject:''}));
  old.audit.push({user:'Unmatched former worker',event:'Signed out',at:summerMidnight-900000,subject:''});
  db.prepare('UPDATE workspace SET json=? WHERE id=1').run(JSON.stringify(old));
  db.close();

  async function open(){
    relay=makeRelay(options);
    await new Promise((resolve,reject)=>relay.server.listen(0,'127.0.0.1',resolve).once('error',reject));
    return 'http://127.0.0.1:'+relay.server.address().port;
  }
  async function close(){
    await new Promise((resolve,reject)=>relay.server.close(error=>error?reject(error):resolve()));
    relay.close();
  }
  let base=await open();
  t.after(async()=>{await close();rmSync(path,{recursive:true,force:true})});
  async function request(route,cookie='',input){
    return fetch(base+route,{method:input===undefined?'GET':'POST',headers:{cookie,origin:options.origin,'content-type':'application/json'},body:input===undefined?undefined:JSON.stringify(input)});
  }
  async function login(login,password){
    const result=await request('/api/login','',{login,password});
    assert.equal(result.status,200);
    return result.headers.get('set-cookie').split(';')[0];
  }
  async function action(cookie,action,details={}){
    const result=await request('/api/action',cookie,{action,...details});
    assert.equal(result.status,200,await result.text());
  }
  const owner=await login('owner',options.ownerPassword);
  const driver=await login('driver',options.demoPassword);
  const office=await login('office',options.demoPassword);
  const staffActivity='/api/activity?staff=jamie';
  const download='/api/staff-export?staff=jamie';
  const pay='/api/pay?staff=jamie';
  const mileage='/api/job-mileage?job=RL-1042';
  assert.equal((await request(staffActivity)).status,401);
  for(const cookie of [driver,office]){
    assert.equal((await request(staffActivity,cookie)).status,403);
    assert.equal((await request(download,cookie)).status,403);
    assert.equal((await request('/api/action',cookie,{action:'pay-rate',staff:'jamie'})).status,403);
    assert.equal((await request('/api/action',cookie,{action:'activity-visibility',id:'jamie',hidden:true})).status,403);
  }
  assert.equal((await request(pay,office)).status,403);
  assert.equal((await request(pay,driver)).status,200);
  assert.equal((await request(mileage)).status,401);
  assert.equal((await request(mileage,driver)).status,403);
  assert.equal((await request('/api/action',driver,{action:'pay-mileage',job:'RL-1042',miles:'33',reason:'Test.'})).status,403);
  const entry=await (await request(mileage,office)).json();
  await action(office,'pay-mileage',{job:'RL-1042',miles:'33.25',reason:'Recorded from handover documents.',mileageRevision:entry.revision});
  assert.equal((await (await request(mileage,owner)).json()).recorded.miles,33.25);
  await action(owner,'pay-rate',{staff:'jamie',from:'2025-07-01',firstMiles:'20',base:'25',extra:'1.10'});
  assert.equal((await (await request(pay,owner)).json()).rates[0].basePence,2500);
  assert.equal((await request('/api/activity?from=2025-02-30',owner)).status,400);
  assert.equal((await request('/api/activity?from=2025-07-02&to=2025-07-01',owner)).status,400);

  const legacyRange=staffActivity+'&kind=signed-in&from=2025-07-02&to=2025-07-02';
  const first=await (await request(legacyRange,owner)).json();
  assert.equal(first.items.length,30);
  assert.ok(first.items.every(item=>item.event==='Signed in'&&item.actorId==='jamie'&&activityDay(item.at)==='2025-07-02'));
  const second=await (await request(legacyRange+'&before='+first.nextBefore,owner)).json();
  assert.ok(second.items[0].id<first.items.at(-1).id);
  const legacyUnknown=await (await request('/api/activity?kind=signed-out&to=2025-07-02',owner)).json();
  assert.equal(legacyUnknown.items[0].user,'Unmatched former worker');
  assert.equal(legacyUnknown.items[0].actorId,'');

  await action(driver,'clock-in');
  await action(driver,'check',{id:'RL-1042',location:'Leeds',status:'On break',note:'Parked at a service area'});
  await action(driver,'send',{id:'RL-1042',message:'Driver test update'});
  await action(office,'send',{id:'RL-1042',message:'Office reply with <b>literal text</b>.'});
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFioAAAAASUVORK5CYII=';
  await action(driver,'photo',{id:'RL-1042',stage:'Collection',data:'data:image/png;base64,'+png});
  await action(driver,'clock-out');
  assert.equal((await request('/api/logout',driver,{})).status,200);
  const clocks=await (await request(staffActivity+'&kind=clocked-off',owner)).json();
  assert.deepEqual(clocks.items.map(item=>item.event),['Clocked off']);
  const signOut=await (await request(staffActivity+'&kind=signed-out',owner)).json();
  assert.equal(signOut.items[0].event,'Signed out');

  await action(owner,'staff',{id:'jamie',name:'Jamie Updated',login:'driver',role:'driver',active:false});
  let snapshot=await (await request('/api/state',owner)).json();
  assert.equal(snapshot.people.find(person=>person.id==='jamie').activityHidden,false);
  await action(owner,'activity-visibility',{id:'jamie',hidden:true});
  assert.deepEqual((await (await request(staffActivity,owner)).json()).items,[]);

  await close();base=await open();
  snapshot=await (await request('/api/state',owner)).json();
  assert.equal(snapshot.people.find(person=>person.id==='jamie').activityHidden,true);
  assert.equal((await (await request(mileage,office)).json()).recorded.reason,'Recorded from handover documents.');
  const included=await (await request(staffActivity+'&kind=clocked-on&hidden=1',owner)).json();
  assert.equal(included.items[0].user,'Jamie Cole');
  const exported=await request(download,owner);
  assert.equal(exported.status,200);
  assert.match(exported.headers.get('content-disposition'),/attachment; filename="relay-staff-driver\.json"/);
  const json=await exported.text();
  assert.doesNotMatch(json,/test-driver-password|test-owner-password|passwordHash|relay_session|Unmatched former worker/);
  const {records,photoFiles}=JSON.parse(json);
  assert.equal(records.account.name,'Jamie Updated');
  assert.equal(records.account.accessEnabled,false);
  assert.equal(records.shifts.length,1);
  assert.equal(records.activity.filter(item=>item.event==='Signed in').length,501);
  assert.equal(records.activity.find(item=>item.event==='Parked check-in').detail.place,'Leeds');
  assert.equal(records.activity.find(item=>item.event==='Recorded job mileage').detail.miles,33.25);
  assert.ok(records.supportMessages.some(message=>message.text==='Driver test update'));
  assert.ok(records.supportThreads.some(thread=>thread.messages.some(message=>message.text==='Office reply with <b>literal text</b>.')));
  assert.equal(photoFiles[0].base64,png);
  const report=await request(download+'&format=html',owner);
  assert.match(report.headers.get('content-disposition'),/attachment; filename="relay-staff-driver\.html"/);
  const html=await report.text();
  assert.match(html,/<blockquote>Driver test update<\/blockquote>/);
  assert.match(html,/<blockquote>Office reply with &lt;b&gt;literal text&lt;\/b&gt;\.<\/blockquote>/);
  assert.ok(html.indexOf('Recorded delivery miles')<html.indexOf('Estimated delivery pay before tax'));
  assert.ok(html.indexOf('<h2>Delivery pay estimate</h2>')<html.indexOf('<h2>Shift records</h2>'));
  assert.doesNotMatch(html,/<h3>Hourly lines<\/h3>/);
  assert.match(html,/<h3>Daily summary<\/h3>/);
  assert.match(html,/data:image\/png;base64,/);
  assert.doesNotMatch(html,/test-driver-password|test-owner-password|passwordHash|relay_session/);
  await action(owner,'activity-visibility',{id:'jamie',hidden:false});
  assert.equal((await (await request(staffActivity+'&kind=clocked-on',owner)).json()).items.length,1);
});
