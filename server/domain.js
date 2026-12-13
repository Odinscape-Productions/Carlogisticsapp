import { randomUUID } from 'node:crypto';
import {checkDuplicate,inspectRecord} from './operations.js';

export const stages=['Assigned','On way to collect','Collected','In transit','Delivered'];
export const handoverConditions=['No visible damage','Existing damage noted','New damage noted','Condition not checked'];
export const office = user => user.role !== 'driver';
export const mayManage = user => ['owner','admin'].includes(user.role);
export const STALE = 5 * 60_000;
export const LIVE_FIX_AGE=75_000;
export const LIVE_FIX_EXPIRY=24*60*60_000;
const ROUTE_GAP=90_000;
export const CAPTURE_GAP=20_000;
const REVIEW_INTERVAL=30*60_000;
const workClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short',timeStyle:'short'});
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
export function logEvent(state,user,event,subject='',now=Date.now(),details={}){
  (state.audit??=[]).unshift({user:user.name,actorId:user.id,event,subject,at:now,...details});
}
export function threadFor(state,job){
  return state.threads[job.id]??={owner:'',status:'open',messages:[]};
}
function writeMessage(state,thread,user,side,message,now){
  thread.messages.push({id:state.nextMessage++,name:user.name,actorId:user.id,side,text:message,at:now});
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
export function distance(a,b){
  const radians=degrees=>degrees*Math.PI/180;
  const dLat=radians(b.lat-a.lat),dLon=radians(b.lon-a.lon);
  const part=Math.sin(dLat/2)**2+Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(dLon/2)**2;
  return 2*6371000*Math.asin(Math.sqrt(Math.min(1,part)));
}
function positionEvent(state,job,user,input,now){
  const test=input.mode==='arrive'||input.mode==='leave';
  requireThat(!test||state.demo,'Demo controls are disabled.',403);
  if(job.step<1||job.step>=3)return;
  requireThat(input.siteRevision===undefined||input.siteRevision===(job.collectionRevision||0),'Collection details changed. Reopen the job before monitoring.',409);
  const site=test?(job.site||{lat:53.55,lon:-1.49,radius:150}):job.site;
  const lat=test?site.lat+(input.mode==='leave'?0.01:0):input.lat;
  const lon=test?site.lon:input.lon;
  const accuracy=test?5:input.accuracy;
  requireThat(Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180&&Number.isFinite(accuracy)&&accuracy>=0,'Invalid location reading.');
  if(input.mode==='anchor'){
    requireThat(input.siteRevision===(job.collectionRevision||0),'Collection details changed. Reopen the job before monitoring.',409);
    requireThat(job.collectionAddress||job.from,'A collection address is needed.');
    requireThat(accuracy<=75,'Location is too imprecise. Try again when your phone has a stronger GPS fix.');
    if(!job.site){
      job.site={lat,lon,radius:150};
      job.siteState={inside:true,outside:0};
      logEvent(state,user,'Marked collection site',job.id,now);
    }
    return;
  }
  requireThat(site,'Open the job and start collection monitoring at the collection address.');
  if(accuracy>100)return;
  const metres=distance(site,{lat,lon});
  job.siteState??={inside:false,outside:0};
  if(metres+accuracy<=site.radius){
    job.siteState={inside:true,outside:0};
    return;
  }
  if(!job.siteState.inside||metres-accuracy<=site.radius)return;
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
const jobFields={
  car:'Vehicle',plate:'Registration',client:'Client',clientContact:'Client contact',
  workDate:'Job date',
  from:'Collection town',collectionAddress:'Collection address',collectionContact:'Collection contact',pick:'Collection time',
  to:'Delivery town',deliveryAddress:'Delivery address',deliveryContact:'Delivery contact',due:'Delivery deadline',notes:'Job instructions'
};
function addJobUpdate(state,recipient,job,kind,actor,changes,now){
  const updates=(state.jobUpdates??={})[recipient]??=[];
  state.nextJobUpdate??=1;
  updates.unshift({id:state.nextJobUpdate++,jobId:job.id,kind,by:actor.name,changes,at:now,read:false});
  if(updates.length>100){
    const oldRead=updates.findLastIndex(update=>update.read);
    if(oldRead!==-1)updates.splice(oldRead,1);
  }
}
export function editJob(state,user,input,now){
  requireThat(office(user),'Office access required.',403);
  const original=input.id?allowedJob(state,user,input.id):null;
  if(input.unstarted)requireThat(original?.step===0,'Job has already started.',409);
  if(original&&input.revision!==undefined)requireThat(input.revision===(original.detailsRevision||0),'Job details changed. Reopen the job and try again.',409);
  const fields=Object.fromEntries(Object.keys(jobFields).map(key=>{
    const address=key.endsWith('Address');
    return [key,text(input[key]??(address||key==='workDate'?original?.[key]:undefined),address||key==='notes'?500:['pick','due'].includes(key)?5:160)];
  }));
  requireThat(!fields.workDate||/^\d{4}-\d{2}-\d{2}$/.test(fields.workDate),'Choose a valid job date.');
  const driver=text(input.driver,160);
  const clock=/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
  requireThat(fields.car&&fields.plate&&fields.from&&fields.to&&fields.client&&clock.test(fields.pick)&&clock.test(fields.due)&&fields.due>=fields.pick,'Enter vehicle, client and route details, with delivery due at or after collection.');
  requireThat(((original&&!original.collectionAddress)||fields.collectionAddress)&&((original&&!original.deliveryAddress)||fields.deliveryAddress),'Enter the full collection and delivery addresses.');
  requireThat(state.users.some(person=>person.id===driver&&person.role==='driver'&&(person.active||person.id===original?.driver)),'Choose an available driver.');
  const job=original||{id:newId(state),step:0,photos:[],location:'',check:'',issue:''};
  if(original){
    const changed=Object.entries(jobFields).filter(([key])=>(job[key]||'')!==fields[key]).map(([key,label])=>({label,before:job[key]||'',after:fields[key]}));
    const reassigned=job.driver!==driver;
    if(!changed.length&&!reassigned)return;
    const formerDriver=job.driver;
    const previousUpdates=state.jobUpdates?.[formerDriver];
    if(reassigned&&previousUpdates)state.jobUpdates[formerDriver]=previousUpdates.filter(item=>item.jobId!==job.id);
    if(reassigned){
      (job.assignments??=[{driver:formerDriver}]).push({driver,at:now,by:user.id});
      addJobUpdate(state,formerDriver,job,'reassigned',user,[],now);
      addJobUpdate(state,driver,job,'assigned',user,[],now);
    }else addJobUpdate(state,driver,job,'changed',user,changed,now);
    if(reassigned||fields.collectionAddress!==(job.collectionAddress||'')||fields.from!==job.from){
      job.collectionRevision=(job.collectionRevision||0)+1;
      job.site=null;job.siteState=null;
    }
    if(reassigned){job.location='';job.check='';job.checkNote='';job.locationAt=null;if(job.trip?.lastFix)job.trip.paused=true}
    Object.assign(job,fields,{driver,detailsRevision:(job.detailsRevision||0)+1});
    logEvent(state,user,'Edited job',job.id,now,{targetId:driver});
    return {kind:'delivery',recipients:reassigned?[formerDriver,driver]:[driver]};
  }
  Object.assign(job,fields,{driver,detailsRevision:1,assignments:[{driver,at:now,by:user.id}]});
  state.jobs.push(job);
  addJobUpdate(state,driver,job,'assigned',user,[],now);
  logEvent(state,user,'Created job',job.id,now,{targetId:driver});
  return {kind:'delivery',recipients:[driver]};
}
function liveFix(input){
  requireThat(input&&Number.isFinite(input.lat)&&Math.abs(input.lat)<=90&&Number.isFinite(input.lon)&&Math.abs(input.lon)<=180&&Number.isFinite(input.accuracy)&&input.accuracy>=0&&input.accuracy<=2000,'A reliable location fix is unavailable.');
  return {lat:input.lat,lon:input.lon,accuracy:Math.ceil(input.accuracy)};
}
const currentShift=(state,id)=>state.shifts?.findLast(shift=>shift.user===id&&!shift.outAt);
function workFlag(state,user,kind,now,jobId=''){
  (state.workFlags??=[]).unshift({id:'FLAG-'+(state.nextWorkFlag??=1),worker:user.id,kind,jobId,at:now});
  state.nextWorkFlag++;
}
function outstandingHandoverFlags(state,now){
  const present=workClock.format(now);
  const logged=new Set((state.workFlags||[]).map(flag=>flag.id));
  return state.jobs.flatMap(job=>{
    if(!job.workDate||!job.driver)return [];
    return [['collection',job.pick,job.step<2],['delivery',job.due,job.step<4]].flatMap(([stage,time,missing])=>{
      const scheduled=job.workDate+' '+time;
      const id='DUE-'+job.id+'-'+job.driver+'-'+stage+'-'+scheduled;
      if(!missing||scheduled>=present||logged.has(id))return [];
      return [{id,worker:job.driver,jobId:job.id,kind:'Scheduled '+stage+' unconfirmed',scheduled,at:now}];
    });
  });
}
export function rememberOverdueReviews(state,now){
  const flags=outstandingHandoverFlags(state,now);
  if(flags.length)(state.workFlags??=[]).unshift(...flags);
  return flags.length;
}
export const officeReviewRecipients=state=>state.users.filter(person=>person.active&&['office','admin'].includes(person.role)).map(person=>person.id);
export function reviewItems(state,now,includeOverdue=true){
  const items=[];
  for(const job of state.jobs){
    const history=job.attentionHistory||[],latest=history.at(-1);
    const open=Boolean(job.issue||job.warning);
    if(open||latest){
      const started=history.findLast(event=>event.kind!=='Undid issue change'&&!(event.before.issue||event.before.warning)&&(event.after.issue||event.after.warning));
      // Undo restores the original case and its history.
      const id='job:'+job.id+':'+(started?.revision||0);
      const description=open?[...new Set([job.issue,job.warning?.text].filter(Boolean))].join(' · '):latest?.before.issue||latest?.before.warning?.text;
      items.push({id,type:'job',title:job.car,jobId:job.id,staffId:job.driver,
        description,warningAt:job.warning?.at,
        at:started?.at||job.warning?.at||latest?.at,resolved:!open,by:open?'':latest?.by,note:open?'':latest?.note,resolvedAt:open?null:latest?.at});
    }
    const request=state.threads?.[job.id]?.officeRequest;
    if(request)items.push({id:'support:'+job.id+':'+request.at,type:'support',title:'Office assistance requested',jobId:job.id,
      staffId:request.driver,at:request.at,resolved:Boolean(request.resolvedAt),by:request.by,resolvedAt:request.resolvedAt});
  }
  const workFlags=includeOverdue?[...(state.workFlags||[]),...outstandingHandoverFlags(state,now)]:state.workFlags||[];
  for(const flag of workFlags){
    items.push({id:'work:'+flag.id,type:'work',title:flag.kind,jobId:flag.jobId,staffId:flag.worker,at:flag.at,recordId:flag.id,
      description:flag.scheduled?'Scheduled for '+flag.scheduled:'',resolved:Boolean(flag.review),by:flag.review?.by,note:flag.review?.note,resolvedAt:flag.review?.at});
  }
  for(const incident of state.incidents||[]){
    const response=incident.history?.at(-1),resolved=incident.status==='resolved';
    items.push({id:'incident:'+incident.id,type:'incident',title:incident.kind,jobId:incident.jobId,staffId:incident.driver,
      recordId:incident.id,description:incident.where||incident.details,at:incident.at,resolved,
      by:resolved?response?.by:'',note:resolved?response?.note:'',resolvedAt:resolved?response?.at:null,acknowledged:incident.status==='acknowledged'});
  }
  const conversations=state.reviewConversations||{};
  const present=new Set(items.map(item=>item.id));
  for(const conversation of Object.values(conversations)){
    if(!present.has(conversation.item.id))items.push({...conversation.item,resolved:true});
  }
  return items.map(item=>{
    const discussion=conversations[item.id];
    const last=discussion?.messages.at(-1),decision=discussion?.decision;
    return {...item,escalation:state.reviewEscalations?.[item.id],recordResolved:item.resolved,
      staffId:discussion?.item.staffId||item.staffId,
      resolved:decision?item.resolved:discussion?false:item.resolved,
      by:decision?.by||item.by,note:decision?.note||item.note,resolvedAt:decision?.at||item.resolvedAt,
      decision:decision?.outcome,discussion:last?{side:last.side,replyId:discussion.messages.findLast(message=>message.side==='driver')?.id}:undefined};
  });
}
const reviewDecisions=['Confirmed with driver','Evidence verified','Process guidance given','No further action'];
function reviewAction(state,user,input,now){
  const action=input.action;
  let discussion=Object.hasOwn(state.reviewConversations||{},input.id)?state.reviewConversations[input.id]:null;
  if(action==='review-read'||action==='review-reply'){
    requireThat(!office(user)&&discussion?.item.staffId===user.id&&discussion.messages.length,'Review request unavailable.',404);
    if(action==='review-read'){
      requireThat(Number.isSafeInteger(input.through)&&input.through>0&&input.through<=discussion.messages.length,'Invalid review receipt.');
      discussion.readThrough=Math.max(discussion.readThrough||0,input.through);
      return;
    }
    requireThat(!discussion.decision,'This review is closed.',409);
  }else requireThat(office(user),'Office access required.',403);
  const item=reviewItems(state,now).find(candidate=>candidate.id===input.id);
  requireThat(item&&!item.resolved,'This review is no longer active.',409);
  if(action==='review-decision'){
    const note=text(input.note,700);
    requireThat(reviewDecisions.includes(input.outcome)&&note,'Choose a decision and record your reasoning.');
    requireThat(discussion?.messages.at(-1)?.side!=='office'||input.withoutReply===true,'Wait for the driver, or confirm why you are closing without a reply.',409);
    if(!item.recordResolved){
      if(item.type==='work')workAction(state,user,{action:'review-work-flag',id:item.recordId,note},now);
      if(item.type==='job'){
        const job=allowedJob(state,user,item.jobId);
        applyAction(state,user,{action:'resolve',id:item.jobId,revision:input.revision,note},now);
      }
      if(item.type==='incident')fleetAction(state,user,{action:'resolve-incident',id:item.recordId,note},now);
      if(item.type==='support')applyAction(state,user,{action:'close-chat',id:item.jobId},now);
    }
    discussion??=startReviewDiscussion(state,item);
    if(discussion.decision)(discussion.pastDecisions??=[]).push(discussion.decision);
    discussion.decision={by:user.name,actorId:user.id,at:now,outcome:input.outcome,note,withoutReply:input.withoutReply===true};
    logEvent(state,user,'Recorded review decision',item.jobId||item.recordId,now,{targetId:item.staffId,detail:{outcome:input.outcome,note,reviewId:item.id}});
    return item.type==='incident'&&!item.recordResolved?{kind:'incident-response',recipients:[item.staffId]}:undefined;
  }
  const message=text(input.message,1200);
  requireThat(message,'Write a message first.');
  const driver=state.users.find(person=>person.id===item.staffId&&person.active&&person.role==='driver');
  requireThat(driver,'The driver account is unavailable.',409);
  discussion??=startReviewDiscussion(state,item);
  const side=action==='review-reply'?'driver':'office';
  if(side==='office'&&discussion.decision){
    (discussion.pastDecisions??=[]).push(discussion.decision);
    delete discussion.decision;
  }
  discussion.messages.push({id:discussion.messages.length+1,actorId:user.id,by:user.name,side,text:message,at:now});
  logEvent(state,user,side==='driver'?'Replied to review':'Asked driver about review',item.jobId||item.recordId,now,
    {targetId:driver.id,detail:{reviewId:item.id}});
  return side==='driver'?{kind:'office-review-reply',recipients:officeReviewRecipients(state)}:{kind:'review-question',recipients:[driver.id]};
}
function startReviewDiscussion(state,item){
  const {id,type,title,jobId,staffId,recordId,description,at}=item;
  return (state.reviewConversations??={})[id]={item:{id,type,title,jobId,staffId,recordId,description,at},messages:[]};
}
function driverReadiness(state,user,now){
  const shift=currentShift(state,user.id),fix=state.livePositions?.[user.id];
  if(!shift)return 'off-shift';
  if(!fix?.sharing||fix.at<shift.inAt||now-fix.at>=LIVE_FIX_AGE)return 'location';
  return '';
}
export function reviewClock(state,now){
  const overdue=rememberOverdueReviews(state,now);
  const events=overdue?[{kind:'office-review',recipients:officeReviewRecipients(state)}]:[];
  let changed=Boolean(overdue);
  for(const driver of state.users.filter(user=>user.active&&user.role==='driver')){
    const moving=state.jobs.some(job=>job.driver===driver.id&&job.step>0&&job.step<4&&now-(job.locationAt||job.trip?.startedAt||0)<12*60*60_000);
    const problem=moving?driverReadiness(state,driver,now):'';
    const previous=state.driverReadinessAlerts?.[driver.id]||'';
    if(problem===previous)continue;
    changed=true;
    if(problem){
      (state.driverReadinessAlerts??={})[driver.id]=problem;
      events.push({kind:problem==='off-shift'?'driver-off-shift':'driver-location',recipients:[driver.id]});
    }else delete state.driverReadinessAlerts[driver.id];
  }
  for(const person of state.users.filter(user=>user.active&&user.role==='owner')){
    const shift=currentShift(state,person.id);
    if(!shift)continue;
    const slot=Math.floor((now-shift.inAt)/REVIEW_INTERVAL);
    if(slot<1||slot<=(shift.reviewDigestSlot||0))continue;
    changed=true;shift.reviewDigestSlot=slot;
    const count=reviewItems(state,now,false).filter(item=>!item.resolved).length;
    if(count){
      shift.reviewDigest={id:shift.id+':'+slot,at:now,count};
      events.push({kind:'owner-digest',recipients:[person.id],count});
    }else delete shift.reviewDigest;
  }
  return {changed,events};
}
function pauseTracking(state,id){
  if(state.livePositions?.[id])state.livePositions[id]={...state.livePositions[id],sharing:false};
  for(const job of state.jobs){
    if(job.driver===id&&job.trip?.lastFix&&!job.trip.endedAt)job.trip.paused=true;
  }
}
function workAction(state,user,input,now){
  const shift=currentShift(state,user.id);
  if(input.action==='clock-in'){
    requireThat(!shift,'You are already clocked on.',409);
    const id='SHIFT-'+(state.nextShift??=1);
    state.nextShift++;
    (state.shifts??=[]).push({id,user:user.id,inAt:now});
    logEvent(state,user,'Clocked on',id,now);
    return;
  }
  if(input.action==='clock-out'){
    requireThat(shift,'You are already clocked off.',409);
    shift.outAt=now;
    pauseTracking(state,user.id);
    if(!office(user))for(const job of state.jobs.filter(item=>item.driver===user.id&&item.step>0&&item.step<4)){
      workFlag(state,user,job.step===1?'Collection unconfirmed at clock-off':'Delivery unconfirmed at clock-off',now,job.id);
    }
    if(!office(user)){
      const london=workClock.format(now);
      const start=workClock.format(shift.inAt);
      for(const job of state.jobs.filter(item=>item.driver===user.id&&item.step===0&&item.workDate)){
        const collection=job.workDate+' '+job.pick;
        if(collection>=start&&collection<=london)workFlag(state,user,'Scheduled collection unconfirmed at clock-off',now,job.id);
      }
    }
    logEvent(state,user,'Clocked off',shift.id,now);
    return;
  }
  requireThat(office(user),'Office access required.',403);
  const existing=state.workFlags?.find(item=>item.id===input.id);
  const flag=existing||outstandingHandoverFlags(state,now).find(item=>item.id===input.id);
  requireThat(flag&&!flag.review,'This exception is unavailable or already reviewed.',409);
  const note=text(input.note,500);
  requireThat(note,'Record the outcome of your review.');
  flag.review={by:user.name,at:now,note};
  if(!existing)(state.workFlags??=[]).unshift(flag);
  logEvent(state,user,'Reviewed work record',flag.id,now,{targetId:flag.worker});
}
function recordRoute(state,user,point,now){
  const job=state.jobs.find(item=>item.driver===user.id&&item.step>=2&&item.step<4&&item.trip&&!item.trip.endedAt);
  if(!job)return;
  const trip=job.trip,previous=trip.lastFix;
  const modern=trip.captureVersion===2,at=point.capturedAt??now;
  if(point.accuracy>(modern?40:75)||at<trip.startedAt){
    if(modern&&previous)trip.paused=true;
    return;
  }
  if(previous&&at<=previous.at)return;
  const gap=previous&&(trip.paused||at-previous.at>(modern?CAPTURE_GAP:ROUTE_GAP));
  const metres=previous?distance(previous,point):0;
  if(previous&&!gap&&metres-point.accuracy-previous.accuracy>(at-previous.at)/1000*65){
    if(modern)trip.paused=true;
    return;
  }
  if(gap){trip.gaps++;trip.segment++;trip.paused=false}
  const last=trip.points.at(-1);
  const changed=last&&distance(last,point)>=Math.max(12,point.accuracy,last.accuracy);
  if(!last||gap||changed||modern){
    const legMetres=last&&!gap&&changed?distance(last,point):0;
    trip.metres+=legMetres;
    trip.points.push({...point,at,receivedAt:now,segment:trip.segment,driverId:user.id,legMetres});
  }
  trip.lastFix={...point,at};
}
function fleetAction(state,user,input,now){
  const positions=state.livePositions??={};
  for(const [driver,fix] of Object.entries(positions))if(now-fix.at>=LIVE_FIX_EXPIRY)delete positions[driver];
  const incidents=state.incidents??=[];
  const isDriver=!office(user);
  switch(input.action){
    case 'live-position':{
      requireThat(isDriver,'Only drivers can share a live location.',403);
      requireThat(currentShift(state,user.id),'Clock on before sharing your location.',409);
      const tab=text(input.tab,80);
      requireThat(tab,'A driver session is required.');
      const point=liveFix(input.fix);
      const capturedAt=input.fix.capturedAt,speed=input.fix.speedMps;
      if(capturedAt!=null){
        requireThat(Number.isSafeInteger(capturedAt)&&capturedAt>=now-20_000&&capturedAt<=now+5_000,'The GPS reading is stale or the device clock is incorrect.');
        point.capturedAt=capturedAt;
      }
      point.speedMps=Number.isFinite(speed)&&speed>=0&&speed<=90?speed:null;
      if(input.resumed===true)pauseTracking(state,user.id);
      positions[user.id]={...point,at:now,tab,sharing:true};
      recordRoute(state,user,point,now);
      return;
    }
    case 'live-stop':
      requireThat(isDriver,'Only drivers can stop their own location sharing.',403);
      if(positions[user.id]?.tab===input.tab)pauseTracking(state,user.id);
      return;
    case 'report-incident':{
      requireThat(isDriver,'Only drivers can send incident reports.',403);
      const kind=input.kind,details=text(input.details,700),where=text(input.where,300);
      requireThat(['Breakdown','Stranded','Collision','Unsafe vehicle','Aggression','Wrong address','Vehicle unavailable','Medical emergency','Other urgent help'].includes(kind),'Choose the type of help you need.');
      requireThat(!incidents.some(incident=>incident.driver===user.id&&incident.status!=='resolved'),'The office already has an open report for you.',409);
      const job=input.jobId?allowedJob(state,user,input.jobId):null;
      const last=positions[user.id];
      const clockedOn=currentShift(state,user.id);
      requireThat(clockedOn||!input.fix,'Location can only be attached while clocked on. Enter a landmark instead.',409);
      const fix=input.fix?{...liveFix(input.fix),at:now}:clockedOn&&last?.sharing&&now-last.at<LIVE_FIX_AGE?{lat:last.lat,lon:last.lon,accuracy:last.accuracy,at:last.at}:null;
      state.nextIncident??=1;
      const item={id:'INC-'+state.nextIncident++,driver:user.id,kind,details,where,fix,jobId:job?.id||'',status:'open',at:now};
      incidents.unshift(item);
      logEvent(state,user,'Reported '+kind.toLowerCase(),item.id,now);
      return;
    }
    case 'acknowledge-incident':
    case 'resolve-incident':{
      requireThat(!isDriver,'Office access required.',403);
      const item=incidents.find(incident=>incident.id===input.id);
      requireThat(item,'Incident unavailable.',404);
      const resolving=input.action==='resolve-incident';
      requireThat(resolving?item.status==='acknowledged':item.status==='open','The incident status has already changed.',409);
      item.status=resolving?'resolved':'acknowledged';
      const history=item.history??=[];
      history.push({status:item.status,by:user.name,note:text(input.note,700),at:now});
      logEvent(state,user,resolving?'Resolved incident':'Acknowledged incident',item.id,now,{targetId:item.driver});
      return {kind:'incident-response',recipients:[item.driver]};
    }
  }
}
export function applyAction(state,user,input,now=Date.now()){
  requireThat(input&&typeof input==='object','Invalid request.');
  const action=input.action;
  if(['review-question','review-reply','review-read','review-decision'].includes(action))return reviewAction(state,user,input,now);
  if(action==='escalate-review'){
    requireThat(office(user)&&user.role!=='owner','Only office staff can escalate a review to the owner.',403);
    const item=reviewItems(state,now).find(candidate=>candidate.id===input.id);
    requireThat(item&&!item.resolved&&!item.escalation,'This item is unavailable, resolved or already escalated.',409);
    const owners=state.users.filter(person=>person.active&&person.role==='owner').map(person=>person.id);
    requireThat(owners.length,'An active owner account is required.',409);
    const note=text(input.note,500);
    requireThat(note,'Explain what the owner needs to review.');
    (state.reviewEscalations??={})[item.id]={by:user.name,actorId:user.id,at:now,note};
    logEvent(state,user,'Escalated review to owner',item.jobId||item.recordId||item.id,now,{targetId:owners[0],detail:{note,reviewId:item.id}});
    return {kind:'owner-review',recipients:owners};
  }
  if(action==='activity-visibility'){
    requireThat(user.role==='owner','Owner access required.',403);
    const person=state.users.find(candidate=>candidate.id===input.id);
    requireThat(person,'Staff account unavailable.',404);
    requireThat(typeof input.hidden==='boolean','Choose an activity visibility setting.');
    if(Boolean(person.activityHidden)===input.hidden)return;
    person.activityHidden=input.hidden;
    logEvent(state,user,input.hidden?'Hidden from activity':'Restored to activity',person.name,now,{targetId:person.id});
    return;
  }
  if(['clock-in','clock-out','review-work-flag'].includes(action))return workAction(state,user,input,now);
  if(['live-position','live-stop','report-incident','acknowledge-incident','resolve-incident'].includes(action))return fleetAction(state,user,input,now);
  if(action==='job'){checkDuplicate(state,input);return editJob(state,user,input,now)}
  if(action==='read-job-update'){
    requireThat(!office(user),'Driver access required.',403);
    const update=state.jobUpdates?.[user.id]?.find(item=>item.id===input.updateId);
    requireThat(update,'Job update unavailable.',404);
    update.read=true;
    return;
  }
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
    case 'handover':{
      requireThat(isDriver,'Only the assigned driver can record a handover.',403);
      const stage=input.stage;
      requireThat((stage==='Collection'&&job.step>=1)||(stage==='Delivery'&&job.step>=3),'This handover is not available at the current stage.',409);
      const signedBy=text(input.signedBy,100),note=text(input.note,600),odometerText=text(input.odometer,7);
      requireThat(signedBy&&input.acknowledged===true,'Enter the handover contact’s name and confirm their acknowledgement.');
      requireThat(handoverConditions.includes(input.condition),'Choose the vehicle condition.');
      requireThat(input.condition===handoverConditions[0]||note,'Describe the condition or why it could not be checked.');
      requireThat(!odometerText||/^\d{1,7}$/.test(odometerText),'Enter the odometer in whole miles.');
      const entries=((job.handovers??={})[stage]??=[]);
      requireThat(entries.length<20,'This handover has reached its maximum number of corrections.',409);
      entries.push({...inspectRecord(input),signedBy,note,odometer:odometerText?Number(odometerText):null,condition:input.condition,by:user.name,at:now});
      logEvent(state,user,'Recorded '+stage.toLowerCase()+' handover',job.id,now);
      break;
    }
    case 'step':{
      requireThat(isDriver&&job.step<4,'Only the assigned driver can update this job.',403);
      requireThat(Number(input.from)===job.step,'The job status changed. Reopen the job and try again.',409);
      if(input.revision!==undefined)requireThat(input.revision===(job.detailsRevision||0),'Job details changed. Check Updates before continuing.',409);
      const place=text(input.location,100);
      requireThat(place,'Enter a town, city or village.');
      const shift=currentShift(state,user.id);
      const readiness=job.step<3?driverReadiness(state,user,now):'';
      requireThat(!readiness||input.readinessAcknowledged===readiness,
        readiness==='off-shift'?'Clock on or confirm you are recording this status while clocked off.':'Share a current location or confirm you are continuing without it.',409);
      if(job.step===1){
        requireThat(!state.jobs.some(item=>item!==job&&item.driver===user.id&&item.step>=2&&item.step<4&&item.trip&&!item.trip.endedAt),'Complete the active delivery before logging another collection.',409);
        job.trip={startedAt:now,points:[],metres:0,gaps:0,segment:0,captureVersion:2};
      }
      if(job.step===2&&outstanding(job,driver,now).length&&!effectiveRules(job,driver,now).mute){
        requireThat(input.acknowledged===true,'Review the unfinished collection checklist before continuing.',409);
        warnPickup(state,job,user,now,false,'Delivery started before the collection checklist was complete.');
      }
      job.step++;
      if(job.step===4)job.completion={driver:user.id,at:now};
      if(!shift)workFlag(state,user,stages[job.step]+' recorded while clocked off',now,job.id);
      if(readiness==='location'&&job.step>=2){
        const kind='Location sharing unavailable at collection or departure';
        if(!state.workFlags?.some(flag=>flag.kind===kind&&flag.worker===user.id&&flag.jobId===job.id&&!flag.review))workFlag(state,user,kind,now,job.id);
      }
      if(job.step===4&&job.trip){
        const trip=job.trip;
        trip.endedAt=now;
        const captureGap=trip.captureVersion===2?CAPTURE_GAP:ROUTE_GAP;
        trip.coverageIncomplete=Boolean(trip.points.length<2||trip.gaps||trip.paused||!trip.lastFix||
          now-trip.lastFix.at>captureGap||(trip.captureVersion===2&&trip.points[0]?.at-trip.startedAt>captureGap));
        if(trip.coverageIncomplete)workFlag(state,user,'Delivery mileage record incomplete',now,job.id);
        delete trip.lastFix;delete trip.paused;
      }else if(job.step===4)workFlag(state,user,'Delivery recorded without a route record',now,job.id);
      job.location=place;job.locationAt=now;job.check='';job.checkNote='';
      clearCompletedWarning(state,job,driver,user,now);
      logEvent(state,user,stages[job.step],job.id,now,{detail:{place,...(readiness?{readiness}:{})}});
      break;
    }
    case 'check':{
      requireThat(isDriver&&job.step<4,'Only the assigned driver can check in.',403);
      const place=text(input.location,100),note=text(input.note,240);
      requireThat(place&&checkIns.includes(input.status),'Enter a location and choose a check-in status.');
      job.location=place;job.locationAt=now;job.check=input.status;job.checkNote=note;
      if(input.flag===true)changeAttention(state,job,user,{issue:note||input.status,warning:job.warning||null},job.issue?'Updated issue':'Raised issue',input.status,now);
      logEvent(state,user,'Parked check-in',job.id,now,{detail:{place,status:input.status,note}});
      break;
    }
    case 'site':
      requireThat(isDriver,'Only the assigned driver can report location.',403);
      requireThat(currentShift(state,user.id),'Clock on before using collection monitoring.',409);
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
      writeMessage(state,thread,user,isDriver?'driver':'office',message,now);
      logEvent(state,user,'Sent support message',job.id,now);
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
      logEvent(state,user,'Picked up support conversation',job.id,now);
      break;
    }
    case 'close-chat':{
      requireThat(!isDriver,'Office access required.',403);
      const thread=threadFor(state,job);
      thread.status='closed';
      if(thread.officeRequest&&!thread.officeRequest.resolvedAt)Object.assign(thread.officeRequest,{resolvedAt:now,by:user.name});
      logEvent(state,user,'Closed support conversation',job.id,now);
      break;
    }
    case 'escalate':{
      requireThat(isDriver,'Driver access required.',403);
      const thread=threadFor(state,job);
      if(thread.status==='closed')thread.owner='';
      thread.status=thread.owner?'claimed':'open';
      if(!thread.officeRequest||thread.officeRequest.resolvedAt)thread.officeRequest={at:now,driver:user.id};
      writeMessage(state,thread,user,'driver','Office assistance requested.',now);
      logEvent(state,user,'Requested office assistance',job.id,now);
      break;
    }
    case 'assist':
      requireThat(isDriver,'Driver access required.',403);
      writeMessage(state,threadFor(state,job),{name:'Relay job help'},'assistant','Delivery to '+job.to+' by '+job.due+'. Check collection confirmation and take a photo before leaving. If you need a decision, ask the office.',now);
      break;
    default: requireThat(false,'Unknown action.',404);
  }
}
export function viewFor(state,user,presence,now=Date.now()){
  const jobs=state.jobs.filter(job=>office(user)||job.driver===user.id);
  const allowed=new Set(jobs.map(job=>job.id));
  const shift=currentShift(state,user.id)||null;
  const reviews=office(user)?reviewItems(state,now):[];
  const unresolved=reviews.filter(item=>!item.resolved).length;
  return {
    user:{id:user.id,name:user.name,role:user.role,available:user.available===true},
    handoverConditions,
    demo:state.demo,
    online:state.users.some(person=>person.active&&office(person)&&person.available===true&&presence[person.id]?.active),
    jobs:jobs.map(job=>{
      const driver=state.users.find(person=>person.id===job.driver);
      const trip=job.trip?{startedAt:job.trip.startedAt,endedAt:job.trip.endedAt,metres:job.trip.metres,gaps:job.trip.gaps,pointCount:job.trip.points.length,
        captureVersion:job.trip.captureVersion,roadMetres:job.trip.roadMatch?.metres,roadComplete:job.trip.roadMatch?.complete,
        roadMatchedAt:job.trip.roadMatch?.at,coverageIncomplete:job.trip.coverageIncomplete}:undefined;
      return {...job,trip,assignments:undefined,photos:job.photos.map(({actorId,...photo})=>photo),attentionHistory:office(user)?job.attentionHistory:undefined,siteStatus:job.siteState?.inside?'Inside collection site':job.siteState?.departed?'Departure detected':'Waiting for arrival',
        site:undefined,siteState:undefined,siteConfigured:Boolean(job.site),override:office(user)?job.override:undefined,pickupMuted:effectiveRules(job,driver,now).mute,
        outstanding:outstanding(job,driver,now)};
    }),
    people:state.users.filter(person=>office(user)||person.id===user.id).map(person=>({
      id:person.id,name:person.name,role:person.role,active:person.active,
      ...(mayManage(user)?{login:person.login}:{}),activeNow:presence[person.id]?.active===true,clockedOn:Boolean(currentShift(state,person.id)),
      lastSeen:presence[person.id]?.last||null,...(user.role==='owner'?{override:person.override,activityHidden:person.activityHidden===true}:{})
    })),
    threads:Object.fromEntries(Object.entries(state.threads).filter(([id])=>allowed.has(id))
      .map(([id,thread])=>[id,{...thread,messages:thread.messages.map(({actorId,...message})=>message)}])),
    read:state.read[user.id]||{},
    jobUpdates:office(user)?[]:(state.jobUpdates?.[user.id]||[]).filter(update=>update.kind==='reassigned'||allowed.has(update.jobId)),
    shift,
    shiftHistory:(state.shifts||[]).filter(shift=>user.role==='owner'||shift.user===user.id).slice(-120).reverse(),
    workFlags:[...outstandingHandoverFlags(state,now),...(state.workFlags||[])].filter(flag=>office(user)||flag.worker===user.id).slice(0,120),
    reviews,
    reviewDecisions:office(user)?reviewDecisions:[],
    reviewDiscussions:Object.values(state.reviewConversations||{}).filter(item=>office(user)||item.item.staffId===user.id&&item.messages.length)
      .map(({item,messages,decision,readThrough})=>({id:item.id,title:item.title,jobId:item.jobId,staffId:item.staffId,
        messages:messages.map(({actorId,...message})=>message),readThrough:readThrough||0,closed:Boolean(decision),...(office(user)?{decision}:{})})),
    driverReadiness:office(user)?'':driverReadiness(state,user,now),
    reviewDigest:user.role==='owner'&&unresolved&&shift?.reviewDigest&&now-shift.reviewDigest.at<REVIEW_INTERVAL?shift.reviewDigest:null,
    livePositions:office(user)?Object.fromEntries(Object.entries(state.livePositions||{})
      .filter(([id,fix])=>now-fix.at<LIVE_FIX_EXPIRY&&state.users.some(person=>person.id===id&&person.active&&person.role==='driver'))
      .map(([id,{tab,...fix}])=>[id,{...fix,fresh:fix.sharing&&Boolean(currentShift(state,id))&&now-fix.at<LIVE_FIX_AGE}])):{},
    incidents:(state.incidents||[]).filter(item=>office(user)||item.driver===user.id).slice(0,100),
    audit:user.role==='owner'?(state.audit||[]).slice(0,100):[]
  };
}

