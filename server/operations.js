import {allowedJob,office,requireThat,text,editJob,logEvent,mayManage} from './domain.js';
import {payView,payDay} from './pay.js';

const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const normalizedPlate=p=>String(p||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function cash(value){
  requireThat(/^\d{1,7}(\.\d{1,2})?$/.test(String(value)),'Enter a positive amount in pounds.');
  return Math.round(Number(value)*100);
}
function demand(value,max=120){
  const result=text(value,max);
  requireThat(result,'Please complete the required fields.');
  return result;
}
const areas=['Front','Rear','Left front','Left rear','Right front','Right rear','Roof','Interior','Wheels','Glass'];
export function inspectFields(input){
  const zone=text(input.zone,25);
  requireThat(!zone||areas.includes(zone),'Choose a vehicle area.');
  return zone;
}
export function inspectRecord(input){
  const signature=text(input.signature,30000);
  requireThat(!signature||/^M[\d ,ML.]+$/.test(signature),'Please redraw the signature.');
  const damage=input.damage??[];
  requireThat(Array.isArray(damage)&&damage.length<=40,'Choose up to 40 damage items.');
  const fields={};
  for(const [key,limit] of [['fuel',100],['battery',100],['keys',20]]){
    if(input[key]!=null&&input[key]!==''){
      requireThat(/^\d+$/.test(String(input[key]))&&Number(input[key])<=limit,'Check the vehicle counts.');
      fields[key]=Number(input[key]);
    }
  }
  if(input.tyres||input.lights||input.equipment||signature||damage.length||Object.keys(fields).length){
    return {inspection:{...fields,signature,tyres:text(input.tyres),lights:text(input.lights),equipment:text(input.equipment,300),
      damage:damage.map(item=>{
        requireThat(inspectFields(item)&&['Minor','Moderate','Major'].includes(item.severity),'Select area and severity.');
        return {zone:item.zone,severity:item.severity,note:demand(item.note,220)};
      })}};
  }
  return {};
}
export function checkDuplicate(state,input){
  if(!input.workDate)return;
  requireThat(validDay(input.workDate),'Choose a real date.');
  const match=state.jobs.find(j=>j.id!==input.id&&j.workDate===input.workDate&&normalizedPlate(j.plate)===normalizedPlate(input.plate)&&j.pick===input.pick);
  requireThat(!match,'Registration already scheduled for this time on '+(match?.id||'another job')+'. Check the original first.',409);
}
export function deskView(state,user,now=Date.now()){
  const isOwner=user.role==='owner',staff=office(user),ops=state.desk||{};
  const visible=entries=>(entries||[]).filter(x=>staff||x.actor===user.id);
  const lines=[];
  for(const driver of state.users.filter(x=>x.role==='driver'&&(isOwner||x.id===user.id))){
    for(const line of payView(state,driver,{},now).deliveries){
      if(!isOwner&&!state.jobs.some(j=>j.id===line.id&&j.driver===user.id))continue;
      lines.push({id:line.id,driver:driver.id,day:line.day,miles:line.miles,pay:line.pence});
    }
  }
  return {lines,expenses:visible(ops.expenses).map(({receipt,...x})=>({...x,hasReceipt:!!receipt})),
    invoices:isOwner?ops.invoices||[]:[],paid:(ops.paid||[]).filter(p=>isOwner||p.actor===user.id),
    leave:visible(ops.leave),documents:visible(ops.documents),sites:ops.sites||[],book:staff?ops.book||[]:[],
    bases:Object.fromEntries(Object.entries(ops.bases||{}).filter(([id])=>staff||id===user.id)),
    prefs:ops.prefs?.[user.id]||{},brand:ops.brand||'Relay Dispatch',
    shares:staff?Object.entries(ops.shares||{}).map(([job,x])=>({job,until:x.until,channel:x.channel,status:x.status})):[],
    plans:(ops.plans||[]).filter(p=>state.jobs.some(j=>j.id===p.job&&(staff||j.driver===user.id)&&p.revision===(j.detailsRevision||0))),
    updates:(ops.updates||[]).filter(x=>staff||x.actor===user.id).slice(0,160)};
}
export function deskAction(state,user,input,now=Date.now()){
  const ops=state.desk??={},actor=user.id,staff=office(user),owner=user.role==='owner';
  const only=(ok)=>requireThat(ok,'You cannot make this change.',403);
  const id=input.id,action=input.action.slice(5);
  const record=(label,target='',who=actor)=>{
    logEvent(state,user,label,target,now,{targetId:who});
    const updates=ops.updates??=[];
    updates.unshift({at:now,label,target,actor:who});
    if(updates.length>500)updates.pop();
  };
  const member=state.users.find(x=>x.id===input.member&&x.active);
  const list=key=>ops[key]??=[];
  const add=(key,item)=>list(key).unshift({...item,uid:crypto.randomUUID(),at:now});
  const item=key=>{const found=list(key).find(x=>x.uid===id);requireThat(found,'Record unavailable.',404);return found};
  switch(action){
    case 'prefs':{
      (ops.prefs??={})[actor]={theme:['light','dark'].includes(input.theme)?input.theme:'auto',hidden:['numbers','plan','alerts','money'].filter(x=>input[x]==='on')};
      return;
    }
    case 'book':
      only(staff);
      add('book',{label:demand(input.label),town:demand(input.town),address:demand(input.address,500),contact:text(input.contact)});
      record('Saved address',input.label);return;
    case 'site':
      only(owner);add('sites',{label:demand(input.label),address:demand(input.address,500)});record('Added office',input.label);return;
    case 'brand':
      only(owner);ops.brand=demand(input.brand,80);record('Changed report branding');return;
    case 'base':
      only(staff&&member&&list('sites').some(x=>x.uid===input.base));
      (ops.bases??={})[member.id]=input.base;record('Updated office location',member.name,member.id);return;
    case 'import':{
      only(staff);
      requireThat(Array.isArray(input.rows)&&input.rows.length>0&&input.rows.length<=100,'Import between 1 and 100 jobs.');
      const copy=structuredClone(state),recipients=new Set();
      for(const [i,row] of input.rows.entries()){
        try{
          requireThat(row&&!row.id&&validDay(row.workDate),'Check the date and fields.');
          checkDuplicate(copy,row);
          const notice=editJob(copy,user,row,now);
          notice.recipients.forEach(id=>recipients.add(id));
        }catch(e){requireThat(false,'Row '+(i+2)+' — '+e.message)}
      }
      Object.assign(state,copy);
      return {kind:'delivery',recipients:[...recipients]};
    }
    case 'leave':{
      requireThat(validDay(input.start)&&validDay(input.end)&&input.end>=input.start,'Check both dates.');
      requireThat(['Holiday','Unavailable','Available'].includes(input.kind),'Select availability.');
      add('leave',{actor,start:input.start,end:input.end,kind:input.kind,status:input.kind==='Holiday'?'Pending':'Recorded'});
      record('Availability recorded',input.start);return;
    }
    case 'document':
      only(member&&(staff||member.id===actor));
      requireThat(validDay(input.end),'Choose an expiry date.');
      add('documents',{actor:member.id,label:demand(input.label),end:input.end});
      record('Recorded document expiry',input.label,member.id);return;
    case 'archive':{
      const key=input.key;requireThat(['leave','documents','book','sites'].includes(key),'Check record.');
      const entry=item(key);
      only(key==='sites'?owner:key==='book'?staff:key==='documents'?staff:staff||entry.actor===actor);
      if(key==='sites')requireThat(!Object.values(ops.bases||{}).includes(id),'Move staff to another office first.');
      ops[key]=list(key).filter(x=>x!==entry);record('Archived '+key,id,entry.actor||actor);return;
    }
    case 'review':{
      only(staff);
      const key=input.key;
      requireThat(['expenses','leave'].includes(key)&&['Approved','Declined'].includes(input.status),'Check decision.');
      const row=item(key);
      only(row.actor!==actor);
      requireThat(row.status==='Pending','This decision is already saved.',409);
      Object.assign(row,{status:input.status,by:user.name,note:text(input.note,250)});
      record((key==='leave'?'Leave':'Expense')+' '+input.status.toLowerCase(),row.job||row.start,row.actor);return;
    }
    case 'expense':{
      const job=allowedJob(state,user,id);
      only(!staff);
      const receipt=text(input.receipt,4200000);
      requireThat(!receipt||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(receipt),'Choose a receipt image.');
      const pence=cash(input.amount);requireThat(pence>0,'Enter a cost above zero.');
      add('expenses',{job:id,actor,kind:demand(input.kind,40),pence,details:text(input.details,300),receipt,status:'Pending'});
      record('Expense submitted',job.id);return;
    }
    case 'invoice':{
      only(owner);const job=allowedJob(state,user,id);
      requireThat(job.step===4&&!list('invoices').some(x=>x.job===id),'Only completed, uninvoiced jobs may be billed.',409);
      requireThat(validDay(input.due),'Choose a payment due date.');
      add('invoices',{job:id,client:job.client,plate:job.plate,route:job.from+' → '+job.to,ref:'INV-'+(1001+ops.invoices.length),pence:cash(input.amount),due:input.due,status:'Issued',note:text(input.note,500)});
      record('Invoice created',id);return;
    }
    case 'settle':{
      only(owner);const row=item('invoices');requireThat(row.status==='Issued','Invoice already paid.',409);
      row.status='Paid';row.paidAt=now;record('Invoice marked paid',row.job);return;
    }
    case 'remit':{
      only(owner);const job=allowedJob(state,user,id);
      const driver=state.users.find(d=>d.id===input.member&&d.role==='driver');
      requireThat(job.step===4&&driver&&payView(state,driver).deliveries.some(x=>x.id===id),'Check the driver and delivery.',409);
      add('paid',{job:id,actor:driver.id,pence:cash(input.amount),reference:demand(input.reference)});
      record('Recorded driver payment',id,driver.id);return;
    }
    case 'plan':{
      only(staff);const j=allowedJob(state,user,id);
      requireThat(Number(input.revision)===(j.detailsRevision||0)&&j.step<4,'This job changed. Reopen the planner.',409);
      const total=Number(input.minutes);
      requireThat(Number.isInteger(total)&&total>0&&total<=1440,'Enter 1 to 1440 minutes.');
      ops.plans=list('plans').filter(p=>p.job!==id);
      add('plans',{job:id,revision:j.detailsRevision||0,minutes:total,fare:cash(input.fare||'0'),mode:demand(input.mode,60),note:text(input.note,300)});
      record('Updated onward journey',id,j.driver);return;
    }
    default:requireThat(false,'Unknown workspace action.',404);
  }
}
