import { randomUUID } from 'node:crypto';

export const stages=['Assigned','On way to collect','Collected','In transit','Delivered'];
export const office = user => user.role !== 'driver';
export const mayManage = user => ['owner','admin'].includes(user.role);
export const STALE = 5 * 60_000;
const checkIns=['Waiting at collection','Waiting at delivery','On break','Available','Delayed'];

export function requireThat(value,message,status=400){
  if(!value)throw Object.assign(new Error(message),{status});
}
export function text(value,max=160){
  requireThat(value==null||typeof value==='string','Invalid text field.');
  const result=(value??'').trim();
  requireThat(result.length<=max,'A text field is too long.');
  return result;
}
export function allowedJob(state,user,id){
  const job=state.jobs.find(job=>job.id===id);
  requireThat(job&&(office(user)||job.driver===user.id),'Job unavailable.',404);
  return job;
}
export function logEvent(state,user,event,subject='',now=Date.now()){
  state.audit.unshift({user:user.name,event,subject,at:now});
  state.audit=state.audit.slice(0,500);
}
export function threadFor(state,job){
  return state.threads[job.id]??={owner:'',status:'open',messages:[]};
}
function writeMessage(state,thread,user,side,message,now){
  thread.messages.push({id:state.nextMessage++,name:user,side,text:message,at:now});
}
function effectiveRules(job,driver,now){
  const current=rule=>rule&&rule.until>now?rule:{};
  const perJob=current(job.override);
  const perDriver=current(driver?.override);
  return {
    confirmation:perJob.confirmation||perDriver.confirmation||false,
    photo:perJob.photo||perDriver.photo||false,
    mute:perJob.mute||perDriver.mute||false
  };
}
export function outstanding(job,driver,now){
  const rules=effectiveRules(job,driver,now);
  return [
    ...(!rules.confirmation&&job.step<2?['collection confirmation']:[]),
    ...(!rules.photo&&!job.photos.some(photo=>photo.stage==='Collection')?['collection photo']:[])
  ];
}
const attentionSnapshot=job=>({issue:job.issue||'',warning:job.warning||null});
const attentionRevision=job=>job.attentionHistory?.at(-1)?.revision||0;
function changeAttention(state,job,user,after,kind,note,now){
  const before=attentionSnapshot(job);
  if(JSON.stringify(before)===JSON.stringify(after))return;
  const revision=attentionRevision(job)+1;
  job.issue=after.issue;
  if(after.warning)job.warning=after.warning;
  else delete job.warning;
  (job.attentionHistory??=[]).push({revision,kind,note,by:user.name,actorId:user.id,at:now,before,after});
  logEvent(state,user,kind,job.id,now);
}
export function clearCompletedWarning(state,job,driver,user,now){
  if(job.warning&&!outstanding(job,driver,now).length){
    const issue=job.issue===job.warning.text?'':job.issue||'';
    changeAttention(state,job,user,{issue,warning:null},'Cleared pickup warning','Collection requirements completed or waived.',now);
  }
}
function distance(a,b){
  const radians=degrees=>degrees*Math.PI/180;
  const dLat=radians(b.lat-a.lat),dLon=radians(b.lon-a.lon);
  const part=Math.sin(dLat/2)**2+Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(dLon/2)**2;
  return 2*6371000*Math.asin(Math.sqrt(Math.min(1,part)));
}
function positionEvent(state,job,user,input,now){
  const test=input.mode==='arrive'||input.mode==='leave';
  requireThat(!test||state.demo,'Demo controls are disabled.',403);
  requireThat(job.site,'Set collection coordinates in the job before starting location checks.');
  if(job.step===0||job.step>=4)return;
  const lat=test?job.site.lat+(input.mode==='leave'?0.01:0):input.lat;
  const lon=test?job.site.lon:input.lon;
  const accuracy=test?5:input.accuracy;
  requireThat(Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180&&Number.isFinite(accuracy)&&accuracy>=0,'Invalid location reading.');
  if(accuracy>100)return;
  const metres=distance(job.site,{lat,lon});
  job.siteState??={inside:false, outside:0};
  if(metres+accuracy<=job.site.radius){
    job.siteState={inside:true,outside:0};
    return;
  }
  if(!job.siteState.inside||metres-accuracy<=job.site.radius)return;
  job.siteState.outside++;
  if(!test&&job.siteState.outside<2)return;
  job.siteState={inside:false,outside:0,departed:true};
  warnPickup(state,job,user,now,test,'Left collection site.');
}
function warnPickup(state,job,driver,now,test,prefix){
  const missing=outstanding(job,driver,now);
  if(!missing.length||effectiveRules(job,driver,now).mute||job.warning)return;
  const warning={text:prefix+' Still needed: '+missing.join(' and ')+'.',at:now,test};
  changeAttention(state,job,driver,{issue:job.issue||warning.text,warning},test?'Simulated pickup warning':'Pickup warning raised',warning.text,now);
}
function newId(state){return 'RL-'+state.nextJob++}
export function editJob(state,user,input,now){
  requireThat(office(user),'Office access required.',403);
  const original=input.id?allowedJob(state,user,input.id):null;
  const fields=Object.fromEntries(['car','plate','from','to','driver','client','clientContact','collectionContact','deliveryContact','notes'].map(key=>[key,text(input[key],key==='notes'?500:160)]));
  const pick=text(input.pick,5),due=text(input.due,5);
  const clock=/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
  requireThat(fields.car&&fields.plate&&fields.from&&fields.to&&fields.client&&clock.test(pick)&&clock.test(due)&&due>=pick,'Enter vehicle, client and route details, with delivery due at or after collection.');
  requireThat(state.users.some(person=>person.id===fields.driver&&person.role==='driver'&&(person.active||person.id===original?.driver)),'Choose an available driver.');
  let site=null;
  if(text(input.latitude,24)||text(input.longitude,24)){
    const lat=Number(input.latitude),lon=Number(input.longitude),radius=Number(input.radius||150);
    requireThat(text(input.latitude,24)&&text(input.longitude,24)&&Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180&&Number.isFinite(radius)&&radius>=75&&radius<=500,'Enter valid collection coordinates and a radius between 75 and 500 metres.');
    site={lat,lon,radius};
  }
  const job=original||{id:newId(state),step:0,photos:[],location:'',check:'',issue:''};
  if(job.driver!==fields.driver){job.location='';job.check='';job.checkNote='';job.locationAt=null;job.siteState=null}
  if(JSON.stringify(job.site??null)!==JSON.stringify(site))job.siteState=null;
  Object.assign(job,fields,{pick,due,site});
  if(!original)state.jobs.push(job);
  logEvent(state,user,original?'Edited job':'Created job',job.id,now);
}
export function applyAction(state,user,input,now=Date.now()){
  requireThat(input&&typeof input==='object','Invalid request.');
  const action=input.action;
  if(action==='job'){editJob(state,user,input,now);return}
  if(action==='availability'){
    requireThat(office(user),'Office access required.',403);
    user.available=input.available===true;
    logEvent(state,user,user.available?'Available for support':'Unavailable for support','',now);
    return;
  }
  if(action==='override'){
    requireThat(user.role==='owner','Owner access required.',403);
    const target=input.scope==='driver'?state.users.find(person=>person.id===input.id&&person.role==='driver'):allowedJob(state,user,input.id);
    requireThat(target,'Override target unavailable.',404);
    if(input.clear===true){delete target.override;logEvent(state,user,'Removed pickup override',target.id,now);return}
    const reason=text(input.reason,240),hours=Number(input.hours);
    requireThat(reason&&Number.isInteger(hours)&&hours>=1&&hours<=168,'Enter a reason and a duration between 1 and 168 hours.');
    requireThat(input.mute===true||input.confirmation===true||input.photo===true,'Choose at least one exception.');
    target.override={reason,until:now+hours*3_600_000,mute:input.mute===true,confirmation:input.confirmation===true,photo:input.photo===true};
    const changedJobs=input.scope==='driver'?state.jobs.filter(job=>job.driver===target.id):[target];
    for(const job of changedJobs)clearCompletedWarning(state,job,state.users.find(person=>person.id===job.driver),user,now);
    logEvent(state,user,'Set pickup override',target.id+' · '+reason,now);
    return;
  }
  const job=allowedJob(state,user,input.id);
  const driver=state.users.find(person=>person.id===job.driver);
  const isDriver=!office(user);
  switch(action){
    case 'step':{
      requireThat(isDriver&&job.step<4,'Only the assigned driver can update this job.',403);
      requireThat(Number(input.from)===job.step,'The job status changed. Reopen the job and try again.',409);
      const place=text(input.location,100);
      requireThat(place,'Enter a town, city or village.');
      if(job.step===2&&outstanding(job,driver,now).length&&!effectiveRules(job,driver,now).mute){
        requireThat(input.acknowledged===true,'Review the unfinished collection checklist before continuing.',409);
        warnPickup(state,job,user,now,false,'Delivery started before the collection checklist was complete.');
      }
      job.step++;
      job.location=place;job.locationAt=now;job.check='';job.checkNote='';
      clearCompletedWarning(state,job,driver,user,now);
      logEvent(state,user,stages[job.step],job.id,now);
      break;
    }
    case 'check':{
      requireThat(isDriver&&job.step<4,'Only the assigned driver can check in.',403);
      const place=text(input.location,100),note=text(input.note,240);
      requireThat(place&&checkIns.includes(input.status),'Enter a location and choose a check-in status.');
      job.location=place;job.locationAt=now;job.check=input.status;job.checkNote=note;
      if(input.flag===true)changeAttention(state,job,user,{issue:note||input.status,warning:job.warning||null},job.issue?'Updated issue':'Raised issue',input.status,now);
      logEvent(state,user,'Parked check-in',job.id,now);
      break;
    }
    case 'site':
      requireThat(isDriver,'Only the assigned driver can report location.',403);
      positionEvent(state,job,user,input,now);
      break;
    case 'update-issue':
    case 'resolve':{
      requireThat(!isDriver,'Office access required.',403);
      requireThat(Number.isSafeInteger(input.revision)&&input.revision===attentionRevision(job),'The issue has changed. Open the latest version and try again.',409);
      requireThat(job.issue||job.warning,'This issue is already resolved.',409);
      const note=text(input.note,500);
      if(action==='resolve')changeAttention(state,job,user,{issue:'',warning:null},'Resolved issue',note,now);
      else {
        const issue=text(input.issue,500);
        requireThat(issue,'Enter the issue description.');
        requireThat(issue!==job.issue,'Change the issue description before saving.');
        changeAttention(state,job,user,{issue,warning:job.warning||null},'Updated issue',note,now);
      }
      break;
    }
    case 'undo-issue':{
      requireThat(user.role==='owner','Only the company owner can undo an issue change.',403);
      const latest=job.attentionHistory?.at(-1);
      requireThat(latest&&input.revision===latest.revision,'A newer change was made. Review the latest activity before undoing.',409);
      requireThat(latest.kind!=='Undid issue change'&&(latest.before.issue||latest.before.warning),'There is no previous issue state to restore.',409);
      requireThat(JSON.stringify(attentionSnapshot(job))===JSON.stringify(latest.after),'The issue has changed. Review the latest activity before undoing.',409);
      changeAttention(state,job,user,latest.before,'Undid issue change',latest.kind+' by '+latest.by,now);
      break;
    }
    case 'send':{
      const message=text(input.message,1200);
      requireThat(message,'Write a message first.');
      const thread=threadFor(state,job);
      if(!thread.owner&&!isDriver)thread.owner=user.id;
      thread.status=thread.owner?'claimed':'open';
      writeMessage(state,thread,user.name,isDriver?'driver':'office',message,now);
      break;
    }
    case 'read':{
      const thread=state.threads[job.id];
      const latest=thread?.messages.at(-1)?.id||0;
      const receipts=state.read[user.id]??={};
      requireThat(Number.isSafeInteger(input.through)&&input.through>=0,'Invalid message marker.');
      receipts[job.id]=Math.max(receipts[job.id]||0,Math.min(latest,input.through));
      break;
    }
    case 'claim':{
      requireThat(!isDriver,'Office access required.',403);
      const thread=threadFor(state,job);
      requireThat(thread.status!=='claimed'||thread.owner===user.id,'Another team member has picked up this conversation.',409);
      thread.owner=user.id;thread.status='claimed';
      break;
    }
    case 'close-chat':{
      requireThat(!isDriver,'Office access required.',403);
      threadFor(state,job).status='closed';
      break;
    }
    case 'escalate':{
      requireThat(isDriver,'Driver access required.',403);
      const thread=threadFor(state,job);
      if(thread.status==='closed')thread.owner='';
      thread.status=thread.owner?'claimed':'open';
      writeMessage(state,thread,user.name,'driver','Office assistance requested.',now);
      break;
    }
    case 'assist':
      requireThat(isDriver,'Driver access required.',403);
      writeMessage(state,threadFor(state,job),'Relay job help','assistant','Delivery to '+job.to+' by '+job.due+'. Check collection confirmation and take a photo before leaving. If you need a decision, ask the office.',now);
      break;
    default: requireThat(false,'Unknown action.',404);
  }
}
export function viewFor(state,user,presence,now=Date.now()){
  const jobs=state.jobs.filter(job=>office(user)||job.driver===user.id);
  const allowed=new Set(jobs.map(job=>job.id));
  return {
    user:{id:user.id,name:user.name,role:user.role,available:user.available===true},
    demo:state.demo,
    online:state.users.some(person=>person.active&&office(person)&&person.available===true&&presence[person.id]?.active),
    jobs:jobs.map(job=>{
      const driver=state.users.find(person=>person.id===job.driver);
      return {...job,attentionHistory:office(user)?job.attentionHistory:undefined,siteStatus:job.siteState?.inside?'Inside collection site':job.siteState?.departed?'Departure detected':'Waiting for arrival',
        siteState:undefined,override:office(user)?job.override:undefined,pickupMuted:effectiveRules(job,driver,now).mute,
        outstanding:outstanding(job,driver,now)};
    }),
    people:state.users.filter(person=>office(user)||person.id===user.id).map(person=>({
      id:person.id,name:person.name,role:person.role,active:person.active,
      ...(mayManage(user)?{login:person.login}:{}),activeNow:presence[person.id]?.active===true,
      lastSeen:presence[person.id]?.last||null,...(user.role==='owner'?{override:person.override}:{})
    })),
    threads:Object.fromEntries(Object.entries(state.threads).filter(([id])=>allowed.has(id))),
    read:state.read[user.id]||{},
    audit:user.role==='owner'?state.audit.slice(0,100):[]
  };
}
