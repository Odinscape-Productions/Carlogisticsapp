import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeRelay } from './index.js';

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
  assert.equal((await fetch(origin+'/book/')).status,404);
  assert.equal((await post('/api/booking-request',{action:'create'})).status,404);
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
