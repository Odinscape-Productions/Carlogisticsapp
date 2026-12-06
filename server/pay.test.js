import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPayAction, jobMileageView, payResponse, payView } from './pay.js';

const owner={id:'owner',role:'owner',name:'Jordan'};
const office={id:'office',role:'office',name:'Morgan'};
const driver={id:'driver',role:'driver',name:'Jamie'};
const relief={id:'relief',role:'driver',name:'Taylor'};
const now=Date.parse('2026-12-05T18:00:00Z');

test('delivery pay charges the base once, applies the effective rate and keeps proposed deductions separate',()=>{
  const at=Date.parse('2026-12-03T12:00:00Z');
  const job={id:'RL-42',car:'Sample vehicle',driver:driver.id,step:4,completion:{driver:driver.id,at},
    trip:{startedAt:at-3600000,endedAt:at,metres:32.5*1609.344,gaps:0,points:[{driverId:driver.id},{driverId:driver.id}]}};
  const workspace={users:[owner,office,driver,relief],jobs:[job],audit:[],
    shifts:[{id:'SHIFT-1',user:driver.id,inAt:at-4*3_600_000,outAt:at}],
    payRates:{[driver.id]:[{kind:'hourly',hourlyPence:1600,from:'2026-12-02'}]},
    workFlags:[{id:'FLAG-2',worker:driver.id,jobId:job.id,kind:'On way to collect recorded while clocked off',at}]};
  const act=(action,fields)=>applyPayAction(workspace,owner,{action,staff:driver.id,...fields},now);
  const view=member=>payView(workspace,member,{},now);
  assert.throws(()=>payResponse(workspace,office,new URLSearchParams({staff:driver.id}),now),{status:403});
  assert.throws(()=>applyPayAction(workspace,driver,{action:'pay-rate',staff:driver.id},now),{status:403});
  assert.equal(view(driver).pending,1);
  act('pay-rate',{from:'2026-12-01',firstMiles:'20',base:'25',extra:'1.10'});
  act('pay-rate',{from:'2026-12-04',firstMiles:'20',base:'100',extra:'2'});
  assert.equal(view(driver).deliveries[0].pence,3875);
  assert.equal(view(driver).deliveryMiles,32.5);
  assert.equal(view(driver).recordedMs,4*3_600_000);
  assert.deepEqual(view(driver).hourly,[]);
  act('pay-time',{day:'2026-12-02',start:'09:00',end:'12:00',reason:'Verified attendance.'});
  assert.equal(view(driver).recordedMs,7*3_600_000);
  assert.equal(view(driver).grossPence,3875);
  assert.equal(view(driver).pending,0);
  const deduction={day:'2026-12-03',kind:'deduction',amount:'5',reason:'Pending review of the clock record.',flag:'FLAG-2'};
  assert.throws(()=>act('pay-adjustment',deduction),/contractual reference/);
  act('pay-adjustment',{...deduction,basis:'Owner-supplied reference for review'});
  act('pay-adjustment',{...deduction,basis:'Owner-supplied reference for review'});
  assert.equal(view(driver).adjustments.length,1);
  assert.equal(view(driver).adjustments[0].pence,-500);
  assert.equal(view(driver).grossPence,3875);
  act('pay-withdraw',{id:'ADJ-1',recordType:'adjustment',reason:'Wrong adjustment.'});
  assert.equal(view(driver).adjustments[0].withdrawal.reason,'Wrong adjustment.');
  assert.equal(view(driver).grossPence,3875);

  job.trip.gaps=1;
  assert.equal(view(driver).deliveries[0].miles,null);
  assert.equal(view(driver).deliveryMiles,0);
  assert.equal(view(driver).deliveries[0].pence,null);
  act('pay-mileage',{job:job.id,miles:'15.50',reason:'Verified from handover record.'});
  assert.equal(view(driver).deliveries[0].pence,2500);
  assert.equal(view(driver).deliveryMiles,15.5);
  assert.equal(view(driver).deliveries[0].source,'Confirmed mileage');
  assert.throws(()=>act('pay-mileage',{staff:relief.id,job:job.id,miles:'10',reason:'Unrelated driver.'}),{status:404});
  job.trip.points.push({driverId:relief.id});
  act('pay-rate',{staff:relief.id,from:'2026-12-01',firstMiles:'20',base:'25',extra:'1.10'});
  act('pay-mileage',{staff:relief.id,job:job.id,miles:'40',reason:'Confirmed designated payee.'});
  assert.equal(view(driver).deliveries.length,0);
  assert.equal(view(relief).deliveries[0].pence,4700);
});

test('dated hours follow UK midnight, clock changes and verified corrections',()=>{
  const workspace={users:[owner,office],jobs:[],audit:[],shifts:[
    {id:'SHIFT-1',user:office.id,inAt:Date.parse('2026-10-24T21:00:00Z'),outAt:Date.parse('2026-10-25T02:00:00Z')},
    {id:'SHIFT-2',user:office.id,inAt:Date.parse('2026-12-05T09:00:00Z')}
  ]};
  const act=(action,fields)=>applyPayAction(workspace,owner,{action,staff:office.id,...fields},now);
  act('pay-rate',{from:'2026-10-24',hourly:'14.50'});
  act('pay-rate',{from:'2026-10-25',hourly:'16'});
  const result=payView(workspace,office,{},now);
  assert.deepEqual(result.days.map(day=>[day.day,day.duration/3600000]),[['2026-10-25',3],['2026-10-24',2]]);
  assert.equal(result.recordedMs,18_000_000);
  assert.equal(result.grossPence,7700);
  assert.equal(result.shifts[0].outAt,null);
  assert.equal(payView(workspace,office,{from:'2026-10-25',to:'2026-10-25'},now).grossPence,4800);
  assert.throws(()=>act('pay-time',{day:'2026-10-25',start:'01:20',end:'03:20',reason:'Ambiguous local time.'}),/ambiguous/);
  act('pay-time',{day:'2026-10-25',start:'09:30',end:'11:00',reason:'Dispatch handover record.'});
  assert.equal(payView(workspace,office,{},now).grossPence,10100);
  assert.throws(()=>act('pay-time',{day:'2026-10-25',start:'10:45',end:'11:15',reason:'Overlaps.'}),{status:409});
  act('pay-withdraw',{id:'VERIFIED-1',recordType:'time',reason:'Entered against wrong person.'});
  assert.equal(payView(workspace,office,{},now).grossPence,7700);
});

