import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeRelay } from './index.js';

test('customers can obtain a quote and office staff can schedule it as one delivery',async t=>{
  const options={dbPath:':memory:',origin:'https://relay.test',secure:false,demo:true,
    ownerLogin:'owner',ownerPassword:'test-owner-password',demoPassword:'test-driver-password'};
  const relay=makeRelay(options);
  await new Promise(resolve=>relay.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    await new Promise(resolve=>relay.server.close(resolve));
    relay.close();
  });
  const origin='http://127.0.0.1:'+relay.server.address().port;
  const call=(path,body,cookie)=>fetch(origin+path,{
    method:body===undefined?'GET':'POST',
    headers:{'Content-Type':'application/json',origin:options.origin,...(cookie?{cookie}:{})},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  const login=async name=>{
    const reply=await call('/api/login',{login:name,password:options.demoPassword});
    assert.equal(reply.status,200);
    return reply.headers.get('set-cookie').split(';')[0];
  };
  const customer=input=>call('/api/booking-request',input);
  const office=await login('office'),driver=await login('driver');
  const act=(cookie,action,fields)=>call('/api/action',{action,...fields},cookie);
  const page=await call('/book/');
  assert.equal(page.status,200);
  assert.match(await page.text(),/Request a quote or booking/);
  const request={action:'create',kind:'booking',name:'Alex Rowan',email:'alex@example.test',car:'Ford Puma',
    plate:'TRN-912',from:'Doncaster',collectionAddress:'Station Court, DN1 1PE',to:'Sheffield',deliveryAddress:'Sheaf Street, S1 2BP'};
  const received=await customer(request);
  assert.equal(received.status,201);
  const {id,token}=await received.json();
  const staff=(await (await call('/api/state',undefined,office)).json()).bookings[0];
  assert.equal(staff.email,request.email);
  assert.equal(Object.hasOwn(staff,'token'),false);
  assert.deepEqual((await (await call('/api/state',undefined,driver)).json()).bookings,[]);
  assert.equal((await customer({action:'status',token:id})).status,404);
  assert.equal((await act(driver,'booking-quote',{booking:id,amount:'115'})).status,403);
  assert.equal((await act(office,'booking-quote',{booking:id,amount:'115',note:'Two keys included.'})).status,200);
  const quote=await (await customer({action:'status',token})).json();
  assert.equal(quote.quote.pence,11500);
  assert.equal(quote.status,'quoted');
  assert.equal(Object.hasOwn(quote,'email'),false);
  assert.equal((await customer({action:'accept',token,pence:1,at:quote.quote.at})).status,409);
  assert.equal((await customer({action:'accept',token,pence:11500,at:quote.quote.at})).status,200);
  const delivery={id:'',booking:id,car:request.car,plate:request.plate,from:request.from,to:request.to,collectionAddress:request.collectionAddress,
    deliveryAddress:request.deliveryAddress,client:request.name,driver:'jamie',workDate:'2027-02-01',pick:'09:00',due:'12:00'};
  assert.equal((await act(office,'job',delivery)).status,200);
  assert.equal((await act(office,'job',delivery)).status,409);
  const booked=await (await customer({action:'status',token})).json();
  assert.equal(booked.status,'scheduled');
  assert.equal(booked.scheduledDate,delivery.workDate);
  const driverState=await (await call('/api/state',undefined,driver)).json();
  assert.equal(driverState.jobs.filter(job=>job.id===booked.jobId).length,1);
  assert.ok(driverState.jobUpdates.some(update=>update.jobId===booked.jobId&&update.kind==='assigned'));
  assert.doesNotMatch(JSON.stringify(driverState),/alex@example\.test/);
});

test('handover proof is captured by the assigned driver and visible to dispatch',async t=>{
  const options={dbPath:':memory:',origin:'https://relay.test',secure:false,demo:true,
    ownerLogin:'owner',ownerPassword:'test-owner-password',demoPassword:'test-driver-password'};
  const relay=makeRelay(options);
  await new Promise(resolve=>relay.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    await new Promise(resolve=>relay.server.close(resolve));
    relay.close();
  });
  const origin='http://127.0.0.1:'+relay.server.address().port;
  const post=(path,body,cookie)=>fetch(origin+path,{method:'POST',headers:{origin:options.origin,'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
  const login=async name=>(await post('/api/login',{login:name,password:options.demoPassword})).headers.get('set-cookie').split(';')[0];
  const driver=await login('driver'),office=await login('office'),other=await login('taylor');
  const evidence={action:'handover',id:'RL-1042',stage:'Delivery',signedBy:'Pat Green',condition:'Existing damage noted',note:'Scuff on the rear bumper.',odometer:'38140',acknowledged:true};
  assert.equal((await post('/api/action',evidence,office)).status,403);
  assert.equal((await post('/api/action',evidence,other)).status,404);
  assert.equal((await post('/api/action',{...evidence,note:''},driver)).status,400);
  assert.equal((await post('/api/action',evidence,driver)).status,200);
  const snapshot=await (await fetch(origin+'/api/state',{headers:{cookie:office}})).json();
  const record=snapshot.jobs.find(job=>job.id===evidence.id).handovers.Delivery[0];
  assert.equal(record.signedBy,'Pat Green');
  assert.equal(record.odometer,38140);
  assert.equal(record.by,'Jamie Cole');
});
