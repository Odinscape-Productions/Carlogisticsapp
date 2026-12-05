import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPayAction, payResponse, payView } from './pay.js';

const owner={id:'owner',role:'owner',name:'Jordan'};
const office={id:'office',role:'office',name:'Morgan'};
const driver={id:'driver',role:'driver',name:'Jamie'};
const relief={id:'relief',role:'driver',name:'Taylor'};
const now=Date.parse('2026-12-05T18:00:00Z');

test('delivery pay charges the base once, applies the effective rate and keeps proposed deductions separate',()=>{
  const at=Date.parse('2026-12-03T12:00:00Z');
  const job={id:'RL-42',car:'Sample vehicle',driver:driver.id,step:4,completion:{driver:driver.id,at},
    trip:{startedAt:at-3600000,endedAt:at,metres:32.5*1609.344,gaps:0,points:[{driverId:driver.id},{driverId:driver.id}]}};
  const workspace={users:[owner,office,driver,relief],jobs:[job],audit:[],workFlags:[{id:'FLAG-2',worker:driver.id,jobId:job.id,kind:'On way to collect recorded while clocked off',at}]};
  const act=(action,fields)=>applyPayAction(workspace,owner,{action,staff:driver.id,...fields},now);
  const view=member=>payView(workspace,member,{},now);
  assert.throws(()=>payResponse(workspace,office,new URLSearchParams({staff:driver.id}),now),{status:403});
  assert.throws(()=>applyPayAction(workspace,driver,{action:'pay-rate',staff:driver.id},now),{status:403});
  assert.equal(view(driver).pending,1);
  act('pay-rate',{from:'2026-12-01',firstMiles:'20',base:'25',extra:'1.10'});
  act('pay-rate',{from:'2026-12-04',firstMiles:'20',base:'100',extra:'2'});
  assert.equal(view(driver).deliveries[0].pence,3875);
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
  assert.equal(view(driver).deliveries[0].pence,null);
  act('pay-mileage',{job:job.id,miles:'15.50',reason:'Verified from handover record.'});
  assert.equal(view(driver).deliveries[0].pence,2500);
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