test('dispatch can record and correct delivered mileage while only the owner can change the payee',()=>{
  const admin={id:'admin',role:'admin',name:'Sam'};
  const at=Date.parse('2026-12-03T12:00:00Z');
  const job={id:'RL-51',driver:driver.id,step:4,completion:{driver:driver.id,at},assignments:[{driver:relief.id},{driver:driver.id}],
    trip:{startedAt:at-3600000,endedAt:at,metres:32.5*1609.344,gaps:0,points:[{},{}]}};
  const workspace={users:[owner,office,admin,driver,relief],jobs:[job],audit:[]};
  const mileage=(actor,fields={})=>applyPayAction(workspace,actor,{action:'pay-mileage',job:job.id,miles:'56.25',reason:'Signed handover sheet.',...fields},now);
  const view=actor=>jobMileageView(workspace,actor,job.id);
  const delivery=member=>payView(workspace,member,{},now).deliveries[0];
  for(const actor of [driver,relief]){
    assert.throws(()=>view(actor),{status:403});
    assert.throws(()=>mileage(actor),{status:403});
  }
  applyPayAction(workspace,owner,{action:'pay-rate',staff:driver.id,from:'2026-12-01',firstMiles:'20',base:'25',extra:'1.10'},now);
  const blank=view(office);
  assert.equal(blank.gpsMiles,32.5);
  assert.equal(blank.recorded,null);
  assert.deepEqual(blank.eligibleDrivers,[]);
  assert.equal(Object.hasOwn(blank,'rates'),false);
  assert.throws(()=>mileage(office,{staff:relief.id}),{status:403});
  assert.throws(()=>mileage(office,{miles:'56.251'}),{status:400});
  assert.throws(()=>mileage(office,{reason:''}),{status:400});
  mileage(office,{mileageRevision:blank.revision});
  assert.equal(delivery(driver).pence,6488);
  assert.throws(()=>mileage(admin,{mileageRevision:blank.revision}),{status:409});
  mileage(admin,{miles:'54.75',reason:'Corrected against odometer readings.',mileageRevision:view(admin).revision});
  assert.equal(view(admin).recorded.by,admin.name);
  assert.equal(view(admin).history.length,2);
  assert.equal(view(owner).gpsMiles,32.5);
  assert.equal(delivery(driver).miles,54.75);
  assert.equal(delivery(driver).pence,6323);
  assert.equal(workspace.audit[0].actorId,admin.id);
  assert.equal(workspace.audit[0].detail.previousMiles,56.25);
  mileage(owner,{staff:relief.id,miles:'25'});
  assert.equal(delivery(driver),undefined);
  assert.throws(()=>mileage(office,{staff:driver.id}),{status:403});
  mileage(office,{miles:'26'});
  assert.equal(delivery(relief).miles,26);
  assert.throws(()=>applyPayAction(workspace,admin,{action:'pay-adjustment',staff:driver.id},now),{status:403});
});

test('mileage entered before delivery counts after handover only for the same assignment',()=>{
  const job={id:'RL-52',driver:driver.id,step:0,assignments:[{driver:driver.id}]};
  const workspace={users:[owner,office,driver,relief],jobs:[job],audit:[]};
  const record=()=>applyPayAction(workspace,office,{action:'pay-mileage',job:job.id,miles:'26',reason:'Recorded from the odometer.'},now);
  const delivery=member=>payView(workspace,member,{},now).deliveries[0];
  record();
  assert.equal(delivery(driver),undefined);
  job.step=4;job.completion={driver:driver.id,at:now};
  assert.equal(delivery(driver).miles,26);
  assert.equal(delivery(driver).day,'2026-12-05');
  job.step=1;delete job.completion;
  job.driver=relief.id;job.assignments.push({driver:relief.id});
  assert.equal(jobMileageView(workspace,office,job.id).recorded,null);
  job.driver=driver.id;job.assignments.push({driver:driver.id});
  job.step=4;job.completion={driver:driver.id,at:now};
  assert.equal(delivery(driver).miles,null);
  record();
  assert.equal(delivery(driver).miles,26);
});

test('older deliveries without a timestamp retain the verified completion date during corrections',()=>{
  const job={id:'RL-53',driver:driver.id,step:4};
  const workspace={users:[owner,office,driver],jobs:[job],audit:[]};
  const mileage=fields=>applyPayAction(workspace,office,{action:'pay-mileage',job:job.id,miles:'72',reason:'Verified delivery sheet.',...fields},now);
  assert.throws(()=>mileage({}),/verified completion date/);
  mileage({completedDay:'2026-12-02'});
  mileage({miles:'71.50'});
  const line=payView(workspace,driver,{},now).deliveries[0];
  assert.equal(line.day,'2026-12-02');
  assert.equal(line.miles,71.5);
});
