import { requireThat, stages } from './domain.js';
import { payView } from './pay.js';

export const activityTypes={
  'signed-in':'Signed in',
  'clocked-on':'Clocked on',
  'clocked-off':'Clocked off',
  'signed-out':'Signed out'
};
export const activityPageSize=30;
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short'});
export const activityDay=at=>dayFormat.format(at);

function knownDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const time=Date.parse(value);
  return Number.isFinite(time)&&new Date(time).toISOString().startsWith(value);
}

export function activityFilters(params){
  const kind=params.get('kind')||'',staff=params.get('staff')||'';
  const from=params.get('from')||'',to=params.get('to')||'';
  const before=Number(params.get('before')||0);
  requireThat(!kind||kind==='other'||Object.hasOwn(activityTypes,kind),'Choose a valid activity type.');
  requireThat((!from||knownDate(from))&&(!to||knownDate(to)),'Choose valid activity dates.');
  requireThat(!from||!to||from<=to,'The end date must be on or after the start date.');
  requireThat(Number.isSafeInteger(before)&&before>=0,'Invalid activity page.');
  return {kind,staff,from,to,before,includeHidden:params.get('hidden')==='1'};
}

// Old records only stored names. An ambiguous name stays visible in the all-staff view.
export function identifyActivity(users,item){
  if(item.actorId!==undefined)return item;
  const matches=users.filter(person=>person.name===item.user);
  const staffEvents=['Created staff account','Edited staff account','Saved staff account','Disabled staff access'];
  const targets=staffEvents.includes(item.event)?users.filter(person=>person.name===item.subject):[];
  return {...item,actorId:matches.length===1?matches[0].id:'',...(targets.length===1?{targetId:targets[0].id}:{})};
}

export function activityBatch(rows){
  const items=rows.slice(0,activityPageSize);
  return {items,nextBefore:rows.length>activityPageSize?items.at(-1).id:0};
}

export function activityAccount(state,actor,id){
  requireThat(actor.role==='owner','Owner access required.',403);
  const person=state.users.find(member=>member.id===id);
  requireThat(person,'Staff account unavailable.',404);
  return person;
}

export function staffRecords(state,member,activity,lastSeen=null,now=Date.now()){
  const {id,name,login,role,active,activityHidden,available,override}=member;
  const workFlags=(state.workFlags||[]).filter(flag=>flag.worker===id);
  const incidents=(state.incidents||[]).filter(incident=>incident.driver===id);
  const ownMessages=Object.entries(state.threads).flatMap(([jobId,thread])=>thread.messages.flatMap(message=>{
    const actorId=message.actorId??identifyActivity(state.users,{user:message.name}).actorId;
    return message.side!=='assistant'&&actorId===id?[{jobId,...message}]:[];
  }));
  const reviewDiscussions=Object.values(state.reviewConversations||{}).flatMap(discussion=>{
    const ownCase=discussion.item.staffId===id;
    const involved=ownCase||discussion.messages.some(message=>message.actorId===id)||discussion.decision?.actorId===id||discussion.pastDecisions?.some(decision=>decision.actorId===id);
    if(!involved)return [];
    const messages=discussion.messages;
    const decisions=[...(discussion.pastDecisions||[]),discussion.decision].filter(Boolean);
    return messages.length||decisions.length?[{id:discussion.item.id,jobId:discussion.item.jobId,messages,decisions}]:[];
  });
  const jobIds=new Set([
    ...activity.map(event=>event.subject),...workFlags.map(flag=>flag.jobId),
    ...incidents.map(incident=>incident.jobId),...ownMessages.map(message=>message.jobId),...reviewDiscussions.map(discussion=>discussion.jobId)
  ]);
  const relevantJob=job=>job.driver===id||job.completion?.driver===id||job.assignments?.some(entry=>entry.driver===id)||jobIds.has(job.id);
  const supportThreads=Object.entries(state.threads).flatMap(([jobId,thread])=>{
    const job=state.jobs.find(candidate=>candidate.id===jobId);
    return thread.messages.length&&(thread.owner===id||job&&relevantJob(job))?
      [{jobId,vehicle:job?.car,status:thread.status,messages:thread.messages}]:[];
  });
  const photos=[];
  const jobs=state.jobs.filter(relevantJob).map(job=>{
    // The original driver is certain for a job whose assignment was never edited.
    const soleOriginalDriver=job.driver===id&&(job.detailsRevision||0)<=1;
    for(const {data,...photo} of job.photos){
      if(photo.actorId===id||(!photo.actorId&&soleOriginalDriver))photos.push({jobId:job.id,...photo});
    }
    let deliveryRoute;
    if(job.trip){
      const points=job.trip.points.filter(point=>point.driverId===id||(!point.driverId&&soleOriginalDriver));
      if(points.length){
        const completeRoute=points.length===job.trip.points.length;
        const metres=completeRoute?job.trip.metres:points.reduce((total,point)=>total+(point.legMetres||0),0);
        deliveryRoute={startedAt:points[0].at,lastRecordedAt:points.at(-1).at,includesAllSavedPoints:completeRoute,
          metres,miles:metres/1609.344,points:points.map(({lat,lon,accuracy,at,segment})=>({lat,lon,accuracy,at,segment}))};
      }
    }
    return {id:job.id,vehicle:job.car,registration:job.plate,collectionTown:job.from,deliveryTown:job.to,
      scheduledDate:job.workDate,collectionTime:job.pick,deliveryTime:job.due,jobStatus:stages[job.step],currentlyAssigned:job.driver===id,
      client:job.client,clientContact:job.clientContact,collectionAddress:job.collectionAddress,deliveryAddress:job.deliveryAddress,
      collectionContact:job.collectionContact,deliveryContact:job.deliveryContact,notes:job.notes,completion:job.completion,
      assignments:(job.assignments||[]).filter(entry=>entry.driver===id),deliveryRoute,
      issueHistory:(job.attentionHistory||[]).filter(entry=>entry.actorId===id)};
  });
  return {
    schemaVersion:1,exportedAt:new Date(now).toISOString(),timeZone:'Europe/London',eventTimestamps:'Unix milliseconds',
    account:{id,name,username:login,role,accessEnabled:active,hiddenFromActivity:activityHidden===true,availableForSupport:available===true,lastSeen,pickupOverride:override},
    activity,shifts:(state.shifts||[]).filter(shift=>shift.user===id),workFlags,jobs,incidents,
    jobUpdates:state.jobUpdates?.[id]||[],supportMessages:ownMessages,supportThreads,reviewDiscussions,photos,pay:payView(state,member,{},now)
  };
}
