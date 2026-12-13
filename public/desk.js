export function createDesk(ctx){
  const {esc:e,button:b,form,field,area,hide,show,closeModal,modal,notify,api,act,setPage,refresh,glyph,photoUrl,jobById,get,jobDate,boardDate,dayLabel,name,owner,inOffice,when,date,jobDetail,edit,routeSummary,proofCard,fileURL}=ctx;
  let tab='today',answer='',resultTitle='',drag='',pending=[],filter='',drafts={},activeUser='',syncing=false,focusDay='',planDriver='',liveETAs={},draftVersion=0;
  const data=()=>get().data,desk=()=>data().desk,me=()=>data().user.id,jobs=()=>data().jobs;
  const money=v=>v==null?'Pending':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(v/100);
  const sum=(rows,key)=>rows.reduce((n,x)=>n+(x[key]||0),0);
  const plus=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
  const clock=t=>Math.floor(((t%1440)+1440)%1440/60).toString().padStart(2,'0')+':'+String(((t%60)+60)%60).padStart(2,'0');
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const cmp=(a,b)=>boardDate(a).localeCompare(boardDate(b))||a.pick.localeCompare(b.pick);
  const active=()=>jobs().filter(x=>x.step<4).sort((a,b)=>Number(b.step>0)-Number(a.step>0)||cmp(a,b));
  const driverList=()=>data().people.filter(x=>x.active&&x.role==='driver');
  const upcoming=()=>desk().documents.filter(x=>x.end<=plus(jobDate(),30));
  const item=(title,desc='',actions='',extra='')=>'<div class="dk-item '+extra+'"><div><strong>'+e(title)+'</strong><small>'+e(desc)+'</small></div><div class="dk-actions">'+actions+'</div></div>';
  const pane=(title,body,controls='')=>'<section class="panel dk-panel"><header><h2>'+e(title)+'</h2>'+controls+'</header>'+body+'</section>';
  const empty=label=>'<p class="dk-empty">'+e(label)+'</p>';
  const btn=(label,action,id='',kind='soft')=>b(label,'dk-'+action,id,kind);
  const select=(label,key,options,chosen='',attrs='')=>'<label>'+e(label)+'<select required name="'+key+'" '+attrs+'>'+options.map(o=>{const [v,t]=Array.isArray(o)?o:[o,o];return '<option value="'+e(v)+'"'+(v===chosen?' selected':'')+'>'+e(t)+'</option>'}).join('')+'</select></label>';
  const amount=(title,key='amount',v='')=>field(title,key,v,'required type="number" min="0" max="9999999" step="0.01"');
  const day=(title,key,v=jobDate())=>field(title,key,v,'required type="date"');
  const dialog=(type,title,body,submit='Save',id='')=>show('dk-'+type,id,title,form('dk-'+type,body,submit));
  const external=(url,title)=>'<a class="soft action-link" rel="noopener noreferrer" target="_blank" href="'+e(url)+'">'+e(title)+'</a>';
  const mapLink=(from,to,mode)=>external('https://www.google.com/maps/dir/?api=1&'+new URLSearchParams({...(from?{origin:from}:{}),destination:to,travelmode:mode}),({transit:'Public transport',walking:'Walk',driving:'Drive'})[mode]);
  const dateTime=at=>date.format(new Date(at));
  const unavail=(id,d)=>desk().leave.find(l=>l.actor===id&&l.start<=d&&l.end>=d&&l.kind!=='Available'&&['Approved','Recorded'].includes(l.status));
  function tripBefore(j,id=j.driver){
    return jobs().filter(x=>x.id!==j.id&&x.driver===id&&boardDate(x)===boardDate(j)&&x.pick<j.pick).sort(cmp).at(-1);
  }
  function risk(j,id=j.driver){
    const d=boardDate(j),blocked=unavail(id,d);
    if(j.step===4)return '';
    if(blocked)return blocked.kind;
    const overlap=jobs().find(x=>x.id!==j.id&&x.driver===id&&x.step<4&&boardDate(x)===d&&x.pick<j.due&&x.due>j.pick);
    if(overlap)return 'Overlaps '+overlap.id;
    const prev=tripBefore(j,id),plan=id===j.driver&&desk().plans.find(x=>x.job===j.id);
    const forecast=prev&&data().eta?.[prev.id];
    const wait=forecast&&forecast.step>=2?Math.max(0,forecast.late):0;
    const extra=prev?minutes(prev.due)+wait+(plan?.minutes||0)-minutes(j.pick):0;
    if(extra>0)return 'Connection short by '+extra+' min';
    const eta=data().eta?.[j.id]||liveETAs[j.id];
    if(eta&&eta.at>Date.now()-600000&&eta.late>0)return 'Estimated '+eta.late+' min late';
    const next=j.step>=2?j.due:j.pick;
    if(d&&d+' '+next<jobDate()+' '+when.format(Date.now()))return (j.step>=2?'Delivery':'Collection')+' time passed';
    if(j.check==='Delayed'||j.issue||j.warning)return 'Office review';
    return '';
  }
  function rank(j){
    return driverList().map(driver=>{
      const prev=tripBefore(j,driver.id),count=jobs().filter(x=>x.id!==j.id&&x.driver===driver.id&&x.step<4&&boardDate(x)===boardDate(j)).length;
      const block=risk(j,driver.id);
      const conflict=/^Overlaps|Holiday|Unavailable|Connection short/.test(block);
      const same=prev?.to.toLowerCase()===j.from.toLowerCase();
      const score=(conflict?-100:0)+(same?15:0)+(driver.clockedOn?4:0)-count;
      return {driver,score,conflict,desc:[conflict?block:'No recorded clash',prev?'from '+prev.to+' at '+prev.due:'start location unconfirmed',driver.clockedOn?'on shift':'off shift',count+' other jobs'].join(' · ')};
    }).sort((a,b)=>b.score-a.score);
  }
  function ledger(){
    return desk().lines.map(x=>{
      const approved=desk().expenses.filter(y=>y.job===x.id&&y.status==='Approved');
      const paid=desk().paid.filter(y=>y.actor===x.driver&&y.job===x.id);
      const invoice=desk().invoices.find(y=>y.job===x.id);
      const spent=sum(approved,'pence'),cost=x.pay==null?null:x.pay+spent;
      const owing=x.pay==null?null:x.pay+sum(approved.filter(y=>y.actor===x.driver),'pence')-sum(paid,'pence');
      return {...x,invoice,paid,spent,cost,owing,net:invoice&&cost!=null?invoice.pence-cost:null};
    });
  }
  function alerts(){
    const rows=[];
    for(const j of active()){
      const why=risk(j);
      if(why)rows.push([j.id+' · '+j.car,why,btn('Review','journey',j.id)]);
    }
    for(const x of upcoming())rows.push([x.label,name(x.actor)+' · '+(x.end<jobDate()?'Expired ':'Expires ')+dayLabel(x.end),btn('View','tab','team')]);
    if(inOffice()){
      for(const x of data().incidents||[])if(x.status!=='resolved')rows.unshift([x.kind,name(x.driver)+' · '+x.status,b('Open','page','live')]);
      for(const x of desk().expenses.filter(x=>x.status==='Pending'))rows.push(['Expense awaiting review',name(x.actor)+' · '+money(x.pence),btn('Review','tab','money')]);
      for(const x of desk().leave.filter(x=>x.status==='Pending'))rows.push(['Leave request',name(x.actor)+' · '+dayLabel(x.start),btn('Review','tab','team')]);
      if(owner())for(const x of desk().invoices.filter(x=>x.status!=='Paid'&&x.due<jobDate()))rows.push([x.ref+' overdue',x.client+' · '+money(x.pence),btn('View','invoice',x.uid)]);
    }
    return rows;
  }
  function respond(question){
    const q=question.toLowerCase(),list=active(),next=list[0],lines=ledger();
    const ref=q.match(/\b(?:rl[- ]?)?(\d{4,})\b/);
    const j=ref?jobById('RL-'+ref[1]):next;
    if(ref&&!j)return 'No matching job in your workspace.';
    if(/cost|money|invoice|paid|earn|profit|expense|pay|owed/.test(q)){
      if(!owner()&&inOffice())return 'Use Costs to check receipts. Company totals are restricted to the owner.';
      const match=lines.filter(x=>!ref||x.id===j.id);
      return (owner()?'Contribution before overheads for '+match.filter(x=>x.net!=null).length+(match.filter(x=>x.net!=null).length===1?' priced job is ':' priced jobs is ')+money(sum(match,'net'))+'. ':'')+
        'Recorded delivery pay is '+money(sum(match,'pay'))+'. '+match.filter(x=>x.pay==null).length+' deliveries need a rate or mileage. '+money(sum(match,'spent'))+' in approved expenses. '+money(sum(match.filter(x=>x.owing>0),'owing'))+' remains unmatched.';
    }
    if(/late|issue|risk|attention|delay|problem|alert|expir/.test(q))return alerts().map(x=>x[0]+' — '+x[1]).join('\n')||'No current warnings. Check travel times before dispatch.';
    if(!j)return 'No open deliveries. Check the schedule for completed jobs.';
    if(/photo|damage|proof|check|handover|missing/.test(q))return j.id+' · '+['Collection','Delivery'].map(stage=>{
      const r=j.handovers?.[stage]?.at(-1);
      return stage+' — '+j.photos.filter(x=>x.stage===stage).length+' photos, '+(r?r.inspection?.signature?'signature saved':'named confirmation only':'no confirmation');
    }).join('\n');
    if(inOffice()&&/assign|who|driver|best/.test(q)){
      const candidate=ref?j:list.find(x=>x.step===0);
      if(!candidate)return 'There are no unstarted deliveries to assign.';
      const choice=rank(candidate).find(x=>!x.conflict);
      return choice?'For '+candidate.id+', check '+choice.driver.name+' first. '+choice.desc+'. Confirm travel time and availability before assigning.':'No clear slot. Review the schedule.';
    }
    if(/travel|bus|train|connection|onward/.test(q)){
      return list.map(x=>{const prev=tripBefore(x),plan=desk().plans.find(y=>y.job===x.id);return prev?prev.to+' → '+x.from+' · '+(minutes(x.pick)-minutes(prev.due))+' min available. '+(plan?plan.mode+' · '+plan.minutes+' min, '+money(plan.fare):'Check connecting services.'):''}).filter(Boolean).join('\n')||'No same-day connections found. Open Journeys for onward travel.';
    }
    if(ref||/next|today|job|deliver|collect|schedule|brief|start|where/.test(q))return (ref?[j]:list.slice(0,6)).map(x=>x.id+' · '+x.car+' · '+x.plate+'\n'+x.from+' '+x.pick+' → '+x.to+' '+x.due+' · '+(risk(x)||'Scheduled')).join('\n\n');
    const found=jobs().filter(x=>[x.plate,x.car,x.client,x.to,x.from,name(x.driver)].some(t=>t?.toLowerCase().includes(q)));
    return found.map(x=>x.id+' · '+x.car+' · '+x.from+' → '+x.to).join('\n')||'Try “What is at risk?”, “Check proof RL-1042” or “What is my next job?”. For a broader question use the optional AI connection.';
  }
  function today(){
    const list=active(),first=list[0],warnings=alerts(),lines=ledger();
    const hidden=desk().prefs.hidden||[],d=jobDate(),local=jobs().filter(j=>boardDate(j)===d);
    const metrics=[['Due today',local.length],['Delivered',local.filter(j=>j.step===4).length],['In transit',local.filter(j=>j.step===3).length],['Needs review',warnings.length]];
    const completed=jobs().filter(j=>j.step===4&&j.completion?.at&&j.workDate);
    const onTime=completed.filter(j=>jobDateFor(j.completion.at)+' '+when.format(j.completion.at)<=j.workDate+' '+j.due).length;
    if(owner())metrics.push(['On shift',driverList().filter(x=>x.clockedOn).length],['On time',completed.length?Math.round(onTime/completed.length*100)+'%':'—'],['At risk',list.filter(x=>risk(x)).length],['Incidents',(data().incidents||[]).filter(x=>x.status!=='resolved').length]);
    const qs=inOffice()?['What is at risk?','Who can take the next job?','Show connections',...(owner()?['Show profit']:[])]:['My next job','Check handover','Onward travel','My pay'];
    const brief=inOffice()?warnings.length?warnings.length+(warnings.length===1?' item to check':' items to check'):'Your schedule is clear of flagged issues':first?first.car+' · '+first.plate:'No open jobs';
    return '<section class="dk-hero"><div class="dk-title">'+glyph('assist')+' Relay assistant</div><h2>'+e(brief)+'</h2><p>'+e(inOffice()?(warnings[0]?.slice(0,2).join(' · ')||'Check your next collections and driver availability.'):first?(first.step>=2?'Deliver to '+first.to+' by '+first.due:'Collect in '+first.from+' at '+first.pick)+' · '+first.id:'Check in with dispatch when parked.')+'</p>'+
      '<form data-ask><input name="question" aria-label="Ask Relay" maxlength="600" placeholder="Ask about your jobs…" required><button type="submit">Ask Relay</button></form>'+
      '<div class="dk-chips">'+qs.map(q=>btn(q,'ask',q)).join('')+'</div><small>Local answers from your records. '+(data().features.ai?'AI analysis is optional.':'No external AI connected.')+'</small>'+
      (data().features.ai?btn('Ask connected AI','ai'):'')+'</section>'+
      (answer?'<section class="panel dk-answer" aria-live="polite">'+btn('Clear','clear')+'<strong>'+e(resultTitle)+'</strong><p>'+e(answer)+'</p></section>':'')+
      (!hidden.includes('numbers')?'<div class="dk-metrics">'+metrics.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>':'')+
      '<div class="dk-cols">'+(!hidden.includes('plan')?pane('Next movements',list.slice(0,5).map(x=>item(x.from+' → '+x.to,x.pick+' – '+x.due+' · '+x.plate+' · '+name(x.driver),btn('Open','journey',x.id))).join('')||empty('No scheduled moves.'),btn('Plan day','tab','journeys')):'')+
      (!hidden.includes('alerts')?pane('Needs attention',warnings.slice(0,5).map(x=>item(...x)).join('')||empty('No active warnings.'),btn('All alerts','tab','alerts')):'')+'</div>'+
      (owner()&&!hidden.includes('money')?pane('Business overview',item('Invoiced '+money(sum(desk().invoices,'pence')),'All records · '+money(sum(desk().invoices.filter(x=>x.status==='Issued'),'pence'))+' unpaid',btn('Accounts','tab','money'))+item('Contribution '+money(lines.some(x=>x.net!=null)?sum(lines,'net'):null),lines.filter(x=>x.net!=null).length+' priced · excludes overheads and unapproved costs')):'');
  }

  function journeys(){
    const d=focusDay||jobDate(),dayJobs=jobs().filter(j=>boardDate(j)===d).sort(cmp);
    const drivers=driverList().filter(p=>!planDriver||p.id===planDriver);
    return '<div class="dk-bar">'+day('Schedule','focus',d)+select('Driver','driverScope',[['','All drivers'],...driverList().map(x=>[x.id,x.name])],planDriver)+
      (inOffice()?btn('Import jobs','import')+b('New job','edit','','primary'):'')+'</div>'+
      (inOffice()?empty('Drag assigned vehicles to another driver, or open a journey to compare available drivers. Changes require confirmation.'):'')+
      drivers.map(p=>pane(p.name, '<div class="dk-lane" data-lane="'+e(p.id)+'">'+
        (dayJobs.filter(j=>j.driver===p.id).map(j=>{
          const prev=tripBefore(j),plan=desk().plans.find(x=>x.job===j.id);
          return (prev?'<div class="dk-connect">'+glyph('route')+'<span>'+e(prev.to+' → '+j.from)+' · '+(minutes(j.pick)-minutes(prev.due))+' min gap'+e(plan?' · '+plan.mode+' '+plan.minutes+' min · '+money(plan.fare):' · travel unchecked')+'</span></div>':'')+
            '<div class="dk-move" data-move="'+e(j.id)+'" draggable="'+(inOffice()&&j.step===0)+'">'+item(j.pick+' – '+j.due+'   '+j.from+' → '+j.to,j.car+' · '+j.plate+' · '+(j.step===4?'Delivered':risk(j)||j.id),btn('Plan','journey',j.id)+b('Job','detail',j.id),risk(j)?'dk-warning':'')+'</div>';
        }).join('')||empty('No deliveries booked.'))+'</div>',e(unavail(p.id,d)?.kind|| (p.clockedOn?'On shift':'Off shift')))).join('')+
        (inOffice()?'':pane('Journey home',form('dk-home',field('Destination town or station','to')+field('From','from',dayJobs.at(-1)?.deliveryAddress?.replace(/\n/g,', ')||''),'Find connections')));
  }
  function journey(j){
    const prev=tripBefore(j),plan=desk().plans.find(x=>x.job===j.id);
    const d=boardDate(j),last=prev?.deliveryAddress;
    const next=j.step<2?j.collectionAddress:j.deliveryAddress;
    const r=data().eta?.[j.id]||liveETAs[j.id];
    const eta=r&&Date.now()-r.at<600000?' · ETA '+(r.time||when.format(r.arrival)):'';
    const rankOptions=inOffice()&&j.step===0?pane('Suggested drivers',(data().features.routes?btn('Compare travel costs','optimise',j.id):'')+empty('Based on recorded clashes, previous town, shift and workload. Check travel time before changing driver.')+
      rank(j).map(x=>item(x.driver.name,x.desc,x.driver.id===j.driver?'Assigned':btn('Review change','assign',j.id+'|'+x.driver.id),x.conflict?'dk-warning':'')).join('')):'';
    const transfer=prev?pane('Between jobs',item(prev.to+' → '+j.from,prev.due+' → '+j.pick+' · '+(minutes(j.pick)-minutes(prev.due))+' min gap')+
      '<div class="dk-bar">'+mapLink(last,j.collectionAddress,'transit')+mapLink(last,j.collectionAddress,'walking')+(data().features.routes?btn('Get transit times','transit',j.id):'')+'</div>'+
      (plan?item(plan.mode,plan.minutes+' min · '+money(plan.fare)+' · '+plan.note):'')+
      (inOffice()&&j.step<4?'<details><summary>Set travel allowance</summary>'+form('dk-plan',hide('id',j.id)+hide('revision',j.detailsRevision||0)+field('Travel method','mode',plan?.mode||'Train and walk')+field('Minutes including walking and changes','minutes',plan?.minutes||'','type="number" min="1" max="1440" required')+amount('Estimated fare (£)','fare',(plan?.fare||0)/100)+area('Connection details','note',plan?.note||'',300),'Save connection')+'</details>':'') ):'';
    show('dk-journey',j.id,j.id+' · '+j.plate,'<div class="dk-stack">'+pane(j.from+' → '+j.to,item(dayLabel(d)+' · '+j.pick+' – '+j.due+eta,risk(j)||name(j.driver),b('Job details','detail',j.id))+
      '<div class="dk-bar">'+mapLink('',next,'driving')+mapLink('',next,'transit')+(j.step<4&&data().features.routes?btn('Traffic estimate','traffic',j.id):'')+(inOffice()?btn('Customer updates','share',j.id):btn('Add expense','expense',j.id))+'</div>')+transfer+rankOptions+'</div>');
  }
  function costs(){
    const d=desk(),lines=ledger();
    const expenses=pane('Expenses',d.expenses.map(x=>item(x.kind+' · '+money(x.pence),[x.job,name(x.actor),x.status,x.details,x.note].filter(Boolean).join(' · '),
      (x.hasReceipt?btn('Receipt','receipt',x.uid):'')+(inOffice()&&x.status==='Pending'?btn('Review','review','expenses|'+x.uid):''))).join('')||empty('No expenses submitted.'),!inOffice()?btn('Add expense','expense','','primary'):'');
    const pay=owner()||!inOffice()?pane('Payment checks',lines.map(x=>item(x.id+' · '+name(x.driver),
      'Pay '+money(x.pay)+' · Approved costs '+money(x.spent)+' · Recorded payments '+money(sum(x.paid,'pence'))+' · '+(x.owing==null?'Check mileage or rates':x.owing===0?'Matched':x.owing>0?money(x.owing)+' remaining':money(-x.owing)+' over')+(x.paid.length?' · '+x.paid.map(y=>y.reference).join(', '):''),
      owner()?btn('Record payment','remit',x.id):'')).join('')||empty('No completed jobs.'),b('Pay details','page','pay')):'';
    if(!owner())return expenses+pay;
    const sales=pane('Client invoices',jobs().filter(x=>x.step===4).map(j=>{
      const inv=d.invoices.find(x=>x.job===j.id),line=lines.find(x=>x.id===j.id);
      return item(j.client+' · '+j.id,inv?inv.ref+' · '+money(inv.pence)+' · '+inv.status+' · Contribution '+money(line?.net)+(line?.net!=null&&inv.pence?' ('+(100*line.net/inv.pence).toFixed(1)+'%)':''):'Ready for billing',inv?btn('View','invoice',inv.uid):btn('Create invoice','bill',j.id));
    }).join('')||empty('Complete a delivery to create an invoice.'),btn('Export CSV','csv'));
    return sales+expenses+pay+empty('Contribution uses client charges less estimated driver pay and approved expenses. It excludes overheads, tax and pending adjustments. Payment records do not transfer funds.');
  }
  let month='';
  function calendar(){
    const first=month||jobDate().slice(0,7)+'-01';
    const start=plus(first,-((new Date(first).getUTCDay()+6)%7));
    const title=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(first));
    const cells=Array.from({length:42},(_,i)=>{
      const date=plus(start,i);
      const people=data().people.filter(x=>unavail(x.id,date)).length;
      const count=jobs().filter(x=>boardDate(x)===date).length;
      const marker=(people?people+' off':count?count+(count===1?' job':' jobs'):'');
      return '<button type="button" data-action="dk-date" data-id="'+date+'" aria-label="'+e(dayLabel(date)+' · '+count+' jobs · '+people+' off')+'" class="'+(date===jobDate()?'current ':'')+(people?'away ':'')+(date.slice(0,7)!==first.slice(0,7)?'other':'')+'">'+Number(date.slice(-2))+'<small>'+marker+'</small></button>';
    });
    return pane(title,'<div class="dk-calendar">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(t=>'<strong>'+t+'</strong>').join('')+cells.join('')+'</div>','<div>'+btn('Previous','month',plus(first,-1).slice(0,7)+'-01')+btn('Next','month',plus(first,32).slice(0,7)+'-01')+'</div>');
  }
  function availability(){
    const d=desk();
    const leave=pane('Availability & holiday',d.leave.map(x=>item(name(x.actor)+' · '+x.kind,dayLabel(x.start)+' – '+dayLabel(x.end)+' · '+x.status+(x.note?' · '+x.note:''),inOffice()&&x.status==='Pending'&&x.actor!==me()?btn('Review','review','leave|'+x.uid):btn('Remove','archive','leave|'+x.uid))).join('')||empty('No availability changes.'),btn('Add dates','leave'));
    const docs=pane('Document reminders',d.documents.map(x=>item(name(x.actor)+' · '+x.label,'Expires '+dayLabel(x.end),inOffice()?btn('Archive','archive','documents|'+x.uid):'',x.end<=plus(jobDate(),30)?'dk-warning':'')).join('')||empty('Add an expiry date for a licence, insurance or another document.'),btn('Add expiry','document'));
    const sites=pane('Office locations',d.sites.map(x=>item(x.label,x.address+' · '+data().people.filter(p=>d.bases[p.id]===x.uid).map(p=>p.name).join(', '),owner()?btn('Remove','archive','sites|'+x.uid):'')).join('')||empty('No office locations saved.'),owner()?btn('New office','site'):'');
    return calendar()+leave+docs+sites+(inOffice()&&d.sites.length?pane('Staff location',form('dk-base',select('Staff member','member',data().people.filter(x=>x.active).map(x=>[x.id,x.name]))+select('Office','base',d.sites.map(x=>[x.uid,x.label])),'Assign office')):'');
  }
  function tools(){
    const d=desk(),f=data().features;
    return pane('My dashboard',form('dk-prefs',select('Appearance','theme',[['auto','Follow device'],['light','Light'],['dark','Dark']],d.prefs.theme||'auto')+
      [['numbers','Daily counts'],['plan','Next movements'],['alerts','Needs attention'],...(owner()?[['money','Business overview']]:[])].map(([k,t])=>'<label class="choice"><input type="checkbox" name="'+k+'" '+(d.prefs.hidden?.includes(k)?'checked':'')+'>Hide '+t+'</label>').join(''),'Save dashboard'))+
      (inOffice()?pane('Address book',d.book.map(x=>item(x.label,x.town+' · '+x.address,btn('Remove','archive','book|'+x.uid))).join('')||empty('Save repeated collection and delivery locations here.'),btn('Add address','book')):'')+
      (owner()?pane('Company name',form('dk-brand',field('Name on reports and invoices','brand',d.brand),'Save name')):'')+
      pane('Access & devices',data().previewOnly?empty('Sign-in protection, trusted devices, remote sign-out and backups run on the company server. This sample stays in this browser.'):item('Authenticator '+(data().security.factor?'enabled':'off'),'Manage trusted browsers and end sessions.',btn('Manage','security')))+
      pane('Connections',[['routes','Routes and transit'],['ai','AI questions and photo comparison'],...(inOffice()?[['vehicle','Registration lookup'],['messages','Customer messages']]:[]),...(owner()?[['accounting','Accounting']]:[])].map(([k,t])=>item(t,f[k]?'Configured on server':'Disconnected')).join(''))+
      pane('Shortcuts',item('Search workspace','Ctrl or ⌘ + K')+item('Open assistant','Alt + A')+item('Return to jobs','Alt + J'))+
      pane('Saved drafts',Object.keys(drafts).map(key=>item(key,'Saved in this browser',btn('Resume','restore',key)+btn('Discard','drop',key))).join('')||empty('Edits to job, inspection and expense forms are saved while you work.'));
  }
  const tabs=[['today','Briefing'],['journeys','Journeys'],['money','Costs'],['team','Calendar'],['alerts','Alerts'],['tools','Tools']];
  function notifications(){
    const d=desk(),all=[...d.updates,...(data().jobUpdates||[]).map(x=>({at:x.at,label:x.kind,target:x.jobId})),...(data().incidents||[]).map(x=>({at:x.at,label:x.kind,target:x.status}))].sort((a,b)=>b.at-a.at);
    return pane('Live reminders',alerts().map(x=>item(...x)).join('')||empty('Nothing outstanding.'))+
      pane('Notification history','<input type="search" aria-label="Search notifications" data-filter placeholder="Search notifications…">'+all.map(x=>item(x.label,[x.target,dateTime(x.at)].join(' · '),'','dk-filter')).join('')+(all.length?'':empty('New activity will appear here.')));
  }
  function page(){
    return '<div class="dk-stack"><header class="dk-header"><h1>Assistant</h1>'+btn('Search','search')+'</header><div class="dk-tabs">'+tabs.map(([k,t])=>'<button type="button" data-action="dk-tab" data-id="'+k+'" aria-pressed="'+(tab===k)+'">'+t+'</button>').join('')+'</div>'+
      ({today,journeys,money:costs,team:availability,alerts:notifications,tools})[tab]()+'</div>';
  }
  function switchTab(key){
    tab=key;
    if(get().page!=='assist')setPage('assist');
    else{closeModal(false);document.querySelector('#page-content').innerHTML=page();document.querySelector('.dk-header')?.scrollIntoView({block:'start'});}
  }

  const zones=['Front','Rear','Left front','Left rear','Right front','Right rear','Roof','Interior','Wheels','Glass'];
  function inspection(){
    const rects=[[60,4,96,32],[60,239,96,32],[15,45,50,75],[15,140,50,80],[151,45,50,75],[151,140,50,80],[72,105,72,54],[72,164,72,40],[72,208,72,25],[72,56,72,43]];
    return '<details class="dk-inspect" open><summary>Vehicle inspection</summary><div class="two">'+
      field('Fuel %','fuel','','type="number" min="0" max="100"')+field('EV charge %','battery','','type="number" min="0" max="100"')+field('Keys','keys','','type="number" min="0" max="20"')+
      select('Tyres','tyres',['Unchecked','No visible issues','Issue noted'])+select('Warning lights','lights',['Unchecked','None','Present'])+field('Equipment / missing items','equipment','','maxlength="300"')+'</div>'+
      '<p>Select a panel to record damage. Use the same panel for its photo.</p><svg class="dk-car" role="group" aria-label="Select damage area" viewBox="0 0 216 278"><rect x="45" y="10" width="126" height="250" rx="38" fill="#deebe9" stroke="#668881" stroke-width="2"/><path d="M62 57 Q108 41 154 57L142 100H74ZM65 201H151L156 226H60Z" fill="#607b8b"/>'+
      rects.map(([x,y,w,h],i)=>'<g tabindex="0" role="button" aria-label="'+zones[i]+'" data-zone="'+zones[i]+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="8"/><text x="'+(x+w/2)+'" y="'+(y+h/2+4)+'">'+zones[i].replace('Left ','L ').replace('Right ','R ')+'</text></g>').join('')+'</svg>'+
      '<div data-defects></div>'+btn('Add damage','defect')+'</details>';
  }
  const sign=()=>'<label>Signature (optional)<svg class="dk-sign" viewBox="0 0 400 120" aria-label="Draw signature"><path fill="none" stroke="#102e39" stroke-width="2.2" stroke-linecap="round" /></svg></label>'+hide('signature','')+btn('Clear signature','erase');
  function addDefect(z='Front',val={}){
    modal.querySelector('[data-defects]').insertAdjacentHTML('beforeend','<div class="dk-defect">'+select('Area','part',zones,z)+select('Severity','severity',['Minor','Moderate','Major'],val.severity)+field('Damage','defect',val.note||'','required maxlength="220"')+btn('Remove','remove')+'</div>');
    modal.querySelectorAll('[data-zone]').forEach(el=>el.classList.toggle('marked',Array.from(modal.querySelectorAll('[name=part]')).some(p=>p.value===el.dataset.zone)));
  }
  function getDamage(el){
    return Array.from(el.querySelectorAll('.dk-defect')).map(row=>({zone:row.querySelector('[name=part]').value,severity:row.querySelector('[name=severity]').value,note:row.querySelector('[name=defect]').value}));
  }
  function record(r){
    const x=r?.inspection;
    return !x?'':'<div class="dk-proof">'+[...['fuel','battery','keys','lights','tyres','equipment'].filter(k=>x[k]!=null&&x[k]!=='').map(k=>'<p>'+e(k[0].toUpperCase()+k.slice(1)+' · '+x[k]+(['fuel','battery'].includes(k)?'%':''))+'</p>'),
      ...x.damage.map(a=>'<p>'+e(a.zone+' · '+a.severity+' · '+a.note)+'</p>')].join('')+
      (x.signature?'<svg width="190" viewBox="0 0 400 120" aria-label="Handwritten signature"><path d="'+e(x.signature)+'" fill="none" stroke="#123a44" stroke-width="2.5"/></svg>':'')+'</div>';
  }
  function compare(j){
    const photos=j.photos;
    const both=['',...zones].filter(z=>['Collection','Delivery'].every(stage=>photos.some(p=>(p.zone||'')===z&&p.stage===stage)));
    const pickup=j.handovers?.Collection?.at(-1)?.inspection;
    const drop=j.handovers?.Delivery?.at(-1)?.inspection;
    const changed=drop?.damage.filter(x=>!pickup?.damage.some(y=>y.zone===x.zone&&y.note===x.note&&y.severity===x.severity))||[];
    show('dk-compare',j.id,'Evidence · '+j.plate,'<div class="dk-stack">'+empty(changed.length?'Review changed entries on '+changed.map(x=>x.zone).join(', ')+'. A difference in notes does not establish when damage occurred.':'Compare both stages before deciding whether anything changed.')+
      '<div class="dk-pair">'+['Collection','Delivery'].map(stage=>'<div>'+proofCard(j,stage)+'</div>').join('')+'</div>'+
      ['',...zones].filter(z=>photos.some(p=>(p.zone||'')===z)).map(z=>pane(z||'General views','<div class="dk-pair">'+['Collection','Delivery'].map(stage=>'<div><strong>'+stage+'</strong>'+(photos.filter(p=>p.stage===stage&&(p.zone||'')===z).map(p=>'<img alt="'+stage+' '+z+'" src="'+e(photoUrl(p))+'"><small>'+e(dateTime(p.at))+'</small>').join('')||empty('No photo'))+'</div>').join('')+'</div>',both.includes(z)&&data().features.ai?btn('AI review','compare-ai',j.id+'|'+z):'')).join('')+
      (inOffice()?btn('Internal evidence pack','pack',j.id)+b('Handover report','download-handover',j.id):'')+'</div>');
  }
  function printDocument(title,html){
    show('dk-print','',title,'<div class="dk-print"><header><h1>'+e(desk().brand)+'</h1><p>'+e(title)+'</p></header>'+html+'</div>'+btn('Print or save PDF','print','','primary'));
  }
  async function pack(j){
    const trip=j.trip?await api('/api/route/'+j.id):null;
    const exportData={job:j,route:trip,thread:data().threads?.[j.id],reviews:(data().reviews||[]).filter(x=>x.jobId===j.id),updates:desk().updates.filter(x=>x.target===j.id)};
    const photos=await Promise.all(j.photos.map(async p=>{
      let src=photoUrl(p);
      if(!src.startsWith('data:')){const r=await fetch(src);if(!r.ok)throw Error('Could not load all photos.');src=await fileURL(await r.blob())}
      return {...p,data:src};
    }));
    exportData.job={...j,photos};
    if(owner()){
      exportData.history=[];
      let before='';
      do{
        const batch=await api('/api/activity?includeHidden=1&before='+before);
        exportData.history.push(...(batch.rows||batch.items||[]).filter(x=>x.subject===j.id));
        before=batch.nextBefore;
      }while(before);
    }
    if(get().data?.user.role==='driver'||!get().data)return;
    download('Evidence-'+j.id+'.json',JSON.stringify(exportData,null,2),'application/json');
    printDocument('Internal evidence · '+j.id,'<h2>'+e(j.car+' · '+j.plate)+'</h2><p>'+e(j.client)+' · '+e(name(j.driver))+'</p><p>'+e(j.collectionAddress)+' → '+e(j.deliveryAddress)+'</p><p>'+e(dayLabel(boardDate(j))+' · '+j.pick+' – '+j.due)+'</p>'+
      (trip?routeSummary(j)+'<p>'+trip.points.length+' GPS records · '+e(j.trip.gaps||0)+' gaps · detailed data in JSON</p>':'')+
      ['Collection','Delivery'].map(stage=>proofCard(j,stage)+photos.filter(x=>x.stage===stage).map(x=>'<figure><img alt="'+stage+'" src="'+e(x.data)+'"><figcaption>'+e((x.zone||stage)+' · '+dateTime(x.at))+'</figcaption></figure>').join('')).join('')+
      '<h2>Job messages</h2>'+(exportData.thread?.messages||[]).map(x=>'<p>'+e(dateTime(x.at)+' · '+x.name+' · '+x.text)+'</p>').join('')+
      '<h2>Recorded activity</h2>'+(exportData.history||exportData.updates).map(x=>'<p>'+e(dateTime(x.at)+' · '+(x.user||'')+' '+(x.event||x.label))+'</p>').join(''));
  }
  function download(filename,content,type){
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function csvLine(row){
    return row.map(x=>'"'+(/^[\s]*[=+@-]/.test(String(x))?"'":'')+String(x??'').replaceAll('"','""')+'"').join(',');
  }
  const columns=['car','plate','client','driver','workDate','from','collectionAddress','pick','to','deliveryAddress','due','notes'];
  function parseCSV(value){
    const rows=[];let row=[],quoted=false,v='';
    for(let i=0;i<=value.length;i++){
      const c=value[i]??'\n';
      if(c==='"'){
        if(quoted&&value[i+1]==='"'){v+='"';i++}else quoted=!quoted;
      }else if(!quoted&&(c===','||c==='\n')){
        row.push(v.trim());v='';
        if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
      }else v+=c;
    }
    if(quoted||rows.shift()?.join(',')!==columns.join(',')||!rows.length||rows.length>100)throw Error('Use the CSV template with 1–100 jobs.');
    return rows.map((r,i)=>{
      if(r.length!==columns.length)throw Error('Check columns on row '+(i+2));
      const o=Object.fromEntries(columns.map((k,n)=>[k,r[n]]));
      const choices=driverList().filter(x=>[x.id,x.name].includes(o.driver));
      if(choices.length!==1)throw Error('Use the driver ID on row '+(i+2));
      return {...o,driver:choices[0].id};
    });
  }
  function search(q){
    const query=q.toLowerCase().replace(/[\s-]/g,'');
    const matches=v=>v.toLowerCase().replace(/[\s-]/g,'').includes(query);
    const list=jobs().filter(j=>matches([j.id,j.plate,j.car,j.client,j.from,j.to,name(j.driver),j.deliveryAddress,j.collectionAddress].join(' ')));
    return (inOffice()?data().people.filter(p=>matches(p.name)).slice(0,6).map(p=>item(p.name,p.role,b('Team','page','team'))).join(''):'')+
      (list.slice(0,50).map(j=>item(j.plate+' · '+j.id,j.car+' · '+j.client+' · '+name(j.driver),b('Open','detail',j.id))).join('')||empty('No matching deliveries.'));
  }
  function savedPlaces(){
    return (desk().book.length?'<div class="two">'+['collection','delivery'].map(k=>'<label>Saved '+k+'<select data-address="'+k+'"><option value="">Choose saved address</option>'+desk().book.map(a=>'<option value="'+e(a.uid)+'">'+e(a.label)+'</option>').join('')+'</select></label>').join('')+'</div>':'')+
      (data().features.vehicle?btn('Look up registration','lookup'):'')+'<div class="dk-hint" role="status"></div>';
  }
  function inspectJobForm(el){
    const v=Object.fromEntries(new FormData(el)),normal=t=>t?.toUpperCase().replace(/[^A-Z0-9]/g,'');
    const clash=jobs().find(j=>j.id!==v.id&&boardDate(j)===v.workDate&&normal(j.plate)===normal(v.plate)&&j.pick===v.pick);
    const issue=jobs().find(j=>j.id!==v.id&&j.driver===v.driver&&boardDate(j)===v.workDate&&j.step!==4&&j.pick<v.due&&j.due>v.pick);
    const hint=el.querySelector('.dk-hint');
    if(hint)hint.textContent=clash?'Possible duplicate of '+clash.id:issue?'Driver already booked on '+issue.id:unavail(v.driver,v.workDate)?.kind||'';
  }

  const secretFields=()=>field('Current password','password','','type="password" required autocomplete="current-password"');
  const code=()=>field('Authenticator code','code','','required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code"');
  async function security(){
    const r=await api('/api/security',{mode:'list'});
    show('dk-security','','Security & devices','<div class="dk-stack">'+pane('Authenticator',form('dk-security',hide('mode',r.enabled?'disable':'start')+secretFields()+(r.enabled?code():''),r.enabled?'Turn off two-step sign-in':'Set up an authenticator'))+
      pane('Active sessions',r.devices.map(x=>item(name(x.actor)+(x.current?' · This device':''),x.label+' · Signed in '+dateTime(x.seen))).join('')+
      form('dk-security',hide('mode','revoke')+select('End other sessions and clear trusted browsers for','member',data().people.map(p=>[p.id,p.name]),me())+secretFields(),'Sign out other devices'))+'</div>');
  }
  function share(j){
    const link=desk().shares.find(x=>x.job===j.id);
    show('dk-share',j.id,'Customer updates · '+j.id,'<div class="dk-stack">'+pane('Customer view',item(j.id+' · '+['Assigned','On way to collect','Collected','In transit','Delivered'][j.step],'Scheduled delivery '+j.due+' UK time'))+
      (data().previewOnly?empty('This is a local sample. The company server creates revocable 24-hour links. Customer updates share job status and scheduled time only.'):
        (link?item(link.status+' · '+link.channel,'Expires '+dateTime(link.until),btn('Revoke','revoke',j.id)):'')+
        form('dk-share',hide('id',j.id)+select('Status updates','channel',data().features.messages?['Link only','Email','SMS']:['Link only'])+
        (data().features.messages?field('Email or international mobile for automatic updates','target','','autocomplete="off"'):'')+
        empty('Creating a link replaces any earlier link. Choosing email or SMS enables automatic messages on each new status. Confirm recipient permission first.'),'Create 24-hour link'))+'</div>');
  }
  async function connection(payload){
    const session=activeUser;
    const v=await api('/api/connect',payload);
    if(activeUser!==session)throw Error('Session changed.');
    return v;
  }
  async function click(action,id,target){
    const [one,two]=id.split('|'),j=jobById(one),d=desk(),members=data().people.filter(p=>p.active).map(p=>[p.id,p.name]);
    switch(action){
      case 'month':month=id;switchTab('team');return;
      case 'date':focusDay=id;planDriver='';switchTab('journeys');return;
      case 'tab':switchTab(id);return;
      case 'ask':answer=respond(id);resultTitle=id;switchTab('today');return;
      case 'clear':answer='';switchTab('today');return;
      case 'ai':dialog('ai','Ask connected AI',area('Question','question',document.querySelector('[data-ask] input')?.value||'',600,true)+empty('Sends your question, permitted job references, stages, times and pay estimates to OpenAI for an advisory response. Leave out personal information.'),'Send for review');return;
      case 'compare-ai':dialog('ai','Compare two images',hide('id',one)+hide('zone',two)+hide('compare','yes')+hide('question','Compare the before and after images for visible differences.')+empty('Send the latest two views of this area, permitted job summaries and pay estimates to OpenAI. Only use authorised images. Check the result yourself.'),'Compare images');return;
      case 'search':show('dk-search','','Search workspace','<input data-find type="search" placeholder="Vehicle, driver, client or route" aria-label="Search workspace"><div data-results>'+search('')+'</div>');modal.querySelector('[data-find]').focus();return;
      case 'journey':journey(j);return;
      case 'optimise':{
        const options=rank(j).filter(x=>!x.conflict&&tripBefore(j,x.driver.id)).slice(0,6);
        if(!options.length)throw Error('No clash-free drivers with an earlier job to compare.');
        target.disabled=true;
        try{
          const results=await Promise.all(options.map(async x=>{
            const prior=tripBefore(j,x.driver.id);
            const start=Math.max(Date.now(),ukMoment(boardDate(j),prior.due));
            try{
              const route=await connection({type:'routes',id,prior:prior.id,start});
              const arrival=start+route.minutes*60000;
              const fare=route.fare?.currencyCode==='GBP'?Number(route.fare.units||0)*100+Math.round(Number(route.fare.nanos||0)/1e7):null;
              return {...x,prior,arrival,fare,late:arrival>ukMoment(boardDate(j),j.pick)};
            }catch{return {...x,prior,late:true,fare:null}}
          }));
          results.sort((a,b)=>Number(a.late)-Number(b.late)||(a.fare??Infinity)-(b.fare??Infinity)||a.arrival-b.arrival);
          show('dk-optimise',id,'Compare connections',empty('Up to six candidates with earlier deliveries. Feasible arrivals come first, then quoted fares. Allow for handovers and delays.')+results.map(x=>item(x.driver.name+' · from '+x.prior.to,x.arrival?'Arrival '+when.format(x.arrival)+' · '+(x.fare==null?'Unknown fare':money(x.fare))+(x.late?' · late':''):'No estimate',x.driver.id===j.driver?'Assigned':btn('Review change','assign',id+'|'+x.driver.id))).join(''));
        }finally{target.disabled=false}
        return;
      }
      case 'traffic':
      case 'transit':{
        const prior=action==='transit'?tripBefore(j):null;
        let start=Date.now();
        if(prior){
          start=Math.max(start,ukMoment(boardDate(j),prior.due));
        }
        const r=await connection({type:'routes',id,prior:prior?.id,start});
        const stop=r.toPickup?j.pick:j.due;
        const arrival=new Date(start+r.minutes*60000),time=when.format(arrival);
        const late=(Date.parse(jobDateFor(arrival))-Date.parse(boardDate(j)))/86400000*1440+minutes(time)-minutes(stop);
        if(r.live||prior)liveETAs[id]={time,late,at:Date.now()};
        show('dk-route',id,'Route estimate',pane(r.live?'From latest shared location':prior?'Onward journey':'From collection address',
          item(r.minutes+' minutes · '+((r.distance||0)/1609.344).toFixed(1)+' mi',r.live||prior?'Estimated arrival '+time+(late>0?' · '+late+' min late':' · within schedule'):'No fresh location. Full route duration only.')+
          (prior?item('Walking '+r.walkMetres+' m',r.fare?r.fare.currencyCode+' '+(Number(r.fare.units||0)+Number(r.fare.nanos||0)/1e9).toFixed(2):'Fare unavailable')+r.steps.map(t=>empty(t)).join(''):'')+empty('Google Maps estimate. Check current services.')));return;
      }
      case 'assign':{
        if(!j||j.step!==0)throw Error('Only unstarted jobs can move.');
        const candidate=rank(j).find(x=>x.driver.id===two);
        if(!candidate||two===j.driver)return;
        dialog('assign','Move '+j.id+' to '+name(two)+'?',hide('id',one)+hide('driver',two)+hide('revision',j.detailsRevision||0)+empty(candidate.desc)+empty('Confirm availability first. Both drivers will see this change.'),'Confirm reassignment');return;
      }
      case 'book':dialog('book','Save address',field('Name','label')+field('Town','town')+area('Address and postcode','address','',500,true)+field('Contact','contact','','maxlength="160"'));return;
      case 'site':dialog('site','New office',field('Office name','label')+area('Address','address','',500,true));return;
      case 'document':dialog('document','Expiry reminder',select('Staff member','member',members,me())+field('Document name','label')+day('Expiry date','end'));return;
      case 'leave':dialog('leave','Availability',select('Type','kind',['Holiday','Unavailable','Available'])+day('First day','start')+day('Last day','end'));return;
      case 'archive':dialog('archive','Remove record?',hide('key',one)+hide('id',two)+empty('Remove this entry from the current list?'),'Confirm removal');return;
      case 'review':dialog('review','Review request',hide('key',one)+hide('id',two)+select('Decision','status',[['','Choose decision'],'Approved','Declined'])+area('Review notes','note','',250),'Record decision');return;
      case 'receipt':{
        const v=await api('/api/receipt',{id});show('dk-receipt',id,'Receipt','<img class="dk-receipt" alt="Expense receipt" src="'+e(v.receipt)+'">');return;
      }
      case 'expense':{
        if(!jobs().length)throw Error('A delivery is required first.');
        dialog('expense','Add expense',select('Related job','id',jobs().map(j=>[j.id,j.id+' · '+j.plate]),id)+select('Category','kind',['Train','Bus','Taxi','Fuel','Charging','Parking','Toll','Other'])+amount('Cost (£)')+area('Details','details','',300)+'<label>Receipt image up to 3 MB<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp"></label>','Submit for review');return;
      }
      case 'remit':{
        const row=ledger().find(x=>x.id===id);
        dialog('remit','Payment to '+name(row.driver),hide('id',id)+hide('member',row.driver)+amount('Amount already paid (£)','amount',row.owing>0?row.owing/100:'')+field('Payment reference','reference'),'Record existing payment');return;
      }
      case 'bill':dialog('invoice','Invoice · '+j.client,hide('id',id)+amount('Client charge (£)')+day('Due','due',plus(jobDate(),30))+area('Payment details and notes','note'),'Create invoice');return;
      case 'invoice':{
        const x=d.invoices.find(x=>x.uid===id);
        printDocument(x.ref+' · '+x.status,'<h2>'+e(x.client)+'</h2><p>Issued '+e(dateTime(x.at))+' · Due '+e(dayLabel(x.due))+'</p>'+item(x.job+' · '+x.plate,x.route)+'<h2>Total '+money(x.pence)+'</h2><p>'+e(x.note)+'</p>');
        modal.insertAdjacentHTML('beforeend',(x.status==='Issued'?btn('Record receipt','settle',id):'')+(data().features.accounting?btn('Send to accounts','accounts',id):''));return;
      }
      case 'accounts':dialog('accounts','Send invoice to your accounting provider?',hide('id',id),'Send invoice');return;
      case 'settle':dialog('settle','Confirm payment received',hide('id',id)+empty('Only continue if you have received the full amount.'),'Mark as paid');return;
      case 'csv':download('Relay-invoices.csv',[['Invoice','Job','Client','Charge GBP','Due','Status','Contribution GBP'],...d.invoices.map(x=>{const net=ledger().find(y=>y.id===x.job)?.net;return [x.ref,x.job,x.client,(x.pence/100).toFixed(2),x.due,x.status,net==null?'':(net/100).toFixed(2)]})].map(csvLine).join('\r\n'),'text/csv;charset=utf-8');return;
      case 'lookup':{
        const el=target.closest('form'),r=await connection({type:'vehicle',plate:el.elements.plate.value});
        el.elements.car.value=r.vehicle;el.querySelector('.dk-hint').textContent='Check vehicle and model. MOT · '+r.mot;return;
      }
      case 'import':dialog('import','Import jobs',btn('CSV template','template')+empty('Enter the exact driver name or ID. '+driverList().map(x=>x.name+' · '+x.id).join(', '))+'<label>Completed CSV<input type="file" name="csv" accept=".csv" required></label><div data-preview></div>','Review import');return;
      case 'template':download('Relay-template.csv',columns.join(',')+'\r\n','text/csv');return;
      case 'view':modal.querySelector('[name=zone]').value=id;modal.querySelector('[name=image]').focus();return;
      case 'erase':modal.querySelector('.dk-sign path').removeAttribute('d');modal.querySelector('[name=signature]').value='';saveDraft(target.closest('form'));return;
      case 'defect':addDefect();return;
      case 'remove':target.closest('.dk-defect').remove();saveDraft(modal.querySelector('form'));return;
      case 'compare':compare(j);return;
      case 'pack':await pack(j);return;
      case 'print':window.print();return;
      case 'share':share(j);return;
      case 'revoke':await api('/api/share',{id,revoke:true});closeModal();await refresh(true);notify('Link revoked.');return;
      case 'security':await security();return;
      case 'restore':resume(id);return;
      case 'drop':delete drafts[id];await remember();switchTab('tools');return;
      case 'retry':await flush();return;
      case 'queue':queueView();return;
      case 'discard':dialog('discard','Remove this unsent item?',hide('ref',id)+empty('This permanently discards the local copy.'),'Discard unsent item');return;
    }
  }
  const jobDateFor=at=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short'}).format(at);
  function ukMoment(day,t){
    const base=Date.parse(day+'T'+t+':00Z');
    const instants=[base,base-3600000].filter(at=>jobDateFor(at)===day&&when.format(at)===t);
    if(instants.length!==1)throw Error('Check journey date and UK clock change.');
    return instants[0];
  }

  async function submit(kind,v,el){
    const key=kind.slice(3);
    if(key==='ai'||key==='accounts'){
      const response=await connection({...v,type:key==='ai'?'ai':'accounting'});
      show('dk-response','','Provider response','<p class="dk-response">'+e(response.message)+'</p>');return;
    }
    if(key==='security'){
      const r=await api('/api/security',v);
      if(r.secret)dialog('security','Add Relay to your authenticator',empty('Enter this setup key manually in your authenticator. Save a secure recovery copy before continuing.')+'<code class="dk-key">'+e(r.secret)+'</code>'+hide('mode','enable')+secretFields()+code(),'Enable');
      else{closeModal();await refresh(true);notify('Access settings saved.')}
      return;
    }
    if(key==='share'){
      const r=await api('/api/share',v);
      await refresh(true);
      show('dk-link','','24-hour tracking link',empty('Copy the link now. Share it only with the intended customer.')+field('Status link','url',location.origin+r.path,'readonly'));return;
    }
    if(key==='home'){show('dk-map','','Onward travel','<div class="dk-bar">'+mapLink(v.from,v.to,'transit')+mapLink(v.from,v.to,'walking')+'</div>');return}
    if(key==='discard'){await removePending(v.ref);queueView();return}
    if(key==='import'){
      if(v.csv.size>450000)throw Error('Choose a CSV under 450 KB.');
      const rows=parseCSV(await v.csv.text());
      el.querySelector('[data-preview]').innerHTML=rows.map(x=>item(x.plate+' · '+name(x.driver),x.workDate+' · '+x.from+' '+x.pick+' → '+x.to+' '+x.due)).join('');
      const hash=JSON.stringify(rows);
      if(el._review!==hash){el._review=hash;el.querySelector('[type=submit]').textContent='Import '+rows.length+' jobs';return}
      v={rows};
    }
    if(key==='expense'){
      if(v.receipt.size>3*1024*1024)throw Error('Choose a receipt under 3 MB.');
      v.receipt=v.receipt.size?await fileURL(v.receipt):'';
      if(await send(kind,v)){closeModal();return}
    }else if(key==='assign'){
      const j=jobById(v.id);
      if(j.step!==0)throw Error('This job has already started.');
      await act('job',{...Object.fromEntries(['id','clientContact','deliveryContact','collectionContact',...columns].map(k=>[k,j[k]])),driver:v.driver,revision:Number(v.revision),unstarted:true});
    }else await act('desk-'+key,v);
    clearDraft(el);closeModal();
    notify(key==='import'?'Jobs imported.':'Saved.');
  }
  function applyTheme(){
    const mode=desk()?.prefs.theme||'auto';
    if(document.documentElement)document.documentElement.dataset.theme=mode==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):mode;
  }
  const vaultName=()=>data()?.security?.vault;
  async function seal(raw,key){
    const k=await crypto.subtle.importKey('raw',Uint8Array.from(key.match(/../g),x=>parseInt(x,16)),'AES-GCM',false,['encrypt','decrypt']);
    if(raw.encrypted){
      const buf=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.iv},k,raw.encrypted);
      return JSON.parse(new TextDecoder().decode(buf));
    }
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(raw)));
    return {iv,encrypted};
  }
  let dbReady;
  let lastSnapshot='';
  async function saveSession(snapshot){
    if(snapshot.previewOnly||snapshot.user.role!=='driver')return;
    const {security,user}=snapshot;
    const reduced={user,security,features:{},jobs:snapshot.jobs.filter(x=>x.step<4),people:snapshot.people,shift:snapshot.shift,
      desk:{...snapshot.desk,expenses:[],lines:[],documents:[],updates:[],paid:[]},jobUpdates:[],shiftHistory:[],workFlags:[],
      incidents:snapshot.incidents||[],threads:{},read:{},handoverConditions:snapshot.handoverConditions,driverReadiness:snapshot.driverReadiness,livePositions:{},reviews:[],online:false};
    const signature=JSON.stringify(reduced);
    if(signature===lastSnapshot)return;
    const packed=await seal({snapshot:reduced},security.vault);
    if(activeUser!==user.id||!data()||data().security?.vault!==security.vault)return;
    await vault('put','cache|'+user.id,packed);
    sessionStorage.setItem('relay-reopen',JSON.stringify({id:user.id,key:security.vault,expires:security.expires}));
    lastSnapshot=signature;
  }
  async function offlineSession(){
    try{
      const v=JSON.parse(sessionStorage.getItem('relay-reopen'));
      if(!v||Date.now()>=v.expires)return null;
      const [stored]=await vault('all','cache|'+v.id);
      const {snapshot}=await seal(stored,v.key);
      if(snapshot.user.id!==v.id||snapshot.security.expires<=Date.now())return null;
      return snapshot;
    }catch{return null}
  }
  function forgetSession(){
    lastSnapshot='';
    try{
      const old=JSON.parse(sessionStorage.getItem('relay-reopen'));
      sessionStorage.removeItem('relay-reopen');
      if(old)vault('delete','cache|'+old.id).catch(()=>{});
    }catch{}
  }
  async function vault(action,id,value){
    if(!dbReady)dbReady=new Promise((ok,fail)=>{
      const r=indexedDB.open('relay-work-v1',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('items');
      r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);
    });
    const db=await dbReady;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('items','readwrite'),table=tx.objectStore('items');
      const request=action==='put'?table.put(value,id):action==='all'?table.getAll(IDBKeyRange.bound(id,id+'\uffff')):table.delete(id);
      tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error);
    });
  }
  async function remember(){
    const version=++draftVersion,id=activeUser,key=vaultName();
    if(!key){if(data()?.previewOnly)localStorage.setItem('relay-drafts-'+id,JSON.stringify(drafts));return}
    const stored=await seal({drafts},key);
    if(version===draftVersion&&id===activeUser)await vault('put',id+'|drafts',stored);
  }
  const draftKey=el=>el.dataset.form+'|'+(el.elements.namedItem('id')?.value||'new');
  function saveDraft(el){
    if(!el||!['job','handover','dk-expense'].includes(el.dataset.form))return;
    const v=Object.fromEntries(new FormData(el));delete v.receipt;
    if(el.dataset.form==='handover'){v.damage=getDamage(el);delete v.signature;delete v.acknowledged}
    drafts[draftKey(el)]=v;
    remember().catch(()=>notify('Could not save a draft on this browser.'));
  }
  function clearDraft(el){
    if(!el||!drafts[draftKey(el)])return;
    delete drafts[draftKey(el)];remember().catch(()=>{});
  }
  function resume(key){
    const v=drafts[key],[kind,id]=key.split('|'),job=jobById(id);
    if(id!=='new'&&!job)throw Error('Job unavailable.');
    if(kind==='job')edit(job);
    if(kind==='handover')ctx.handoverForm(job);
    if(kind==='dk-expense')click('expense',id);
    const f=modal.querySelector('form');
    if(!f)return;
    for(const [k,value] of Object.entries(v)){
      const el=f.elements.namedItem(k);
      if(el&&el.type!=='hidden'&&el.type!=='file'&&el.type!=='checkbox')el.value=value;
    }
    if(kind==='job'&&Number(v.revision||0)!==(job?.detailsRevision||0)){closeModal();throw Error('Job changed. Review the new details before editing.')}
    for(const part of v.damage||[])addDefect(part.zone,part);
    notify('Draft restored. Reattach files and confirm signatures.');
  }
  function queueView(){
    show('dk-queue','','Pending uploads',empty('Retry while signed in. If an assignment changed, check with dispatch before discarding a copy.')+pending.map(p=>item(p.action+' · '+p.id,dateTime(p.savedAt)+' · '+(p.error||'Waiting'),btn('Discard','discard',p.ref))).join('')+(pending.length?btn('Retry uploads','retry'):empty('All caught up.')));
  }
  function badge(){
    const el=document.querySelector('#desk-pending');
    if(el){el.hidden=!pending.length;el.textContent=pending.length+' uploads pending'}
  }
  async function removePending(ref){
    await vault('delete',activeUser+'|'+ref);
    pending=pending.filter(x=>x.ref!==ref);badge();
  }
  async function flush(){
    if(!data()||syncing||!pending.length||!navigator.onLine||!vaultName())return;
    const who=activeUser;syncing=true;
    try{
      for(const v of pending){
        if(who!==activeUser||v.actor!==who)break;
        try{
          await api('/api/action',v);
          if(who!==activeUser)break;
          await removePending(v.ref);
        }catch(err){v.error=err.message;break}
      }
      await refresh(true);
      if(modal.open&&modal.querySelector('[data-action="dk-retry"]'))queueView();
    }finally{syncing=false}
  }
  async function send(kind,v){
    if(!['photo','handover','step','check','dk-expense'].includes(kind)||!vaultName()||inOffice()){
      await act(kind==='dk-expense'?'desk-expense':kind,v);return false;
    }
    const payload={...v,ref:crypto.randomUUID(),actor:me(),savedRevision:jobById(v.id)?.detailsRevision||0,savedAt:Date.now()};
    const action=kind==='dk-expense'?'desk-expense':kind;
    if(navigator.onLine&&!pending.length){
      try{await act(action,payload);return false}catch(error){if(error.status||!data())throw error}
    }
    const key=vaultName(),row={...payload,action};
    const encrypted=await seal(row,key);
    await vault('put',row.actor+'|'+row.ref,encrypted);
    if(activeUser===row.actor){pending.push(row);badge();notify('Saved on device. Waiting for sync.')}
    return true;
  }
  function reset(){
    month='';
    tab='today';answer='';pending=[];drafts={};activeUser='';focusDay='';planDriver='';liveETAs={};draftVersion++;
    if(document.documentElement)delete document.documentElement.dataset.theme;
  }
  async function sync(){
    if(!data()?.desk)return;
    if(activeUser!==me()){
      reset();activeUser=me();
      const key=vaultName(),who=activeUser;
      if(key){
        const rows=await vault('all',who+'|');
        for(const x of rows){
          const row=await seal(x,key);
          if(activeUser!==who)return;
          if(row.drafts)drafts={...row.drafts,...drafts};
          else if(row.actor===who)pending.push(row);
        }
        pending.sort((a,b)=>a.savedAt-b.savedAt);
        flush();
      }else if(data().previewOnly){
        try{drafts=JSON.parse(localStorage.getItem('relay-drafts-'+who)||'{}')}catch{}
      }
    }
    badge();applyTheme();
    if(navigator.onLine&&pending.length&&!syncing&&!pending[0].error)flush().catch(()=>notify('Retry uploads when connected.'));
  }
  document.addEventListener('input',ev=>{
    const t=ev.target;
    if(!data())return;
    if(t.matches('[data-find]'))modal.querySelector('[data-results]').innerHTML=search(t.value);
    if(t.matches('[data-filter]'))document.querySelectorAll('.dk-filter').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(t.value.toLowerCase()));
    if(t.form?.dataset.form==='job')inspectJobForm(t.form);
    if(t.form)saveDraft(t.form);
  });
  document.addEventListener('change',ev=>{
    const t=ev.target;
    if(!data())return;
    if(t.name==='focus'){focusDay=t.value;switchTab('journeys')}
    if(t.name==='driverScope'){planDriver=t.value;switchTab('journeys')}
    if(t.dataset.address){
      const x=desk().book.find(x=>x.uid===t.value),f=t.form.elements,k=t.dataset.address;
      if(x){f[k+'Address'].value=x.address;f[k+'Contact'].value=x.contact;f[k==='collection'?'from':'to'].value=x.town;inspectJobForm(t.form);saveDraft(t.form)}
    }
    if(t.name==='kind'&&t.form?.dataset.form==='report-incident')t.form.querySelector('[data-advice]').textContent=advice[t.value]||'';
  });
  document.addEventListener('submit',ev=>{
    if(!ev.target.matches('[data-ask]'))return;
    ev.preventDefault();click('ask',ev.target.elements.question.value);
  });
  document.addEventListener('keydown',ev=>{
    if(!data())return;
    if(ev.target.dataset?.zone&&['Enter',' '].includes(ev.key)){ev.preventDefault();addDefect(ev.target.dataset.zone);return}
    if(modal.open)return;
    if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();click('search','')}
    if(ev.altKey&&['a','j'].includes(ev.key.toLowerCase())){ev.preventDefault();setPage(ev.key.toLowerCase()==='a'?'assist':'jobs')}
  });
  document.addEventListener('dragstart',ev=>{drag=ev.target.closest('[data-move]')?.dataset.move||'';if(drag)ev.dataTransfer.setData('text/plain',drag)});
  document.addEventListener('dragover',ev=>{if(drag&&ev.target.closest('[data-lane]'))ev.preventDefault()});
  document.addEventListener('drop',ev=>{
    const lane=ev.target.closest('[data-lane]');
    if(!lane||!drag)return;
    ev.preventDefault();click('assign',drag+'|'+lane.dataset.lane).catch(x=>notify(x.message));drag='';
  });
  document.addEventListener('dragend',()=>drag='');
  document.addEventListener('click',ev=>{const z=ev.target.closest('[data-zone]');if(z)addDefect(z.dataset.zone)});
  for(const type of ['pointerdown','pointermove'])document.addEventListener(type,ev=>{
    const pad=ev.target.closest('.dk-sign');if(!pad)return;
    if(type==='pointerdown')pad.setPointerCapture(ev.pointerId);
    else if(!pad.hasPointerCapture(ev.pointerId))return;
    ev.preventDefault();
    const point=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(pad.getScreenCTM().inverse());
    const input=pad.closest('form').elements.signature;
    if(input.value.length>29965)return;
    input.value+=(type==='pointerdown'?'M':'L')+Math.round(Math.max(0,Math.min(400,point.x)))+' '+Math.round(Math.max(0,Math.min(120,point.y)));
    pad.querySelector('path').setAttribute('d',input.value);
  });
  window.addEventListener('online',()=>flush().catch(()=>notify('Check pending uploads.')));
  const advice={'Breakdown':'Give your road, direction of travel and nearest landmark.','Stranded':'Include your last drop-off and where you can be contacted.','Collision':'Prioritise immediate safety. Report the location to dispatch when safe.','Unsafe vehicle':'Do not drive an unsafe vehicle. Ask dispatch for instructions.','Aggression':'Move to safety before contacting dispatch.','Wrong address':'Confirm the release address with dispatch before handover.','Vehicle unavailable':'Record the site contact and reason for non-release.','Medical emergency':'In an emergency call 999 first. This form only contacts dispatch.','Other urgent help':'Describe the support you need.'};
  function guidancePhotos(job){
    const stage=job.step>=3?'Delivery':'Collection';
    const views=['Front','Rear','Left front','Left rear','Right front','Right rear','Interior','Wheels'];
    const captured=job.photos.filter(x=>x.stage===stage).map(x=>x.zone);
    const next=views.find(x=>!captured.includes(x));
    return '<div class="dk-views"><small>'+stage+' · Suggested views · '+views.filter(x=>captured.includes(x)).length+' of '+views.length+' recorded</small><div class="dk-chips">'+views.map(z=>btn((captured.includes(z)?'✓ ':'')+z,'view',z)).join('')+'</div><small>'+e(next?'Suggested next photo · '+next:'Suggested set captured')+'</small></div>';
  }
  return {page,guidancePhotos,saveSession,offlineSession,forgetSession,click,submit,sync,send,reset,record,inspection,sign,getDamage,savedPlaces,clearDraft,parseCSV,respond,rank,risk,
    guidance:()=>select('What happened?','kind',Object.keys(advice))+'<small data-advice>'+advice.Breakdown+'</small>',
    zone:()=>select('Photo view','zone',[['General','General'],...zones],'',''),
    banner:()=>'<button id="desk-pending" class="soft" data-action="dk-queue" hidden></button>'};
}
