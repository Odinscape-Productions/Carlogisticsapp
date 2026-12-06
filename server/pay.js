import { allowedJob, logEvent, office, requireThat, text } from './domain.js';

const payDateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short'});
const payOffsetFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',timeZoneName:'longOffset'});
const payClockFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const payDay=at=>payDateFormat.format(at);
const metresPerMile=1609.344;
const dayMilliseconds=86_400_000;

function payDate(value,message){
  const day=text(value,10);
  const timestamp=/^\d{4}-\d{2}-\d{2}$/.test(day)?Date.parse(day):NaN;
  requireThat(Number.isFinite(timestamp)&&day>='1970-01-01'&&day<'9999-12-31'&&new Date(timestamp).toISOString().slice(0,10)===day,message);
  return day;
}
function nextPayDay(day){return new Date(Date.parse(day)+dayMilliseconds).toISOString().slice(0,10)}
function payMidnight(day){
  const offset=payOffsetFormat.formatToParts(Date.parse(day)).find(part=>part.type==='timeZoneName').value.slice(3);
  return Date.parse(day+'T00:00:00'+(offset||'Z'));
}
function hundredths(value,label){
  const amount=text(value,12);
  requireThat(/^\d{1,5}(?:\.\d{1,2})?$/.test(amount),'Enter '+label+' with up to two decimal places.');
  const [whole,fraction='']=amount.split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
export function payAccount(state,actor,staffId){
  const id=staffId||actor.id;
  requireThat(actor.role==='owner'||actor.id===id,'This pay record is private.',403);
  const staff=state.users.find(member=>member.id===id);
  requireThat(staff,'Staff account unavailable.',404);
  return staff;
}
export function payRange(params,now){
  const today=payDay(now),from=payDate(params.get('from')||today.slice(0,7)+'-01','Enter a valid start date.');
  const to=payDate(params.get('to')||today,'Enter a valid end date.');
  requireThat(from<=to,'The end date must be on or after the start date.');
  return {from,to};
}
function rateFor(rates,day){
  return rates.reduce((selected,rate)=>rate.from<=day&&(!selected||rate.from>=selected.from)?rate:selected,null);
}
function jobCompletion(record){
  return record.completion||{driver:record.driver,at:record.trip?.endedAt||null};
}
function possibleDrivers(job){
  return new Set([job.driver,jobCompletion(job).driver,...(job.assignments||[]).map(entry=>entry.driver),...(job.trip?.points||[]).map(point=>point.driverId)].filter(Boolean));
}
const mileageHistory=(state,job)=>state.payMileage?.[job.id]||[];
const assignmentCount=job=>job.assignments?.length||0;
const mileageRevision=(state,job)=>[job.step,assignmentCount(job),mileageHistory(state,job).length].join(':');
function currentMileage(state,job){
  const entry=mileageHistory(state,job).at(-1);
  if(!entry||entry.completedDay)return entry;
  if(entry.driver===jobCompletion(job).driver&&entry.assignmentCount===assignmentCount(job))return entry;
}
function gpsDistance(state,job){
  const trip=job.trip,completion=jobCompletion(job);
  const reassigned=trip&&((job.assignments||[]).some(item=>item.at>=trip.startedAt&&item.driver!==completion.driver)||
    trip.points.some(point=>point.driverId&&point.driverId!==completion.driver));
  const uncertain=(state.workFlags||[]).some(flag=>flag.jobId===job.id&&/mileage record incomplete|without a route record|collected recorded while clocked off|location sharing unavailable/i.test(flag.kind));
  const aligned=trip?.roadMatch?.complete&&trip.roadMatch.pointCount===trip.points.length;
  const metres=aligned?trip.roadMatch.metres:trip?.captureVersion===2?null:trip?.metres;
  const usable=completion.at&&trip?.points.length>=2&&!trip.gaps&&!trip.coverageIncomplete&&!reassigned&&!uncertain&&Number.isFinite(metres)&&metres>0;
  return {...completion,miles:usable?metres/metresPerMile:null,source:usable?(aligned?'Road-matched estimate':'Recorded GPS'):'Mileage needs review'};
}
function distanceRecord(state,job){
  const recorded=currentMileage(state,job),completedAt=jobCompletion(job).at;
  if(recorded&&(completedAt||recorded.completedDay))return {...recorded,at:completedAt||payMidnight(recorded.completedDay),source:'Confirmed mileage'};
  return gpsDistance(state,job);
}
export function jobMileageView(state,actor,id){
  requireThat(office(actor),'Office or owner access required.',403);
  const job=allowedJob(state,actor,id),recorded=currentMileage(state,job),completion=jobCompletion(job);
  const completed=job.step===4,trip=job.trip;
  const gpsMiles=trip?.points?.length>=2&&Number.isFinite(trip.metres)?trip.metres/metresPerMile:null;
  const roadMiles=Number.isFinite(trip?.roadMatch?.metres)?trip.roadMatch.metres/metresPerMile:null;
  const completedDay=completed?(completion.at?payDay(completion.at):recorded?.completedDay??null):null;
  return {completed,completedDay,driver:recorded?.driver||completion.driver,gpsMiles,roadMiles,roadComplete:trip?.roadMatch?.complete||false,
    gpsUsable:completed&&gpsDistance(state,job).miles!==null,recorded:recorded||null,revision:mileageRevision(state,job),
    eligibleDrivers:actor.role==='owner'&&completed?[...possibleDrivers(job)]:[],history:mileageHistory(state,job)};
}

function recordJobMileage(state,actor,input,now){
  const details=jobMileageView(state,actor,input.job);
  const job=allowedJob(state,actor,input.job);
  requireThat(input.mileageRevision===undefined||input.mileageRevision===details.revision,'This job or its mileage changed. Reopen mileage and check the latest record.',409);
  const driver=input.staff||details.driver;
  if(actor.role==='owner'&&details.completed){
    requireThat(details.eligibleDrivers.includes(driver),'Choose a driver recorded on this completed delivery.',404);
  }else requireThat(driver===details.driver,'Only the owner can change who is paid for a delivery.',403);
  requireThat(state.users.some(member=>member.id===driver),'An assigned driver is required to record mileage.',400);
  const completedDay=details.completed?details.completedDay||payDate(input.completedDay,'Enter the verified completion date.'):null;
  requireThat(!completedDay||completedDay<=payDay(now),'The completion date cannot be in the future.');
  const miles=hundredths(input.miles,'the verified miles')/100,reason=text(input.reason,500);
  requireThat(reason,'Enter the reason for this record.');
  const by=actor.name;
  const entries=(state.payMileage??={})[job.id]??=[];
  entries.push({driver,miles,completedDay,reason,by,confirmedAt:now,assignmentCount:assignmentCount(job)});
  logEvent(state,actor,details.recorded?'Corrected job mileage':'Recorded job mileage',job.id,now,
    {targetId:driver,detail:{miles,previousMiles:details.recorded?.miles,reason,completedDay}});
}
export function payView(state,member,range={},now=Date.now()){
  const {from,to}=range;
  const matches=day=>(!from||day>=from)&&(!to||day<=to);
  const driver=member.role==='driver';
  const rates=state.payRates?.[member.id]||[];
  const deliveryRates=driver?rates.filter(rate=>rate.kind==='mileage'):rates;
  const rawShifts=[...(state.shifts||[]),...(state.payTime||[])].filter(shift=>shift.user===member.id&&!shift.withdrawal);
  const lower=from?payMidnight(from):-Infinity,upper=to?payMidnight(nextPayDay(to)):Infinity;
  const shifts=[],daily=new Map(),hourly=[];
  for(const shift of rawShifts){
    const begin=Math.max(shift.inAt,lower);
    const end=Math.min(shift.outAt||now,upper);
    if(begin>=end)continue;
    shifts.push({id:shift.id,inAt:shift.inAt,outAt:shift.outAt||null,reason:shift.reason,by:shift.by,recordedMs:shift.outAt?end-begin:0});
    if(!shift.outAt)continue;
    let cursor=begin;
    while(cursor<end){
      const day=payDay(cursor),sliceEnd=Math.min(end,payMidnight(nextPayDay(day))),duration=sliceEnd-cursor;
      const total=daily.get(day)||{day,duration:0,verified:0};
      total.duration+=duration;
      if(shift.reason)total.verified+=duration;
      daily.set(day,total);
      if(!driver){
        const rate=rateFor(rates,day);
        if(!rate||rate.kind==='hourly')hourly.push({day,shiftId:shift.id,duration,rate,pence:rate?Math.round(duration*rate.hourlyPence/3_600_000):null});
      }
      cursor=sliceEnd;
    }
  }
  const deliveries=state.jobs.filter(job=>job.step===4).flatMap(job=>{
    const distance=distanceRecord(state,job);
    if(distance.driver!==member.id)return [];
    const day=distance.at?payDay(distance.at):'';
    if(day&&!matches(day))return [];
    const rate=day?rateFor(deliveryRates,day):null;
    const extraMiles=distance.miles===null||rate?.kind!=='mileage'?null:Math.max(0,distance.miles-rate.firstMiles);
    const pence=extraMiles===null?null:rate.basePence+Math.round(extraMiles*rate.extraPence);
    return [{id:job.id,car:job.car,day,miles:distance.miles,source:distance.source,reason:distance.reason,
      rate,extraMiles,pence,eligibleDrivers:[...possibleDrivers(job)],mileageHistory:state.payMileage?.[job.id]||[]}];
  });
  const days=[...daily.values()].sort((a,b)=>b.day.localeCompare(a.day));
  const adjustments=(state.payAdjustments||[]).filter(item=>item.staff===member.id&&matches(item.day));
  const grossPence=[...hourly,...deliveries].reduce((total,line)=>total+(line.pence??0),0);
  const deliveryMiles=deliveries.reduce((total,line)=>total+(line.miles??0),0);
  return {staff:{id:member.id,name:member.name,role:member.role},from,to,rates,days,shifts:shifts.sort((a,b)=>b.inAt-a.inAt),hourly,
    deliveries:deliveries.sort((a,b)=>b.day.localeCompare(a.day)),adjustments,grossPence,deliveryMiles,
    withdrawnTime:(state.payTime||[]).filter(shift=>shift.user===member.id&&shift.withdrawal&&matches(payDay(shift.inAt))),
    recordedMs:days.reduce((total,day)=>total+day.duration,0),pending:[...hourly,...deliveries].filter(line=>line.pence===null).length,
    exceptions:(state.workFlags||[]).filter(flag=>flag.worker===member.id&&matches(payDay(flag.at)))};
}
export function payResponse(state,actor,params,now){
  const member=payAccount(state,actor,params.get('staff'));
  const report=payView(state,member,payRange(params,now),now);
  if(actor.role!=='owner')report.deliveries=report.deliveries.map(({eligibleDrivers,mileageHistory,...line})=>line);
  return report;
}

export function applyPayAction(state,actor,input,now){
  if(input.action==='pay-mileage')return recordJobMileage(state,actor,input,now);
  requireThat(actor.role==='owner','Owner access required.',403);
  const member=payAccount(state,actor,input.staff);
  const by=actor.name;
  if(input.action==='pay-rate'){
    const from=payDate(input.from,'Choose an effective date.');
    const rate=member.role==='driver'?{kind:'mileage',firstMiles:hundredths(input.firstMiles,'the included miles')/100,
      basePence:hundredths(input.base,'the base amount'),extraPence:hundredths(input.extra,'the extra-mile rate')}:
      {kind:'hourly',hourlyPence:hundredths(input.hourly,'the hourly rate')};
    const versions=(state.payRates??={})[member.id]??=[];
    versions.push({...rate,from,by,at:now});
    logEvent(state,actor,'Set pay rate',member.name,now,{targetId:member.id,detail:{...rate,from}});
    return;
  }
  const reason=text(input.reason,500);
  requireThat(reason,'Enter the reason for this record.');
  if(input.action==='pay-withdraw'){
    const item=input.recordType==='time'?(state.payTime||[]).find(entry=>entry.id===input.id&&entry.user===member.id):
      input.recordType==='adjustment'?(state.payAdjustments||[]).find(entry=>entry.id===input.id&&entry.staff===member.id):null;
    requireThat(item&&!item.withdrawal,'This pay record is unavailable or already withdrawn.',409);
    item.withdrawal={by,at:now,reason};
    logEvent(state,actor,'Withdrew pay record',item.id,now,{targetId:member.id,detail:{reason}});
    return;
  }
  if(input.action==='pay-time'){
    const day=payDate(input.day,'Choose the recorded work date.');
    const clockAt=(date,value)=>{
      requireThat(typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value),'Enter valid clock times.');
      const utc=Date.parse(date+'T'+value+':00Z');
      const offsets=new Set([date,nextPayDay(date)].map(day=>payMidnight(day)-Date.parse(day)));
      const candidates=[...offsets].map(offset=>utc+offset).filter(at=>payClockFormat.format(at)===value&&payDay(at)===date);
      requireThat(candidates.length===1,'This UK clock time is ambiguous or unavailable on the selected date.');
      return candidates[0];
    };
    const inAt=clockAt(day,input.start),outAt=clockAt(input.overnight===true?nextPayDay(day):day,input.end);
    requireThat(outAt>inAt&&outAt<=now,'Enter a completed work period with the end after the start.');
    const entries=[...(state.shifts||[]),...(state.payTime||[])];
    requireThat(!entries.some(item=>item.user===member.id&&!item.withdrawal&&item.inAt<outAt&&(!item.outAt||item.outAt>inAt)),'This period overlaps an existing or open shift.',409);
    (state.payTime??=[]).push({id:'VERIFIED-'+((state.payTime?.length||0)+1),user:member.id,inAt,outAt,reason,by,at:now});
    logEvent(state,actor,'Recorded verified hours',member.name,now,{targetId:member.id,detail:{inAt,outAt,reason}});
    return;
  }
  requireThat(input.action==='pay-adjustment','Unknown pay action.',404);
  const day=payDate(input.day,'Choose an adjustment date.');
  const kind=input.kind;
  requireThat(['credit','deduction'].includes(kind),'Choose an addition or a proposed deduction.');
  const basis=text(input.basis,200);
  requireThat(kind!=='deduction'||basis,'Record the authority or contractual reference for the proposed deduction.');
  const amount=hundredths(input.amount,'an amount');
  requireThat(amount>0,'Enter an adjustment greater than zero.');
  const flag=text(input.flag,160);
  requireThat(!flag||state.workFlags?.some(item=>item.id===flag&&item.worker===member.id),'Choose an exception for this staff member.');
  const pence=kind==='deduction'?-amount:amount;
  const adjustments=state.payAdjustments??=[];
  if(adjustments.some(item=>!item.withdrawal&&item.staff===member.id&&item.day===day&&item.pence===pence&&item.basis===basis&&item.reason===reason&&item.flag===flag))return;
  adjustments.unshift({id:'ADJ-'+(adjustments.length+1),staff:member.id,day,kind,pence,basis,reason,flag,by,at:now});
  logEvent(state,actor,'Recorded proposed pay adjustment',member.name,now,{targetId:member.id,detail:{day,kind,amount,basis,reason,flag}});
}
