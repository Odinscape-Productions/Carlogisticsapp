// This adapter is bundled only into the GitHub Pages walkthrough.
{
  const storage='relay-walkthrough-v4';
  const liveSites=new Map();
  let actorId='';
  const routeStart=Date.now()-2*3600000;
  const sampleAt=Date.now()-120000;
  const sampleRoad=[{lat:53.52,lon:-1.133},{lat:53.545,lon:-1.228},{lat:53.593,lon:-1.233},{lat:53.679,lon:-1.301}];
  function sampleTrip(route,at,interval){
    const points=route.map((point,index)=>({...point,segment:0,accuracy:15,at:at+index*interval}));
    return {startedAt:at,points,gaps:0,segment:0,metres:points.slice(1).reduce((sum,point,index)=>sum+distance(points[index],point),0)};
  }
  function addSampleRoute(job){
    if(job.id!=='RL-1044'||job.plate!=='DEMO 044'||job.step!==4||job.trip)return;
    const trip=sampleTrip([{lat:53.683,lon:-1.499},{lat:53.799,lon:-1.361},{lat:53.895,lon:-1.209},{lat:53.959,lon:-1.082}],routeStart,700000);
    job.trip={...trip,endedAt:trip.points.at(-1).at};
  }
  function mapWorkspace(workspace){
    const livePositions={jamie:{...sampleRoad.at(-1),accuracy:25,at:sampleAt,sharing:false},
      taylor:{lat:53.383,lon:-1.466,accuracy:30,at:sampleAt,sharing:false},...workspace.livePositions};
    const jobs=workspace.jobs.map(job=>job.id==='RL-1042'&&job.plate==='DEMO 042'&&job.driver==='jamie'&&job.step===3&&!job.trip?
      {...job,trip:sampleTrip(sampleRoad,sampleAt-24*60000,8*60000)}:job);
    return {...workspace,jobs,livePositions};
  }
  function fixture(){
    const users=[
      {id:'owner',name:'Jordan Brooks',login:'owner',role:'owner',active:true,available:true},
      {id:'office',name:'Morgan Ellis',login:'office',role:'admin',active:true,available:true},
      {id:'jamie',name:'Jamie Cole',login:'driver',role:'driver',active:true},
      {id:'taylor',name:'Taylor Reed',login:'taylor',role:'driver',active:true}
    ];
    const jobs=[
      {id:'RL-1042',car:'BMW 320d Touring',plate:'DEMO 042',driver:'jamie',from:'Doncaster',to:'Leeds',pick:'09:15',due:'13:30',step:3,location:'Pontefract',client:'Crownline Motor Group',clientContact:'Fleet desk'},
      {id:'RL-1043',car:'Volkswagen Golf GTI',plate:'DEMO 043',driver:'taylor',from:'Sheffield',to:'York',pick:'10:45',due:'14:15',step:1,location:'Sheffield',client:'Northbank Motors',clientContact:'Service desk',issue:'Collection contact has asked for a callback.'},
      {id:'RL-1045',car:'Ford Focus ST',plate:'DEMO 045',driver:'jamie',from:'Barnsley',to:'Doncaster',pick:'14:00',due:'16:00',step:0,location:'',client:'Riverside Cars',clientContact:'Site manager'},
      {id:'RL-1044',car:'MINI Cooper',plate:'DEMO 044',driver:'taylor',from:'Wakefield',to:'York',pick:'08:30',due:'11:00',step:4,location:'York',client:'Northbank Motors',clientContact:'Handover desk'}
    ].map(job=>({...job,photos:[],collectionAddress:'Unit 4, Sample Trade Park\n'+job.from+'\n'+({Doncaster:'DN2 4AA',Sheffield:'S9 1AA',Barnsley:'S70 2AA',Wakefield:'WF1 1AA'}[job.from]),deliveryAddress:'Unit 8, Example Motor Centre\n'+job.to+'\n'+({Leeds:'LS9 0AA',York:'YO26 4AA',Doncaster:'DN4 5AA'}[job.to]),collectionContact:'Collection reception',deliveryContact:'Handover desk',notes:'Confirm the registration with reception and ask for both keys.'}));
    jobs.forEach(addSampleRoute);
    const state={
      demo:true,users,jobs,threads:{'RL-1043':{owner:'',status:'open',messages:[{id:1,name:'Taylor Reed',actorId:'taylor',side:'driver',text:'I’m at collection. Can someone follow up with the site contact?',at:Date.now()}]}},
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
      return {...viewFor(mapWorkspace(workspace),current,presence),previewOnly:true,pushKey:null};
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
      return {points:(job.trip?.points||[]).map(({lat,lon,accuracy,at,segment})=>({lat,lon,accuracy,at,segment}))};
    }
    requireThat(path==='/api/action','Unavailable in the preview.',404);
    if(['job','step','escalate-review','review-work-flag','review-question','review-decision'].includes(input.action))rememberOverdueReviews(workspace,Date.now());
    if(typeof input.action==='string'&&input.action.startsWith('pay-'))applyPayAction(workspace,current,input,Date.now());
    else if(input.action==='presence')workspace.presence[current.id]={active:!input.closed,last:Date.now()};
    else if(input.action==='photo'){
      const job=allowedJob(workspace,current,input.id);
      const format=/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.exec(input.data);
      requireThat(!office(current)&&format&&['Collection','Delivery'].includes(input.stage)&&job.photos.length<20,'Use a JPEG, PNG or WebP handover photo.',400);
      const at=Date.now(),id=crypto.randomUUID();
      job.photos.push({id,stage:input.stage,extension:format[1],data:input.data,at,actorId:current.id});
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

