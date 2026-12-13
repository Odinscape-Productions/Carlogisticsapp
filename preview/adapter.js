// This adapter is bundled only into the GitHub Pages walkthrough.
{
  const storage='relay-walkthrough-v5';
  try{for(const version of [1,2,3,4])localStorage.removeItem('relay-walkthrough-v'+version)}catch{}
  const liveSites=new Map();
  let actorId='';
  const scenarioAt=Date.now();
  const sampleAt=scenarioAt-120000;
  function sampleTrip(id,end){
    const example=sampleRoutes[id];
    const shape=example.coordinates.map(([lon,lat])=>({lat,lon,segment:0}));
    const lengths=shape.slice(1).map((point,index)=>distance(shape[index],point));
    const total=lengths.reduce((sum,metres)=>sum+metres,0);
    const startedAt=end-example.seconds*1000;
    const speedMps=example.metres/example.seconds;
    let travelled=0;
    const points=[{...shape[0],at:startedAt,accuracy:12,speedMps}];
    for(let i=0;i<lengths.length;i++){
      const from=shape[i],to=shape[i+1],metres=lengths[i],count=Math.max(1,Math.ceil(metres/60));
      for(let j=1;j<=count;j++){
        const fraction=j/count;
        points.push({lat:from.lat+(to.lat-from.lat)*fraction,lon:from.lon+(to.lon-from.lon)*fraction,
          at:startedAt+Math.round((travelled+metres*fraction)/total*example.seconds*1000),accuracy:12,speedMps,segment:0});
      }
      travelled+=metres;
    }
    return {startedAt,points,gaps:0,segment:0,metres:total,captureVersion:2,sample:true,
      roadMatch:{shape,metres:example.metres,complete:true,pointCount:points.length,matchedLegs:points.length-1,at:end}};
  }
  function addSampleRoute(job){
    if(job.id!=='RL-1044'||job.plate!=='TRN-294'||job.step!==4||
      (job.trip?.sample||job.trip?.points.some(point=>point.driverId)))return;
    const endedAt=job.completion?.at||scenarioAt-86400000;
    job.trip={...sampleTrip(job.id,endedAt),endedAt};
  }
  const activeSample=sampleTrip('RL-1042',sampleAt);
  function mapWorkspace(workspace){
    const livePositions={jamie:{...activeSample.points.at(-1),sharing:false},
      taylor:{lat:53.383,lon:-1.466,accuracy:30,at:sampleAt,sharing:false},...workspace.livePositions};
    const jobs=workspace.jobs.map(job=>job.id==='RL-1042'&&job.plate==='TRN-742'&&job.driver==='jamie'&&job.step===3&&!job.trip?
      {...job,trip:activeSample}:job);
    return {...workspace,jobs,livePositions};
  }
  function fixture(){
    const users=[
      {id:'owner',name:'Hannah Shaw',login:'owner',role:'owner',active:true,available:true},
      {id:'office',name:'Ellie Morris',login:'office',role:'admin',active:true,available:true},
      {id:'jamie',name:'Sam Dixon',login:'driver',role:'driver',active:true},
      {id:'taylor',name:'Priya Shah',login:'taylor',role:'driver',active:true}
    ];
    const jobs=walkthroughJobs(scenarioAt);
    jobs.forEach(addSampleRoute);
    const state={
      demo:true,users,jobs,threads:{'RL-1043':{owner:'',status:'open',messages:[{id:1,name:'Priya Shah',actorId:'taylor',side:'driver',text:'I’m at Sheffield. Can you confirm whether the lease handback team is meeting me at the station entrance?',at:Date.now()}]}},
      read:{},audit:[],nextMessage:2,nextJob:1046,presence:{},shifts:[],nextShift:3
    };
    const sampleShifts=[[users[1],24],[users[2],4]];
    for(const [index,[member,hoursAgo]] of sampleShifts.entries()){
      const id='SHIFT-'+(index+1),start=Date.now()-hoursAgo*3600000;
      state.shifts.push({id,user:member.id,inAt:start,outAt:start+90*60000});
      logEvent(state,member,'Signed in','',start-120000);
      logEvent(state,member,'Clocked on',id,start);
      logEvent(state,member,'Clocked off',id,start+90*60000);
      logEvent(state,member,'Signed out','',start+91*60000);
    }
    return state;
  }
  let inMemory=fixture();
  function open(){
    let state;
    try{state=JSON.parse(localStorage.getItem(storage))||structuredClone(inMemory)}catch{state=structuredClone(inMemory)}
    state.payRates??={office:[{kind:'hourly',hourlyPence:1450,from:'2020-01-01',by:'Sample rates'}],
      jamie:[{kind:'mileage',firstMiles:20,basePence:2400,extraPence:105,from:'2020-01-01',by:'Sample rates'}],
      taylor:[{kind:'mileage',firstMiles:20,basePence:2400,extraPence:105,from:'2020-01-01',by:'Sample rates'}]};
    state.desk??={plans:[{job:'RL-1045',revision:0,mode:'Train + walk',minutes:125,fare:1840,note:'Sample allowance from Leeds to Hull. Check live services.'}],invoices:[{uid:'bill1',ref:'INV-1001',job:'RL-1044',plate:'TRN-294',route:'Wakefield → Rothwell',pence:9500,client:'Calder Fleet Remarketing',at:scenarioAt-86400000,due:payDay(scenarioAt+7*86400000),status:'Issued'}],expenses:[{uid:'expense1',job:'RL-1044',actor:'taylor',kind:'Train',pence:830,status:'Approved',at:scenarioAt-86400000}]};
    for(const job of state.jobs){
      addSampleRoute(job);
      const active=liveSites.get(job.id);
      delete job.site;
      if(active?.revision===(job.collectionRevision||0))job.site=active.site;
      else liveSites.delete(job.id);
    }
    return state;
  }
  function persist(state){
    const saved={...state,jobs:state.jobs.map(({site,...job})=>job)};
    inMemory=structuredClone(saved);
    try{localStorage.setItem(storage,JSON.stringify(saved))}
    catch(error){
      if(error.name==='QuotaExceededError')throw new Error('Preview storage is full. Try a smaller sample photo.');
    }
  }
  globalThis.relayPreview=async(path,input)=>{
    const url=new URL(path,location.href);
    path=url.pathname;
    const workspace=open(),current=workspace.users.find(people=>people.id===actorId&&people.active);
    if(path==='/api/login'){
      const actor=workspace.users.find(person=>person.active&&person.login===input.login&&(person.previewPassword||'relay-preview')===input.password);
      requireThat(actor,'Choose one of the preview accounts.',401);
      liveSites.clear();actorId=actor.id;logEvent(workspace,actor,'Signed in');persist(workspace);return {ok:true};
    }
    if(path==='/api/logout'){
      if(current){
        logEvent(workspace,current,'Signed out');
        delete workspace.presence[current.id];
        if(current.role==='driver')applyAction(workspace,current,{action:'live-stop',tab:workspace.livePositions?.[current.id]?.tab});
        persist(workspace);
      }
      liveSites.clear();actorId='';return {ok:true};
    }
    requireThat(current,'Please sign in.',401);
    if(path==='/api/state'){
      if(reviewClock(workspace,Date.now()).changed)persist(workspace);
      const presence=Object.fromEntries(Object.entries(workspace.presence).map(([id,value])=>[id,{last:value.last,active:value.active&&Date.now()-value.last<STALE}]));
      return {...viewFor(mapWorkspace(workspace),current,presence),desk:deskView(mapWorkspace(workspace),current),features:{},previewOnly:true,pushKey:null};
    }
    if(path==='/api/receipt'){
      const row=workspace.desk.expenses?.find(x=>x.uid===input.id);
      requireThat(row&&(office(current)||row.actor===current.id),'Receipt unavailable.',404);
      return {receipt:row.receipt};
    }
    if(path==='/api/activity'){
      requireThat(current.role==='owner','Owner access required.',403);
      const query=activityFilters(url.searchParams);
      if(query.staff)activityAccount(workspace,current,query.staff);
      const hidden=new Set(workspace.users.filter(person=>person.activityHidden).map(person=>person.id));
      const rows=workspace.audit.map((item,index)=>({id:workspace.audit.length-index,...identifyActivity(workspace.users,item)})).filter(item=>{
        if(!query.includeHidden&&(hidden.has(item.actorId)||hidden.has(item.targetId)))return false;
        if(query.staff&&query.staff!==item.actorId&&query.staff!==item.targetId)return false;
        if(query.before&&item.id>=query.before)return false;
        if(query.kind==='other'?Object.values(activityTypes).includes(item.event):query.kind&&item.event!==activityTypes[query.kind])return false;
        const day=activityDay(item.at);
        return (!query.from||query.from<=day)&&(!query.to||day<=query.to);
      });
      return activityBatch(rows);
    }
    if(path==='/api/staff-export'){
      const member=activityAccount(workspace,current,url.searchParams.get('staff'));
      const activity=workspace.audit.map(item=>identifyActivity(workspace.users,item)).filter(item=>item.actorId===member.id||item.targetId===member.id);
      const records=staffRecords(workspace,member,activity,workspace.presence[member.id]?.last);
      const photoFiles=records.photos.flatMap(photo=>{
        const data=workspace.jobs.find(job=>job.id===photo.jobId)?.photos.find(file=>file.id===photo.id)?.data;
        const match=data?.match(/^data:(image\/[^;]+);base64,(.+)$/);
        return match?[{id:photo.id,jobId:photo.jobId,type:match[1],base64:match[2]}]:[];
      });
      if(url.searchParams.get('format')==='html')return {filename:'relay-staff-'+member.login.replace(/[^a-z0-9._-]/gi,'-')+'.html',html:[...staffReport(records,photoFiles)].join('')};
      return {records,photoFiles};
    }
    if(path==='/api/pay'){
      return payResponse(workspace,current,url.searchParams,Date.now());
    }
    if(path==='/api/job-mileage'){
      return jobMileageView(workspace,current,url.searchParams.get('job'));
    }
    if(/^\/api\/route\/RL-\d+$/.test(path)){
      const job=allowedJob(mapWorkspace(workspace),current,path.split('/').at(-1));
      return routeEvidence(job);
    }
    requireThat(path==='/api/action','Unavailable in the preview.',404);
    if(['job','step','escalate-review','review-work-flag','review-question','review-decision'].includes(input.action))rememberOverdueReviews(workspace,Date.now());
    if(input.action.startsWith('desk-'))deskAction(workspace,current,input);
    else if(typeof input.action==='string'&&input.action.startsWith('pay-'))applyPayAction(workspace,current,input,Date.now());
    else if(input.action==='presence')workspace.presence[current.id]={active:!input.closed,last:Date.now()};
    else if(input.action==='photo'){
      const job=allowedJob(workspace,current,input.id);
      const format=/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.exec(input.data);
      requireThat(!office(current)&&format&&['Collection','Delivery'].includes(input.stage)&&job.photos.length<20,'Use a JPEG, PNG or WebP handover photo.',400);
      const at=Date.now(),id=crypto.randomUUID();
      job.photos.push({id,zone:inspectFields(input),stage:input.stage,extension:format[1],data:input.data,at,actorId:current.id});
      clearCompletedWarning(workspace,job,current,current,at);
      logEvent(workspace,current,'Attached '+input.stage.toLowerCase()+' photo',job.id,at,{detail:{photoId:id}});
    }else if(input.action==='staff'){
      const owner=current.role==='owner';
      requireThat(mayManage(current),'Staff management access required.',403);
      const target=workspace.users.find(person=>person.id===input.id);
      requireThat(!input.id||target,'Staff account unavailable.',404);
      requireThat(target?.role!=='owner'&&(owner||target?.role!=='admin'),'Owner access required.',403);
      const name=text(input.name,100),login=text(input.login,60),password=text(input.password,200);
      requireThat(name&&login&&['office','driver',...(owner?['admin']:[])].includes(input.role),'Enter a name, username and valid role.');
      requireThat(!workspace.users.some(person=>person.id!==target?.id&&person.login===login),'This username is already used.',409);
      requireThat(target&&!password||password.length>=12,'Use at least 12 characters for a preview password.');
      requireThat(owner||!target||target.active===input.active,'Only the company owner can disable staff access.',403);
      const fields={name,login,role:input.role,active:target?input.active:true,...(password?{previewPassword:password}:{})};
      if(target)Object.assign(target,fields);
      else workspace.users.push({id:crypto.randomUUID(),...fields});
      logEvent(workspace,current,!fields.active?'Disabled staff access':'Saved staff account',name,Date.now(),{targetId:target?.id||workspace.users.at(-1).id});
    }else{
      applyAction(workspace,current,input);
      if(input.action==='site'&&input.mode==='anchor'){
        const job=allowedJob(workspace,current,input.id);
        if(job.site)liveSites.set(job.id,{site:job.site,revision:job.collectionRevision||0});
      }
    }
    persist(workspace);return {ok:true};
  };
  window.addEventListener('pagehide',()=>{
    const workspace=open();
    const current=workspace.users.find(person=>person.id===actorId&&person.active);
    if(workspace.presence[actorId]){
      workspace.presence[actorId].active=false;
      if(current?.role==='driver')applyAction(workspace,current,{action:'live-stop',tab:workspace.livePositions?.[actorId]?.tab});
      try{persist(workspace)}catch{}
    }
  });
}

