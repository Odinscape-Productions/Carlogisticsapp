import { bindFleetMap, drawFleetMap, fleetMapView } from './fleet-map.js';
import {createDesk} from './desk.js';
const root=document.querySelector('#root');
const modal=document.querySelector('#modal');
const stages=['Assigned','On way to collect','Collected','In transit','Delivered'];
const roles={owner:'Company owner',admin:'Office admin',office:'Office staff',driver:'Driver'};
const pageTitles={assist:'Assistant',jobs:'Jobs',live:'Live map',shifts:'Shift',pay:'Payments',updates:'Inbox',attention:'Reviews',vehicles:'Vehicles',support:'Inbox',team:'Team',activity:'Activity',device:'Settings'};
const officeMenu=[['jobs','▤'],['live','⌖'],['vehicles','◇'],['support','◉'],['attention','!'],['shifts','◷'],['pay','£'],['team','◎']];
const driverMenu=[['jobs','▤'],['support','◉'],['shifts','◷']];
const inOffice=()=>data?.user.role!=='driver';
const owner=()=>data?.user.role==='owner';
const manage=()=>owner()||data?.user.role==='admin';
const when=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});
const date=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/London'});
const greeting=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/London'}).format();
const tab=crypto.randomUUID();
let data=null,page='jobs',conversation='',inboxFilter='',query='',modalKind='',modalId='',toastTimer,lastTouch=0,firstSnapshot=true,refreshing=false,viewVersion=0,reading=false,gpsJob='',gpsWatch=null,gpsLast=0;
let installEvent=null, pushActive=false, pushRegistration=null, signedInGeneration=0, networkOnline=navigator.onLine;
const volatilePreferences=new Map();
let locationPermission='prompt',locationStatus=null,permissionSetupDismissed=devicePreference('setup-dismissed')==='yes';
let attentionFilter='open';
const activityTabs=[['','All activity'],['signed-in','Signed in'],['clocked-on','Clocked on'],['clocked-off','Clocked off'],['signed-out','Signed out'],['other','Other']];
let activityFilter=new URLSearchParams(),activityCursors=[0],activityRecords=null,activityRequest=0,activityPending=null;
let payStaff='',payFrom='',payTo='',payRecords=null,payRequest=0;
const payCurrency=new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});
const initialScreen=new URLSearchParams(location.search).get('screen');
const notificationScreens=['assist','jobs','support','updates','device','live','attention'];
const seen=new Set(),seenJobUpdates=new Set();
const seenIncidents=new Set(),seenReviews=new Map(),seenReviewQuestions=new Map();
let activeDriverWarning='',readingReview='';
let liveTimer=null,liveWatch=null,lastCaptureAt=0,liveGeneration=0,liveWrite=null,lastLiveError='',lastSuccessfulLive=0,incidentFix=null;
let interruptedTracking=false;
const sharingLocation=()=>liveTimer!==null||liveWatch!==null;
let selectedDriver='',fleetTrip=null;
let playbackTime=null,playbackFrame=null,playbackRate=30,playbackTick=null;
const playbackClock=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/London'});
let jobsFilter='open',paySection='estimates';
let sampleMovement=0;
let navigationSession='',navigationRestoring=false,navigationGuard=false,navigationArmed=false;
const jobDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short'}).format();
let gpsRevision=0,gpsGeneration=0;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const person=id=>data.people.find(person=>person.id===id);
const name=id=>person(id)?.name||'Unassigned';
const jobById=id=>data?.jobs.find(job=>job.id===id);
const glyphs={
  assist:'M10 3l2.2 6.8L19 12l-6.8 2.2L10 21l-2.2-6.8L1 12l6.8-2.2zM19 2v6m-3-3h6',
  jobs:'M8 6V4h8v2 M4 6h16v15H4z M8 11h8M8 16h5',
  live:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
  vehicles:'M3 16v-5l3-6h12l3 6v5H3z M3 11h18 M6 14h2m8 0h2 M5 16v3m14-3v3',
  support:'M4 4h16v13H9l-5 4z M8 9h8m-8 4h5',
  attention:'M12 3L2 20h20z M12 9v4m0 3v.2',
  shifts:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  pay:'M18 6c-2-4-10-4-10 2v7q0 3-3 4h14 M5 12h10',
  team:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-1a7 5 0 0 1 14 0v1 M16 4a4 4 0 0 1 0 8m2 3q4 1 4 5',
  activity:'M2 12h5l3-8 4 16 3-8h5',device:'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z',
  logout:'M10 4H4v16h6 M9 12h12m-4-4 4 4-4 4',
  bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3z M10 20q2 2 4 0',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  plus:'M12 5v14M5 12h14',done:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M8 12l3 3 5-6',
  calendar:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  owner:'M3 20V4m0 16h18 M8 16v-5m5 5V6m5 10V9',
  office:'M3 4h18v13H3z M9 21h6m-3-4v4',
  driver:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M3 11q9-4 18 0 M4 13q6 0 7 8m2 0q1-8 7-8 M12 13h.1',
  list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  timeline:'M3 6h10M8 12h13M5 18h11',pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  proof:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  route:'M8 5h8a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h8 M8 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M21 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0'
};
const glyph=id=>'<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+glyphs[id]+'"/></svg>';
const brand='<div class="brand"><span class="mark" aria-hidden="true"><svg viewBox="0 0 36 36"><path fill="currentColor" d="M3 26 13 7h7L10 26zm10 0L23 7h10L23 26z"/></svg></span><span>Relay <b>Dispatch</b></span></div>';
const initials=value=>esc(value.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase());
const iconButton=(id,label,action,key='')=>'<button type="button" class="icon-btn" aria-label="'+label+'" title="'+label+'" data-action="'+action+'" data-id="'+key+'">'+glyph(id)+'</button>';
const pill=(text,tone='')=>'<span class="pill '+tone+'">'+esc(text)+'</span>';
const button=(label,action,id='',kind='soft')=>'<button type="button" class="'+kind+'" data-action="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
const field=(label,name,value='',attr='required')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" '+attr+'></label>';
const area=(label,name,value='',max=500,required=false)=>'<label>'+esc(label)+'<textarea name="'+name+'" rows="2" maxlength="'+max+'" '+(required?'required':'')+'>'+esc(value)+'</textarea></label>';
const hide=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
const check=(label,name,value)=>'<label class="choice"><input type="checkbox" name="'+name+'" '+(value?'checked':'')+'>'+esc(label)+'</label>';
const form=(kind,body,submit)=>'<form class="form" data-form="'+kind+'"><p class="save-feedback" role="alert"></p>'+body+'<button class="primary" type="submit">'+esc(submit)+'</button></form>';
const status=job=>pill(stages[job.step],'stage stage-'+job.step);
const panel=(title,action,body,classes='')=>'<section class="panel '+classes+'"><div class="panelhead"><h2>'+esc(title)+'</h2>'+action+'</div>'+body+'</section>';
const intro=(title,copy,action='')=>'<header class="intro"><div><div class="label">'+esc(greeting)+'</div><h1>'+esc(title)+'</h1><p class="muted">'+esc(copy)+'</p></div>'+action+'</header>';

function devicePreference(key,value){
  try{
    if(value===undefined)return volatilePreferences.get(key)??localStorage.getItem('relay-device-'+key);
    volatilePreferences.set(key,value);
    localStorage.setItem('relay-device-'+key,value);
  }catch{return volatilePreferences.get(key)}
}
const canNotify=()=>isSecureContext&&typeof Notification!=='undefined'&&'serviceWorker' in navigator;
const canLocate=()=>isSecureContext&&Boolean(navigator.geolocation);
const localAlerts=()=>canNotify()&&Notification.permission==='granted'&&devicePreference('alerts')==='on';
async function showDeviceAlert(body,screen,tag){
  const worker=await serviceWorker();
  if(!worker)throw new Error('Open Relay over HTTPS in a supported browser to use device alerts.');
  const registration=await navigator.serviceWorker.ready;
  await registration.showNotification('Relay Dispatch',{
    body,tag,icon:new URL(globalThis.relayPreview?'public/relay-192.png':'/relay-192.png',location.href).href,
    data:{screen}
  });
}
function notifyDevice(body,screen,tag){
  if(!pushActive&&localAlerts())showDeviceAlert(body,screen,tag).catch(()=>{});
}
async function api(path,input){
  if(typeof globalThis.relayPreview==='function')return globalThis.relayPreview(path,input);
  const response=await fetch(path,input===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'Relay could not connect.'),{status:response.status});
  return result;
}
async function act(action,fields={}){
  viewVersion++;
  try{
    await api('/api/action',{action,...fields});
    viewVersion++;
    await refresh(true);
  }catch(error){
    if(error.status===401)showLogin('Your session ended. Sign in again.');
    throw error;
  }
}
function notify(message){
  document.querySelector('#toast').textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>document.querySelector('#toast').textContent='',5000);
}
function incoming(job,snapshot=data){
  const side=snapshot.user.role==='driver'?'office':'driver';
  return (snapshot.threads[job.id]?.messages||[]).filter(message=>message.side===side&&message.id>(snapshot.read[job.id]||0));
}
const unread=()=>data.jobs.reduce((total,job)=>total+incoming(job).length,0);
function announce(count){
  const message=count+' new support '+(count===1?'message':'messages');
  notify(message);
  notifyDevice('A new support message is ready to read.','support','relay-support');
}
function showLogin(error=''){
  kit.forgetSession();
  kit.reset();
  navigationSession='';
  data=null;firstSnapshot=true;seen.clear();seenJobUpdates.clear();seenIncidents.clear();seenReviews.clear();attentionFilter='open';conversation='';pushActive=false;signedInGeneration++;stopGPS();stopLiveTracking();fleetMapView('fit');
  seenReviewQuestions.clear();activeDriverWarning='';readingReview='';
  if(modal.open)closeModal(false);
  stopPlayback();
  playbackTime=null;
  selectedDriver='';fleetTrip=null;jobsFilter='open';paySection='estimates';
  boardDriver='';boardDay='';boardView='list';query='';boardQuery='';
  activityFilter=new URLSearchParams();resetActivity();
  payStaff='';payFrom='';payTo='';payRecords=null;payRequest++;
  const preview=typeof globalThis.relayPreview==='function';
  const examples=preview?'<div class="demo">'+[
    ['driver','Driver','Deliveries, handovers and mileage'],
    ['office','Office','Jobs, live map and driver support'],
    ['owner','Owner','Payments, team and activity']
  ].map(([key,title,desc])=>'<button class="role-card" data-action="preview-login" data-id="'+key+'"><span>'+glyph(key)+'</span><span><strong>'+title+'</strong><small>'+desc+'</small></span></button>').join('')+'</div>':'';
  const loginForm=form('login',field('Username','login','','required autocomplete="username"')+field('Password','password','','type="password" required autocomplete="current-password"')+(preview?'':'<details><summary>Two-step sign-in</summary>'+field('Authenticator code','code','','inputmode="numeric" autocomplete="one-time-code"')+check('Trust this browser for 30 days','trust',false)+'</details>'),'Sign in');
  root.innerHTML='<main id="main-content" class="login showcase" tabindex="-1"><section class="hero">'+brand+'<div class="hero-story"><h1>Vehicle<br>deliveries</h1><p>From collection to handover.</p></div></section><section class="loginPane"><div class="loginForm"><div class="kicker">'+(preview?'Interactive preview':'Staff access')+'</div><h2>'+(preview?'Choose a role':'Sign in to Relay')+'</h2><p class="muted">'+(preview?'Explore the same jobs from three perspectives.':'Use your company account to continue.')+'</p>'+examples+
    (preview?'<details class="custom-login"><summary>Sign in with a custom account</summary>'+loginForm+'</details><p class="demo-note">Sample data stays on this device. Use fictional details only.</p>':loginForm)+
    '<p class="save-feedback" role="alert">'+esc(error)+'</p>'+(installEvent?button('Install Relay','install','','link'):'')+'</div></section></main>';
}
const pageTitle=()=>page==='pay'&&!inOffice()?'Pay':page==='shifts'&&inOffice()?'Shifts':pageTitles[page];
function render(){
  const menuItems=inOffice()?[...officeMenu,...(owner()?[['activity','≡']]:[])]:driverMenu;
  const allowed=[...menuItems.map(([id])=>id),'assist','device',...(!inOffice()?['updates','pay']:[])];
  if(!allowed.includes(page))page=menuItems[0][0];
  const activeTab=!inOffice()?({updates:'support',pay:'shifts'}[page]||page):page;
  const workspaceClass=inOffice()?'office-app':'driver-app';
  const view=root.querySelector('#page-content');
  if(view&&root.firstElementChild.classList.contains(workspaceClass)){
    root.querySelector('#page-title').textContent=pageTitle();
    root.querySelector('.account-name').textContent=data.user.name;
    for(const item of root.querySelectorAll('.side [data-action="page"]')){
      if(item.dataset.id===activeTab)item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    }
    view.innerHTML=pageContent();
  }else{
    const menu=[...menuItems.slice(0,1),['assist',''],...menuItems.slice(1)].map(([id])=>'<button type="button" class="nav'+(id==='assist'?' assist-nav':'')+'" data-action="page" data-id="'+id+'" '+(id===activeTab?'aria-current="page"':'')+'>'+glyph(id)+(id==='shifts'&&inOffice()?'Shifts':pageTitles[id])+(id==='support'?'<span class="nav-count" data-unread hidden></span>':'')+'</button>').join('');
    root.innerHTML='<div class="app '+workspaceClass+'"><aside class="side">'+brand+'<div class="nav-label">Workspace</div><nav aria-label="Workspace">'+menu+'</nav>'+(data.demo?'<div class="end eyebrow">Sample data</div>':'')+'</aside><main id="main-content" tabindex="-1" class="main focus-target"><header class="top"><div class="crumb">'+glyph('calendar')+'<span>'+esc(greeting)+'</span><strong id="page-title">'+esc(pageTitle())+'</strong></div><div class="topright"><span id="office-indicator">'+officeIndicator()+'</span>'+reviewBell()+iconButton('device','Settings','page','device')+'<div class="identity"><span class="avatar">'+initials(data.user.name)+'</span><div><strong class="account-name">'+esc(data.user.name)+'</strong><small>'+esc(roles[data.user.role])+'</small></div></div>'+iconButton('logout','Sign out','logout')+'</div></header><div class="wrap">'+kit.banner()+'<div id="connection-banner" class="alert-banner" role="status"></div><div id="driver-readiness"></div><div id="device-setup"></div><div id="page-content">'+pageContent()+'</div></div></main></div>';
  }
  updateCues();
  if(fleetPageOpen()){syncFleetRoute();syncPlayback()}
  redrawFleet();
}
function officeIndicator(){return pill(data.online?'Office available':'Office offline',data.online?'green':'')}
const openReviews=()=> (data.reviews||[]).filter(item=>!item.resolved);
const reviewAlertItems=()=>openReviews().filter(item=>!owner()||item.escalation);
function reviewBell(){
  if(!inOffice())return '';
  return '<button type="button" class="review-bell" data-action="review-bell" aria-label="Review notifications">'+glyph('bell')+'<span id="review-count" aria-hidden="true" hidden></span></button>';
}
function updateReviewCues(){
  if(!inOffice())return;
  const unresolved=openReviews(),escalated=unresolved.filter(item=>item.escalation).length;
  const count=owner()?escalated:unresolved.length;
  const bell=root.querySelector('[data-action="review-bell"]'),badge=root.querySelector('#review-count');
  if(bell&&badge){
    badge.hidden=!count;badge.textContent=count>99?'99+':count||'';
    bell.setAttribute('aria-label','Review notifications, '+count+(owner()?' escalated':' unresolved'));
  }
}
const unreadUpdates=()=>inOffice()?0:(data.jobUpdates||[]).filter(update=>!update.read).length+(data.reviewDiscussions||[]).filter(unreadReview).length;
function updateCues(){
  updateReviewCues();
  const driverBanner=root.querySelector('#driver-readiness');
  const warning=activeReadiness();
  const warningMarkup=warning&&page==='jobs'?'<section class="readiness-banner"><div><strong>'+readinessTitle(warning)+'</strong><p>'+(data.previewOnly?'Use the sample location to try journey recording.':readinessCopy(warning,true))+'</p></div>'+button(data.previewOnly?(data.shift?'Share sample location':'Clock on and share sample location'):readinessAction(warning),'driver-prepare')+'</section>':'';
  if(driverBanner&&driverBanner.innerHTML!==warningMarkup)driverBanner.innerHTML=warningMarkup;
  const count=unread()+unreadUpdates(),badge=root.querySelector('[data-unread]');
  if(badge){badge.hidden=!count;badge.textContent=count||'';badge.setAttribute('aria-label',count+' unread')}
  const officeStatus=root.querySelector('#office-indicator');
  if(officeStatus&&officeStatus.innerHTML!==officeIndicator())officeStatus.innerHTML=officeIndicator();
  const connection=root.querySelector('#connection-banner');
  if(connection)connection.textContent=networkOnline?'':'Connection lost. Driver evidence can queue on this device. Reconnect to send messages or emergency reports.';
  const setup=root.querySelector('#device-setup');
  const controls=data.previewOnly?'':permissionSetup();
  if(setup&&setup.innerHTML!==controls)setup.innerHTML=controls;
}
function permissionSetup(){
  if(page==='device'||permissionSetupDismissed)return '';
  const alerts=canNotify()&&!localAlerts()&&!pushActive&&Notification.permission==='default';
  const location=!inOffice()&&canLocate()&&locationPermission==='prompt';
  if(!alerts&&!location)return '';
  return '<div class="callout"><strong>Set up this device</strong><div class="actions">'+
    (alerts?button('Allow notifications','notifications'):'')+(location?button('Allow location','location-permission'):'')+
    button('Later','dismiss-device-setup','','link')+'</div></div>';
}
function pageContent(){return ({assist:kit.page,attention:attentionPage,live:fleetPage,shifts:shiftsPage,pay:payPage,jobs:jobsPage,vehicles:vehiclesPage,updates:updatesPage,support:supportPage,team:teamPage,activity:activityPage,device:devicePage}[page])()}
function currentNavigation(overlay=false){
  return {relay:navigationSession,screen:page,conversation,overlay};
}
function startNavigation(){
  if(!globalThis.history)return;
  navigationSession=crypto.randomUUID();
  navigationGuard=matchMedia('(display-mode: standalone)').matches||matchMedia('(pointer: coarse)').matches||navigator.standalone===true;
  navigationArmed=false;
  history.replaceState(currentNavigation(),'');
  armNavigationGuard();
}
function armNavigationGuard(){
  if(!navigationSession||!navigationGuard||navigationArmed||navigator.userActivation?.hasBeenActive===false)return;
  history.replaceState({relay:navigationSession,home:true},'');
  history.pushState(currentNavigation(),'');
  navigationArmed=true;
}
function recordNavigation(overlay=false){
  if(!navigationSession||navigationRestoring)return;
  const prior=history.state,next=currentNavigation(overlay);
  if(prior?.relay===next.relay&&prior.screen===next.screen&&prior.conversation===next.conversation&&prior.overlay===next.overlay)return;
  if(prior?.overlay&&!overlay)history.replaceState(next,'');
  else history.pushState(next,'');
}
function restoreNavigation(entry){
  if(!data||!navigationSession)return;
  const sameSession=entry?.relay===navigationSession;
  navigationRestoring=true;
  try{
    if(sameSession&&entry.screen===page&&entry.conversation===conversation){
      closeModal();
      if(entry.overlay)history.replaceState(currentNavigation(),'');
    }else{
      const next=sameSession&&entry.screen?entry.screen:'jobs';
      setPage(next);
      if(next==='support'&&entry.conversation&&jobById(entry.conversation))setThread(jobById(entry.conversation));
      if(navigationGuard&&(!sameSession||entry.home)){
        history.replaceState({relay:navigationSession,home:true},'');
        history.pushState(currentNavigation(),'');
      }else if(entry?.overlay)history.replaceState(currentNavigation(),'');
    }
  }finally{navigationRestoring=false}
}
function setPage(id){
  if(page==='live'&&id!=='live')stopPlayback();
  page=id;query=id==='jobs'&&inOffice()?boardQuery:'';inboxFilter='';conversation='';closeModal(false);render();
  recordNavigation();
  root.querySelector('h1')?.setAttribute('tabindex','-1');
  root.querySelector('h1')?.focus();
  if(page==='activity')loadActivity();
  if(page==='pay')loadPay();
  if(fleetPageOpen())refreshTrip();
}
const compareJobSchedule=(a,b)=>(a.workDate||'').localeCompare(b.workDate||'')||a.due.localeCompare(b.due);
const driverWorkOrder=(a,b)=>Number(b.step>0)-Number(a.step>0)||compareJobSchedule(a,b)||b.step-a.step;
let boardDriver='',boardDay='',boardView='list',boardQuery='';
const jobFilters=[['open','Open jobs','jobs'],['transit','In transit','route'],['flagged','Needs attention','attention'],['delivered','Delivered','done']];
const jobStates={open:job=>job.step<4,transit:job=>job.step===3,flagged:job=>hasAttention(job),delivered:job=>job.step===4,all:()=>true};
const dayLabel=day=>day&&Number.isFinite(Date.parse(day+'T12:00:00Z'))?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'}).format(new Date(day+'T12:00:00Z')):'';
const boardDate=job=>job.workDate||(data.previewOnly?(job.completion?.at?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(job.completion.at):jobDate()):'');
const boardScope=()=>data.jobs.filter(job=>(!boardDriver||job.driver===boardDriver)&&(!boardDay||boardDate(job)===boardDay)&&matches(job));
const boardOrder=(a,b)=>boardDate(a).localeCompare(boardDate(b))||a.due.localeCompare(b.due)||a.id.localeCompare(b.id);
function boardStats(scope){
  return jobFilters.map(([key,label,icon])=>'<button class="measure '+key+'" data-action="job-filter" data-id="'+key+'" aria-pressed="'+(jobsFilter===key)+'"><span class="stat-icon">'+glyph(icon)+'</span><span>'+label+'<strong>'+scope.filter(jobStates[key]).length+'</strong></span></button>').join('');
}
function driverOptions(){
  const ids=new Set(data.jobs.map(job=>job.driver).filter(Boolean));
  if(boardDriver)ids.add(boardDriver);
  return '<option value="">All drivers</option>'+[...ids].sort((a,b)=>name(a).localeCompare(name(b))).map(id=>'<option value="'+esc(id)+'"'+(id===boardDriver?' selected':'')+'>'+esc(name(id))+'</option>').join('');
}
function jobAlert(job){
  return hasAttention(job)?'<span class="job-alert">'+glyph('attention')+'Needs attention</span>':'';
}
function boardList(jobs){
  return '<table class="dispatch-table"><thead><tr><th>Vehicle</th><th>Route</th><th>Driver</th><th>Delivery due</th><th>Status</th><th><span class="sr">Details</span></th></tr></thead><tbody>'+
    jobs.map(job=>'<tr data-job="'+esc(job.id)+'"><td><div class="vehicle-cell"><strong>'+esc(job.car)+'</strong><small><b class="plate">'+esc(job.plate)+'</b> '+esc(job.id)+'</small></div></td>'+
      '<td><div class="leg"><span>'+esc(job.from)+'</span><span>'+esc(job.to)+'</span></div></td>'+
      '<td><div class="assigned"><span class="avatar">'+initials(name(job.driver))+'</span>'+esc(name(job.driver))+'</div></td>'+
      '<td><strong class="time">'+esc(job.due)+'</strong><small>'+esc(dayLabel(boardDate(job))||'Date pending')+'</small></td><td>'+status(job)+jobAlert(job)+'</td>'+
      '<td><button class="open-record" data-action="detail" data-id="'+esc(job.id)+'" aria-label="Open '+esc(job.id)+'">Open</button></td></tr>').join('')+'</tbody></table>';
}
function schedule(jobs){
  const events=jobs.flatMap(job=>[false,true].map(drop=>({job,drop,at:drop?job.due:job.pick,day:boardDate(job)})))
    .sort((a,b)=>a.day.localeCompare(b.day)||a.at.localeCompare(b.at)||a.job.id.localeCompare(b.job.id)||Number(a.drop)-Number(b.drop));
  return '<div class="agenda">'+events.map(({job,at,day,drop},i)=>
    (events[i-1]?.day!==day?'<h3>'+esc(dayLabel(day)||'Date pending')+'</h3>':'')+
    '<button data-action="detail" data-id="'+esc(job.id)+'"><strong class="time">'+esc(at)+'</strong><span class="stop-kind '+(drop?'drop':'')+'">'+(drop?'Delivery':'Collection')+'</span><span><strong>'+esc(drop?job.to:job.from)+'</strong><small>'+esc(job.car+' · '+job.plate)+'</small></span><span>'+esc(name(job.driver))+'<small>'+esc(job.id)+'</small></span><span>'+((drop?job.step===4:job.step>=2)?pill('Complete','green'):status(job))+jobAlert(job)+'</span></button>').join('')+'</div>';
}
function boardOutput(scope){
  const rows=scope.filter(jobStates[jobsFilter]).sort(boardOrder);
  const count=rows.length+' '+(rows.length===1?'job':'jobs');
  const clear=boardDay||boardDriver||query||jobsFilter!=='open';
  return '<div class="board-meta"><strong aria-live="polite">'+count+'</strong><span> '+(boardView==='list'?'by delivery time':'· '+rows.length*2+' scheduled stops')+'</span>'+
    (clear?button('Reset filters','reset-board','','link'):'')+'</div>'+
    (rows.length?(boardView==='list'?boardList(rows):schedule(rows)):'<div class="no-jobs">'+glyph('search')+'<h3>No matching jobs</h3><p>'+(clear?'Try another driver, date or search term.':'New assignments will appear here.')+'</p></div>');
}
function refreshBoard(){
  const scope=boardScope();
  updateList('#board-metrics',boardStats(scope));
  updateList('#office-job-rows',boardOutput(scope));
  const select=root.querySelector('#board-driver');
  if(select&&select!==document.activeElement)updateList('#board-driver',driverOptions());
  const all=root.querySelector('[data-id="all"][data-action="job-filter"]');
  all?.setAttribute('aria-pressed',String(jobsFilter==='all'));
}
function officeJobsPage(){
  const scope=boardScope();
  return '<header class="board-title"><h1>Jobs</h1><button class="primary" data-action="edit" data-id="">'+glyph('plus')+'New job</button></header>'+
    '<div id="board-metrics" class="metrics" role="group" aria-label="Filter jobs by status">'+boardStats(scope)+'</div>'+
    '<section class="panel board"><div class="board-tools"><label class="job-search">'+glyph('search')+'<input id="office-jobs-search" type="search" autocomplete="off" aria-label="Search jobs" value="'+esc(query)+'" placeholder="Search vehicles, clients, routes…"></label>'+
    '<select id="board-driver" aria-label="Filter by driver">'+driverOptions()+'</select><input id="board-day" type="date" aria-label="Filter by job date" value="'+esc(boardDay)+'">'+
    '<button class="all-jobs" data-action="job-filter" data-id="all" aria-pressed="'+(jobsFilter==='all')+'">All jobs</button>'+
    '<div class="switcher">'+[['list','List'],['timeline','Schedule']].map(([key,label])=>'<button data-action="board-view" data-id="'+key+'" aria-pressed="'+(boardView===key)+'">'+glyph(key)+label+'</button>').join('')+'</div></div>'+
    '<div id="office-job-rows">'+boardOutput(scope)+'</div></section>';
}
const hasAttention=job=>Boolean(job.issue||job.warning);
const newestAttention=job=>job.attentionHistory?.at(-1);
const canUndoAttention=job=>{
  const latest=newestAttention(job);
  return owner()&&latest&&latest.kind!=='Undid issue change'&&Boolean(latest.before.issue||latest.before.warning);
};
function reviewFilters(){
  const active=openReviews(),escalated=active.filter(item=>item.escalation).length;
  return [['open','Active',active.length],['escalated','Escalated',escalated],['resolved','Resolved',(data.reviews||[]).length-active.length]];
}
function reviewControls(item){
  if(item.type==='job')return button('View history','attention-history',item.jobId,'link');
  if(item.type!=='incident'||item.recordResolved)return '';
  return item.acknowledged?'':button('Acknowledge','incident-ack',item.recordId);
}
const reviewById=id=>(data.reviews||[]).find(item=>item.id===id);
const reviewDiscussion=id=>(data.reviewDiscussions||[]).find(item=>item.id===id);
const reviewTypes={job:'Job issue',work:'Work record',incident:'Driver incident',support:'Support request'};
const unreadReview=item=>item.messages.some(message=>message.side==='office'&&message.id>item.readThrough);
function reviewStatus(item){
  if(item.resolved)return pill('Resolved','green');
  if(item.discussion)return item.discussion.side==='driver'?pill('Driver replied','green'):pill('Awaiting driver','blue');
  return item.acknowledged?pill('Acknowledged','blue'):pill('Needs review','amber');
}
function reviewRows(){
  const list=(data.reviews||[]).filter(item=>attentionFilter==='resolved'?item.resolved:!item.resolved&&(attentionFilter!=='escalated'||item.escalation));
  list.sort((a,b)=>attentionFilter==='resolved'?(b.resolvedAt||0)-(a.resolvedAt||0):
    Number(b.type==='incident')-Number(a.type==='incident')||Number(Boolean(b.escalation))-Number(Boolean(a.escalation))||(b.at||0)-(a.at||0));
  return list.map(item=>{
    const details=[reviewTypes[item.type],item.jobId,item.staffId?name(item.staffId):'',item.at?date.format(item.at):''].filter(Boolean).join(' · ');
    const escalation=item.escalation?'<div class="review-escalation"><strong>Escalated by '+esc(item.escalation.by)+'</strong><p>'+esc(item.escalation.note)+'</p></div>':'';
    return '<article class="attention-row"><div><h3>'+esc(item.title)+'</h3><small>'+esc(details)+'</small>'+(item.description?'<p>'+esc(item.description)+'</p>':'')+
      (item.by?'<small>Resolved by '+esc(item.by)+(item.resolvedAt?' · '+esc(date.format(item.resolvedAt)):'')+'</small>':'')+
      (item.note?'<p>'+esc(item.note)+'</p>':'')+escalation+'</div><div class="actions">'+reviewStatus(item)+button('Open review','open-review',item.id,'primary')+
      (!owner()&&!item.resolved&&!item.escalation?button('Escalate to owner','escalate-review',item.id,'link'):'')+'</div></article>';
  }).join('')||'<p class="empty">No '+(attentionFilter==='open'?'active':attentionFilter)+' reviews.</p>';
}
function attentionPage(){
  const controls='<label>Show <select id="attention-filter">'+reviewFilters().map(([key,label,count])=>'<option value="'+key+'"'+(attentionFilter===key?' selected':'')+'>'+label+' ('+count+')</option>').join('')+'</select></label>';
  const summary=owner()?'Review escalations when they arrive and check other dispatch items here.':'Review driver issues, exceptions and requests. Escalate items that need an owner decision.';
  return intro('Reviews',summary)+panel('Review queue',controls,'<div class="panelbody" id="review-rows">'+reviewRows()+'</div>','attention-panel');
}
function reviewMessages(discussion){
  if(!discussion?.messages.length)return '<p class="muted">No messages yet.</p>';
  return '<ol class="review-messages">'+discussion.messages.map(message=>'<li class="'+(message.side==='office'?'from-office':'from-driver')+'"><div><strong>'+esc(message.by)+'</strong><small>'+esc(date.format(message.at))+'</small></div><p>'+esc(message.text)+'</p></li>').join('')+'</ol>';
}
function markReviewRead(discussion){
  if(inOffice()||!discussion||!unreadReview(discussion)||readingReview||document.hidden)return;
  const through=discussion.messages.at(-1).id;
  readingReview=discussion.id;
  api('/api/action',{action:'review-read',id:discussion.id,through}).then(()=>refresh()).catch(()=>{}).finally(()=>readingReview='');
}
function openReview(id){
  const discussion=reviewDiscussion(id),item=inOffice()?reviewById(id):null;
  if(!item&&!discussion)return;
  const job=jobById(item?.jobId),driver=item&&person(item.staffId);
  const subject=[item?reviewTypes[item.type]:'Office review request',item?.jobId||discussion?.jobId,driver?.name].filter(Boolean).join(' · ');
  const recentSupport=item?.type==='support'?(data.threads[item.jobId]?.messages||[]).filter(message=>message.side!=='assistant').slice(-5):[];
  const context=job?'<p><strong>'+esc(job.car)+'</strong> · '+esc(job.plate)+' · '+esc(job.from+' → '+job.to)+'</p>':'';
  const conversationContext=recentSupport.length?'<details><summary>Recent inbox messages</summary><ul>'+recentSupport.map(message=>'<li><strong>'+esc(message.name)+'</strong> '+esc(message.text)+'</li>').join('')+'</ul></details>':'';
  const evidence=item?'<section class="review-case-section"><div class="review-section-head"><h3>Review evidence</h3><span id="review-case-status">'+reviewStatus(item)+'</span></div><small>'+esc(subject)+'</small>'+
    context+(item.description?'<p>'+esc(item.description)+'</p>':'')+conversationContext+'<div class="actions">'+reviewControls(item)+'</div></section>':'<p class="muted">'+esc(subject)+'</p>';
  const mayWrite=item?!item.resolved&&driver?.active&&driver.role==='driver':!discussion.closed;
  const hasMessages=Boolean(discussion?.messages.length);
  const write=mayWrite?form(item?'review-question':'review-reply',hide('id',id)+
    area(item?(hasMessages?'Follow-up question':'What needs explaining?'):'Your response','message','',1200,true),item?(hasMessages?'Send follow-up':'Ask driver'):'Send response'):'';
  const conversation='<section class="review-case-section"><h3>'+ (item?'Driver discussion':'Messages from the office')+'</h3><div id="review-discussion" role="log" aria-label="Review messages">'+reviewMessages(discussion)+'</div>'+write+'</section>';
  let close='';
  if(item?.resolved){
    close='<section class="review-case-section"><h3>Decision</h3><p>'+esc(item.decision||'Resolved')+'</p>'+
      (item.by?'<small>'+esc(item.by)+(item.resolvedAt?' · '+esc(date.format(item.resolvedAt)):'')+'</small>':'')+(item.note?'<p>'+esc(item.note)+'</p>':'')+'</section>';
  }else if(item){
    const requiresAck=item.type==='incident'&&!item.acknowledged&&!item.recordResolved;
    const pending=discussion?.messages.at(-1)?.side==='office';
    close='<section class="review-case-section"><h3>Record a decision</h3>'+(requiresAck?'<p class="muted">Acknowledge the incident before closing it.</p>':form('review-decision',hide('id',id)+hide('revision',newestAttention(job||{})?.revision||0)+
      '<label>Outcome<select name="outcome" required><option value="">Choose an outcome</option>'+(data.reviewDecisions||[]).map(outcome=>'<option>'+esc(outcome)+'</option>').join('')+'</select></label>'+
      '<label><span id="review-reason-label">'+(pending?'Reason for closing without a reply':'Evidence and reasoning')+'</span><textarea name="note" rows="2" maxlength="700" required></textarea></label>'+
      '<label class="choice" id="review-without-reply"'+(pending?'':' hidden')+'><input type="checkbox" name="withoutReply"'+(pending?'':' disabled')+'>Close before the driver replies</label>','Save decision'))+'</section>';
  }else if(discussion.closed)close='<p class="muted">This review is closed.</p>';
  show('review-case',id,item?.title||discussion.title,'<div class="review-case">'+evidence+conversation+close+'</div>');
  if(!item)markReviewRead(discussion);
}
function syncReviewDialog(){
  if(!modal.open||modalKind!=='review-case')return;
  const discussion=reviewDiscussion(modalId),history=modal.querySelector('#review-discussion');
  if(history){
    const markup=reviewMessages(discussion);
    if(history.innerHTML!==markup)history.innerHTML=markup;
  }
  const status=modal.querySelector('#review-case-status'),item=inOffice()?reviewById(modalId):null;
  if(status&&item&&status.innerHTML!==reviewStatus(item))status.innerHTML=reviewStatus(item);
  const closeWithoutReply=modal.querySelector('#review-without-reply');
  if(closeWithoutReply){
    const pending=discussion?.messages.at(-1)?.side==='office';
    closeWithoutReply.hidden=!pending;
    const checkbox=closeWithoutReply.querySelector('input');
    checkbox.disabled=!pending;
    if(!pending)checkbox.checked=false;
    const label=modal.querySelector('#review-reason-label');
    const text=pending?'Reason for closing without a reply':'Evidence and reasoning';
    if(label.textContent!==text)label.textContent=text;
  }
  if(discussion?.closed&&(!inOffice()||item?.resolved)&&modal.querySelector('[data-form="review-reply"], [data-form="review-decision"]'))openReview(modalId);
  if(!inOffice())markReviewRead(discussion);
}
function attentionState(snapshot){
  return [snapshot.issue,snapshot.warning?.text===snapshot.issue?'':snapshot.warning?.text].filter(Boolean).join(' · ')||'No open issue';
}
function attentionHistory(job){
  const latest=newestAttention(job);
  const activity=[...(job.attentionHistory||[])].reverse().map(event=>'<li><strong>'+esc(event.kind)+'</strong><small>'+esc(event.by)+' · '+esc(date.format(event.at))+'</small>'+
    (event.note?'<p>'+esc(event.note)+'</p>':'')+'<dl><div><dt>Before</dt><dd>'+esc(attentionState(event.before))+'</dd></div><div><dt>After</dt><dd>'+esc(attentionState(event.after))+'</dd></div></dl></li>').join('');
  show('attention',job.id,'Issue history · '+job.id,'<div class="form"><p><strong>'+esc(job.car)+'</strong> '+(hasAttention(job)?pill('Open','amber'):pill('Resolved','green'))+'</p>'+
    '<p>'+esc(attentionState({issue:job.issue,warning:job.warning}))+'</p><div class="actions">'+
    (hasAttention(job)?button('Edit issue','update-issue',job.id)+button('Resolve issue','resolve',job.id,'primary'):'')+
    (canUndoAttention(job)?button('Undo last change','confirm-undo',job.id):'')+'</div>'+
    (latest?'<ol class="attention-history" aria-label="Issue activity">'+activity+'</ol>':'<p class="muted">No changes have been logged for this issue yet.</p>')+'</div>');
}
function issueForm(job,mode){
  const resolve=mode==='resolve';
  show('issue-form',job.id,resolve?'Resolve issue':'Edit issue',form(mode,hide('id',job.id)+hide('revision',newestAttention(job)?.revision||0)+
    (resolve?'<p>'+esc(job.issue||job.warning?.text)+'</p>':area('Issue description','issue',job.issue||job.warning?.text,500))+
    area(resolve?'What was done? (optional)':'Reason for change (optional)','note','',500),resolve?'Mark resolved':'Save issue'));
}
function undoForm(job){
  const latest=newestAttention(job);
  if(!canUndoAttention(job))return;
  show('undo-issue',job.id,'Undo last issue change',form('undo-issue',hide('id',job.id)+hide('revision',latest.revision)+
    '<p>Undo <strong>'+esc(latest.kind.toLowerCase())+'</strong> by '+esc(latest.by)+' and restore the previous issue state.</p>'+
    '<p class="collection-alert">'+esc(attentionState(latest.before))+'</p>','Restore previous state'));
}
function jobMatches(job,value){
  const normal=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const terms=value.trim().split(/\s+/).map(normal);
  const fields=[job.plate,job.car,job.id,job.client,job.from,job.to,job.collectionAddress,job.deliveryAddress,name(job.driver)].map(normal);
  return terms.every(term=>fields.some(field=>field.includes(term)));
}
const matches=job=>jobMatches(job,query);
function googleDirections(destination){
  const params=new URLSearchParams({api:'1',destination:destination.replace(/\s*\n\s*/g,', '),travelmode:'driving',dir_action:'navigate'});
  return 'https://www.google.com/maps/dir/?'+params;
}
function nextStop(job){
  const delivery=job.step>=2;
  return {label:delivery?'Drop-off':'Collection',address:delivery?job.deliveryAddress:job.collectionAddress,
    town:delivery?job.to:job.from,time:delivery?job.due:job.pick};
}
function navigationLink(job){
  if(job.step===4)return '';
  const stop=nextStop(job),destination=stop.address||stop.town;
  const label=(stop.address?'Navigate to ':'Directions to ')+stop.label.toLowerCase()+' with Google Maps';
  return destination?'<a class="primary action-link" href="'+esc(googleDirections(destination))+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(label)+'">Open Google Maps</a>':'';
}
const nextDriverAction=job=>['Start collection','Mark collected','Start delivery','Mark delivered'][job.step];
function deliveryEvidence(job){
  return [!job.handovers?.Delivery?.length&&'handover confirmation',!job.photos?.some(photo=>photo.stage==='Delivery')&&'condition photo'].filter(Boolean);
}
function driverJobs(){
  const active=data.jobs.filter(job=>job.step<4).sort(driverWorkOrder),job=active[0];
  const completed=data.jobs.filter(job=>job.step===4).sort((a,b)=>compareJobSchedule(b,a));
  const row=item=>'<li class="driver-job-row"><div><h3>'+esc(item.car)+'</h3><p>'+esc(item.plate+' · '+item.from+' → '+item.to)+'</p><small>'+esc((item.workDate?dayLabel(item.workDate)+' · ':'')+'Due '+item.due)+'</small></div><div>'+status(item)+button('Details','detail',item.id,'link')+'</div></li>';
  const history=completed.length?'<details class="panel driver-completed"><summary>Completed deliveries ('+completed.length+')</summary><ul>'+completed.map(row).join('')+'</ul></details>':'';
  if(!job)return '<div class="panel driver-current"><p class="empty">No deliveries are waiting for you.</p></div>'+history;
  const stop=nextStop(job);
  const stageLabels=['Assigned','Collecting','Collected','In transit','Delivered'];
  const progress='<ol class="milestones" aria-label="Delivery progress">'+stageLabels.map((label,i)=>'<li class="'+(i<=job.step?'reached':'')+'"'+(i===job.step?' aria-current="step"':'')+'>'+label+'</li>').join('')+'</ol>';
  const opposite=job.step>=2?'Collected from '+job.from+' · Scheduled '+job.pick:'Deliver to '+job.to+' by '+job.due;
  return '<article id="driver-current" class="panel driver-current"><header><div><small>'+(job.step?'Current delivery':'Next delivery')+' · '+esc(job.id)+'</small><h2>'+esc(job.car)+'</h2><b class="plate">'+esc(job.plate)+'</b></div>'+status(job)+'</header>'+progress+
    '<div class="driver-stop"><div><strong>'+glyph('pin')+esc(stop.label)+'</strong><address>'+esc(stop.address||stop.town)+'</address></div><div><small>'+esc((job.workDate?dayLabel(job.workDate)+' · ':'')+(job.step>=2?'Deliver by':'Collect at'))+'</small><strong class="driver-stop-time">'+esc(stop.time)+'</strong></div></div>'+
    '<small class="other-stop">'+esc(opposite)+'</small>'+
    (!stop.address?'<p class="muted">Only the town is recorded. Confirm the full address with dispatch before setting off.</p>':'')+
    (job.warning?'<p class="collection-alert" role="alert">'+esc(job.warning.text)+'</p>':'')+
    '<div class="driver-next-actions">'+navigationLink(job)+button(nextDriverAction(job),'step',job.id,'soft')+'</div>'+
    (job.step===3?'<small class="evidence-note">'+(deliveryEvidence(job).length?'Before leaving, record the '+deliveryEvidence(job).join(' and ')+'.':'Delivery confirmation and photo saved.')+'</small>':'')+
    '<div class="actions driver-job-tools">'+[['proof','Record handover','driver-handover'],['jobs','Job details','detail'],['support','Message dispatch'+(incoming(job).length?' ('+incoming(job).length+')':''),'thread']].map(([key,label,action])=>'<button class="link" data-action="'+action+'" data-id="'+esc(job.id)+'">'+glyph(key)+esc(label)+'</button>').join('')+'</div>'+
    '<small>Use while parked. Tracking may pause when Maps is open.</small></article>'+
    (active.length>1?'<section class="panel driver-upcoming"><div class="panelhead"><h2>Other assigned deliveries</h2></div><ul>'+active.slice(1).map(row).join('')+'</ul></section>':'')+
    history;
}
function jobsPage(){
  if(inOffice())return officeJobsPage();
  return '<div class="driver-dispatch"><header class="driver-page-title"><h1>My deliveries</h1>'+pill(data.shift?'On shift':'Off shift',data.shift?'green':'')+'</header>'+driverSafety()+
    '<div class="driver-jobs">'+driverJobs()+'</div></div>';
}
function driverSafety(){
  const recent=(data.incidents||[])[0];
  const reportStatus=recent?'<p role="status">'+esc(recent.id)+' · '+esc(recent.status==='open'?'Report sent. Waiting for the office to acknowledge it.':recent.status==='acknowledged'?'The office acknowledged your report.':'The office marked your report resolved.')+'</p>':'';
  return '<section class="driver-safety card">'+(reportStatus||(activeReadiness()?'':'<small id="driver-sharing-status">'+esc(sharingStatus())+'</small>'))+
    '<div class="actions">'+(data.shift||activeReadiness()?button('Shift controls','page','shifts','link'):clockButton())+button('Urgent help','report-incident','','link')+'</div></section>';
}
function sharingStatus(){
  if(!data.shift)return 'Clock on to share your location and record delivery mileage.';
  if(!sharingLocation())return data.previewOnly?'Try live sharing using sample locations.':'Share your location with dispatch during a job.';
  if(!lastSuccessfulLive||Date.now()-lastSuccessfulLive>=75000)return 'Waiting for a GPS fix. Keep Relay open.';
  return 'Last shared at '+when.format(lastSuccessfulLive)+'. Keep Relay open for updates.';
}
function updateSharingStatus(){
  const label=root.querySelector('#driver-sharing-status');
  if(label)label.textContent=sharingStatus();
}
function liveDescription(fix){
  return fix?(fix.fresh?'Live · '+when.format(fix.at):'Last known · '+date.format(fix.at))+' · ±'+fix.accuracy+' m'+
    (fix.fresh&&Number.isFinite(fix.speedMps)?' · '+speedLabel(fix.speedMps):''):'Location unavailable';
}
const speedLabel=speed=>Number.isFinite(speed)?Math.round(speed*2.236936)+' mph':'Speed unavailable';
function fleetPoints(){
  const points=Object.entries(data.livePositions||{}).map(([id,fix])=>({...fix,key:id,label:name(id),selected:selectedDriver===id}));
  for(const incident of data.incidents||[]){
    if(incident.status!=='resolved'&&incident.fix)points.push({...incident.fix,key:incident.id,label:name(incident.driver),urgent:true});
  }
  return points;
}
const fleetPageOpen=()=>page==='live';
function redrawFleet(){
  if(!fleetPageOpen()||!data||!inOffice())return;
  const canvas=root.querySelector('#fleet-map');
  bindFleetMap(canvas,redrawFleet);
  const playback=playbackTime!==null;
  const points=playback?[]:fleetPoints();
  const fix=playback?fixAtTime(fleetTrip?.points||[],playbackTime,fleetTrip?.gapMs):null;
  if(fix)points.push({...fix,label:'Playback',playback:true});
  const road=fleetTrip?.road;
  drawFleetMap(canvas,points,road?.shape||[],road?.complete?[]:fleetTrip?.points||[]);
}
function clockButton(){
  return button(data.shift?'Clock off':'Clock on',data.shift?'clock-out':'clock-in','','primary');
}
function shiftsPage(){
  const history=(data.shiftHistory||[]).map(shift=>{
    const minutes=Math.max(0,Math.floor(((shift.outAt||Date.now())-shift.inAt)/60000));
    return '<li class="event"><div><strong>'+esc(shift.user===data.user.id?data.user.name:name(shift.user))+'</strong><small>'+esc(date.format(shift.inAt))+' to '+esc(shift.outAt?date.format(shift.outAt):'On shift')+'</small><small>'+Math.floor(minutes/60)+'h '+(minutes%60)+'m</small></div></li>';
  }).join('');
  const flags=(data.workFlags||[]).map(flag=>'<article class="attention-row"><div><h3>'+esc(flag.kind)+'</h3><small>'+esc(flag.worker===data.user.id?data.user.name:name(flag.worker))+' · '+esc(flag.scheduled?'Due '+flag.scheduled:date.format(flag.at))+(flag.jobId?' · '+esc(flag.jobId):'')+'</small>'+
    (flag.review?'<p>'+esc(flag.review.note)+'</p><small>Reviewed by '+esc(flag.review.by)+'</small>':'')+'</div><div class="actions">'+pill(flag.review?'Reviewed':'Needs review',flag.review?'green':'amber')+'</div></article>').join('');
  const controls='<div class="actions">'+(!inOffice()?button('My pay','page','pay','link'):'')+clockButton()+'</div>';
  const sharing=!inOffice()?'<div class="callout"><span id="driver-sharing-status">'+esc(sharingStatus())+'</span>'+
    (data.shift?button(sharingLocation()?'Stop sharing':data.previewOnly?'Share sample location':'Share location','live-toggle'):'')+'</div>':'';
  const header=intro(inOffice()?'Shifts':'Shift',data.shift?'Clocked on since '+when.format(data.shift.inAt)+'.':'You’re clocked off.',controls);
  const historyPanel=panel('Shift history','','<ul class="panelbody fleet-list">'+(history||'<li class="empty">No shifts recorded.</li>')+'</ul>');
  return header+(inOffice()?historyPanel:sharing+'<div class="split">'+historyPanel+
    panel('Work record exceptions','','<div class="panelbody">'+(flags||'<p class="empty">No exceptions recorded.</p>')+'</div>')+'</div>');
}
function fleetPage(){
  const open=(data.incidents||[]).filter(item=>item.status!=='resolved');
  const openCount=open.filter(item=>item.status==='open').length;
  const incidentCards=[...open,...(data.incidents||[]).filter(item=>item.status==='resolved').slice(0,5)].map(item=>{
    const last=item.history?.at(-1);
    return '<article class="attention-row" id="incident-'+esc(item.id)+'" tabindex="-1"><div><h3>'+esc(item.kind)+' · '+esc(name(item.driver))+'</h3><small>'+esc(item.id)+' · '+esc(date.format(item.at))+'</small>'+
      (item.where?'<p>'+esc(item.where)+'</p>':'')+(item.details?'<p>'+esc(item.details)+'</p>':'')+
      '<small>'+esc(item.fix?'Reported GPS · '+when.format(item.fix.at)+' · ±'+item.fix.accuracy+' m':'No GPS fix shared')+'</small>'+
      (last?'<small>'+esc(last.status+' by '+last.by)+(last.note?' · '+esc(last.note):'')+'</small>':'')+
      '</div><div class="actions">'+pill(item.status==='open'?'New':item.status==='acknowledged'?'Acknowledged':'Resolved',item.status==='open'?'amber':'')+
      (item.fix&&item.status!=='resolved'?button('Show on map','map-focus',item.id,'link')+button('Copy GPS fix','copy-incident-fix',item.id,'link'):'')+'</div></article>';
  }).join('');
  return intro('Live map',data.previewOnly?'Sample driver locations and recorded routes.':'Locations refresh as drivers share them. Check the timestamp before using a fix.')+
    '<div class="split fleet-layout">'+fleetMapPanel()+'<div id="fleet-drivers">'+fleetDrivers()+'</div></div>'+
    '<div id="fleet-incidents">'+panel('Driver incident locations',openCount?pill(openCount+' new','amber'):'','<div class="panelbody">'+(incidentCards||'<p class="empty">No incident locations reported.</p>')+'</div>')+'</div>';
}
function fleetDrivers(){
  const drivers=data.people.filter(person=>person.role==='driver'&&person.active).sort((a,b)=>Number(b.clockedOn)-Number(a.clockedOn)||a.name.localeCompare(b.name)).map(person=>{
    const fix=data.livePositions?.[person.id];
    return '<li class="event"><div><button class="link" type="button" data-action="select-driver" data-id="'+esc(person.id)+'" aria-pressed="'+(selectedDriver===person.id)+'">'+esc(person.name)+'</button><small>'+esc(liveDescription(fix))+'</small></div>'+pill(person.clockedOn?'On shift':'Off shift',person.clockedOn?'green':'')+'</li>';
  }).join('');
  return panel('Drivers','','<ul class="panelbody fleet-list">'+(drivers||'<li class="empty">No active drivers.</li>')+'</ul>');
}
function fleetRouteSummary(){
  const job=fleetTrip&&jobById(fleetTrip.id),driver=person(selectedDriver),fix=data.livePositions?.[selectedDriver];
  if(!driver&&!job)return '<div class="map-selection"><p>Choose a delivery or driver to see their location and recorded route.</p></div>';
  const trip=job?.trip,jobLocation=job?.location?'<small>Last town reported '+esc(job.location)+'</small>':'';
  const routeStatus=trip?.pointCount?mileage(trip)+(trip.endedAt?' · Completed journey':' · Journey in progress'):
    job?.step>=2?'No route points received':'Delivery route starts at collection';
  const road=fleetTrip?.road;
  const coverage=road&&!road.complete?'<small>'+(Number.isFinite(road.metres)?
    'Partial road match. Unmatched segments are excluded from road mileage.':'No reliable road match was found.')+'</small>':
    fleetTrip?.coverageIncomplete?'<small>GPS gaps in this journey.</small>':'';
  const unmatched=job&&trip?.pointCount&&fleetTrip?.loaded&&!road?'<small>Showing GPS fixes. '+
    (fleetTrip.matchingAvailable?'Road matching is available after delivery.':'Road matching is unavailable in this workspace.')+'</small>':'';
  const matchButton=fleetTrip?.matchingAvailable&&trip?.endedAt&&trip.pointCount>=2&&!road?.complete?
    button('Match recorded route','match-road',job.id):'';
  return '<div class="map-selection"><div><strong>'+esc(job?job.car+' · '+job.id:driver.name)+'</strong><small>'+esc((job?name(job.driver)+' · ':'')+liveDescription(fix))+'</small>'+
    (job?'<small>'+esc(job.from+' → '+job.to+' · '+routeStatus)+'</small>'+jobLocation:'')+
    (fleetTrip?.sample?'<small>Simulated journey on mapped roads.</small>':'')+coverage+unmatched+'</div><div class="actions">'+matchButton+
    button('Show fleet','clear-route','','link')+'</div></div>';
}
function fleetRouteOptions(){
  const routes=data.jobs.filter(job=>job.trip?.pointCount).sort((a,b)=>Number(a.step===4)-Number(b.step===4)||compareJobSchedule(b,a));
  return '<option value="">Choose a delivery</option>'+routes.map(job=>'<option value="'+esc(job.id)+'">'+esc(job.id+' · '+job.car)+'</option>').join('');
}
function fleetMapPanel(){
  const control=(symbol,key,label)=>'<button type="button" class="map-control map-'+key+'" data-action="map-view" data-id="'+key+'" aria-label="'+label+'" title="'+label+'">'+symbol+'</button>';
  const controls='<div class="map-zoom" role="group" aria-label="Map zoom">'+control('+','in','Zoom in')+control('−','out','Zoom out')+control('⤢','fit','Fit map')+'</div>'+
    '<div class="map-pan" role="group" aria-label="Pan map">'+control('↑','north','Pan north')+control('←','west','Pan west')+control('→','east','Pan east')+control('↓','south','Pan south')+'</div>';
  const legend='<div class="fleet-legend"><span class="legend-live">Live</span><span class="legend-last">Last known</span><span class="legend-route">Matched road</span><span class="legend-incident">Incident</span></div>';
  const playback='<div class="journey-controls" id="journey-controls" hidden><div class="actions">'+button('Play journey','play-journey')+
    '<label>Playback speed <select id="journey-rate"><option value="10">10×</option><option value="30" selected>30×</option><option value="60">60×</option></select></label>'+
    '<span id="journey-status"></span></div><label>Journey timeline<input id="journey-slider" type="range" min="0" value="0" step="1"></label></div>';
  return panel('Driver locations','<label>Recorded route<select id="fleet-route">'+fleetRouteOptions()+'</select></label>','<div id="fleet-route-summary">'+fleetRouteSummary()+'</div>'+
    '<div class="map-stage"><canvas id="fleet-map" class="fleet-map" tabindex="0" aria-label="Driver map. Drag to pan, pinch or scroll to zoom. Keyboard arrow keys pan, plus and minus zoom."></canvas>'+controls+'</div>'+
    '<div class="map-footer">'+legend+'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></div>'+playback,'fleet-panel');
}
function reportIncident(){
  const open=(data.incidents||[]).find(item=>item.status!=='resolved');
  if(open){notify('The office already has '+open.id+'. Check its status on My deliveries.');return}
  incidentFix=null;
  const jobOptions=data.jobs.filter(job=>job.step<4).map(job=>'<option value="'+esc(job.id)+'">'+esc(job.id)+' · '+esc(job.car)+'</option>').join('');
  show('incident','','Request urgent help',
    '<div class="collection-alert"><strong>Immediate danger or injury?</strong> <a href="tel:999">Call 999</a><p>This form alerts your office team.</p></div>'+
    form('report-incident',kit.guidance()+
      (jobOptions?'<label>Related job<select name="jobId"><option value="">No related job</option>'+jobOptions+'</select></label>':'')+
      area('Where are you? Road, junction, landmark or postcode','where','',300)+area('What help do you need?','details','',700)+
      (data.shift&&(data.previewOnly||canLocate())?button(data.previewOnly?'Attach sample location':'Attach current location','attach-incident-fix'):'')+
      '<small id="incident-fix-status" role="status">'+(data.shift?'GPS is optional. If you’re sharing live location, Relay can use a recent fix.':'Enter a road or landmark. GPS stays off while clocked off.')+'</small>','Send report to office'));
}
async function attachIncidentFix(){
  const label=modal.querySelector('#incident-fix-status');
  label.textContent='Finding location…';
  try{
    const point=data.previewOnly?{lat:53.482,lon:-1.326,accuracy:20}:await getDeviceFix(10000);
    if(modalKind!=='incident'||!label.isConnected)return;
    incidentFix={point,at:Date.now()};
    label.textContent='Location attached · accuracy about '+Math.ceil(point.accuracy)+' m.';
  }catch(error){
    if(label.isConnected)label.textContent=locationFailure(error)+' You can still send the report.';
  }
}
function search(label){return '<div class="toolbar"><input class="filter" id="search" type="search" aria-label="'+label+'" placeholder="'+label+'" value="'+esc(query)+'"></div>'}
function vehicleRows(){
  const current=new Map();
  for(const job of [...data.jobs].sort((a,b)=>(a.step===4)-(b.step===4)||Number(b.id.slice(3))-Number(a.id.slice(3)))){
    const plate=job.plate.toUpperCase().replace(/\s/g,'');
    if(!current.has(plate))current.set(plate,job);
  }
  return '<div class="tablewrap" tabindex="0" role="region" aria-label="Vehicle register"><table><thead><tr>'+['Vehicle','Assigned driver','Client','Route','Status','Record'].map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+[...current.values()].filter(matches).map(job=>'<tr><td><strong>'+esc(job.plate)+'</strong><small>'+esc(job.car)+'</small></td><td>'+esc(name(job.driver))+'</td><td><strong>'+esc(job.client)+'</strong><small>'+esc(job.clientContact)+'</small></td><td>'+esc(job.from)+' → '+esc(job.to)+'</td><td>'+status(job)+'</td><td>'+button('Vehicle details','vehicle',job.id,'link')+'</td></tr>').join('')+'</tbody></table>'+(![...current.values()].some(matches)?'<p class="empty">No matching vehicles.</p>':'')+'</div>';
}
function vehiclesPage(){return intro('Vehicle register','Find a vehicle by registration, client, driver or route.')+panel('All vehicles',search('Search vehicles'),'<div id="search-results">'+vehicleRows()+'</div>')}
function inboxSections(){
  if(inOffice())return '';
  const items=[['support','Messages',unread()],['updates','Job updates',unreadUpdates()]];
  return '<div class="inbox-sections actions" role="group" aria-label="Inbox sections">'+items.map(([id,label,count])=>
    '<button class="soft" type="button" data-action="page" data-id="'+id+'" aria-pressed="'+(page===id)+'">'+label+(count?' · '+count:'')+'</button>').join('')+'</div>';
}
function updatesPage(){
  const requests=[...(data.reviewDiscussions||[])].sort((a,b)=>Number(a.closed)-Number(b.closed)||(b.messages.at(-1)?.at||0)-(a.messages.at(-1)?.at||0)).map(item=>
    '<article class="attention-row"><div><h3>'+esc(item.title)+'</h3><small>'+esc(item.jobId||'Work record')+'</small></div><div class="actions">'+
    (unreadReview(item)?pill('New message','amber'):item.closed?pill('Closed','green'):pill('Open','blue'))+button('Open review','open-review',item.id,'primary')+'</div></article>').join('');
  const cards=(data.jobUpdates||[]).map(update=>{
    const title=update.kind==='assigned'?'New job assigned':update.kind==='reassigned'?'Job reassigned':'Job details changed';
    const job=jobById(update.jobId);
    return '<article class="attention-row"><div><h3>'+esc(title)+' · '+esc(update.jobId)+'</h3><small>'+esc(update.by)+' · '+esc(date.format(update.at))+'</small>'+
      (update.changes.length?'<ul class="job-changes">'+update.changes.map(change=>'<li><strong>'+esc(change.label)+'</strong><p><small>Previous</small> <span>'+esc(change.before||'Not set')+'</span></p><p><small>Now</small> <span>'+esc(change.after||'Not set')+'</span></p></li>').join('')+'</ul>':'')+
      '</div><div class="actions">'+(!update.read?pill('Unread','blue'):'')+(job?button('Open job','detail',job.id,'link'):'')+
      (!update.read?button('Mark as read','read-job-update',update.id):'')+'</div></article>';
  }).join('');
  return intro('Inbox','Job changes and questions from the office.')+inboxSections()+
    panel('Review requests','','<div class="panelbody">'+(requests||'<p class="empty">No review requests.</p>')+'</div>','review-inbox')+
    panel('Job changes','','<div class="panelbody">'+(cards||'<p class="empty">No job updates yet.</p>')+'</div>');
}
function supportPage(){
  const list=[...data.jobs].filter(job=>{
    const thread=data.threads[job.id];
    if(!inOffice())return true;
    return thread&&(inboxFilter==='closed'?thread.status==='closed':inboxFilter==='unread'?incoming(job).length:thread.status!=='closed');
  }).sort((a,b)=>Number(Boolean(incoming(b).length))-Number(Boolean(incoming(a).length))||(data.threads[b.id]?.messages.at(-1)?.id||0)-(data.threads[a.id]?.messages.at(-1)?.id||0));
  const item=job=>{
    const thread=data.threads[job.id],count=incoming(job).length;
    const ownerName=thread?.owner?name(thread.owner):'Unassigned';
    return '<button type="button" class="inbox-item" data-action="thread" data-id="'+esc(job.id)+'" '+(job.id===conversation?'aria-current="true"':'')+'><strong>'+esc(inOffice()?name(job.driver):job.car)+'</strong><small>'+esc(job.plate)+' · '+esc(job.id)+'</small><small>'+esc(thread?.status==='closed'?'Closed':ownerName)+'</small>'+(count?pill(count+' unread','amber'):'')+'</button>';
  };
  const picked=jobById(conversation);
  const filters=inOffice()?'<label>Show <select id="inbox-filter"><option value="">Open conversations</option><option value="unread" '+(inboxFilter==='unread'?'selected':'')+'>Unread</option><option value="closed" '+(inboxFilter==='closed'?'selected':'')+'>Closed</option></select></label>':'';
  const thread=picked?threadView(picked):panel('Messages','','<p class="empty">Select a job conversation to see messages and reply.</p>');
  return intro('Inbox',inOffice()?'Reply to your drivers and share updates.':'Messages from dispatch.',inOffice()?button(data.user.available?'Go unavailable':'Go available','availability','','primary'):'')+
    inboxSections()+
    '<div class="inbox">'+panel('Conversations',filters,'<div class="inbox-list">'+(list.map(item).join('')||'<p class="empty">No conversations in this view.</p>')+'</div>')+thread+'</div>';
}
function threadView(job){
  const thread=data.threads[job.id];
  const messages=thread?.messages||[];
  const controls=inOffice()&&thread?.status!=='closed'?(!thread?.owner?button('Take conversation','claim',job.id,'link'):'')+button('Close conversation','close-chat',job.id,'link'):
    !inOffice()?button('Flag for dispatch','escalate',job.id,'link'):'';
  return panel(job.id+' · '+job.car,inOffice()?'':button('Job details','detail',job.id,'link'),'<div class="panelbody"><p class="muted">'+esc(thread?.owner&&inOffice()?'Handled by '+name(thread.owner):thread?.status==='closed'?'Conversation closed':data.online?'Office available':'Office offline · leave a message')+'</p><div id="message-log" class="chat" aria-label="Messages" role="log">'+(messages.map(message=>'<div class="msg '+(message.side===(inOffice()?'office':'driver')?'mine':'')+'"><strong>'+esc(message.name)+'</strong> <small>'+esc(when.format(message.at))+'</small><p>'+esc(message.text)+'</p></div>').join('')||'<p class="muted">No messages yet.</p>')+'</div><div class="actions">'+controls+'</div>'+form('send',hide('id',job.id)+area('Message','message','',1200),'Send message')+'</div>','inbox-thread');
}
function teamPage(){
  const people=data.people.map(person=>{
    const editControl=manage()&&person.role!=='owner'&&(owner()||person.role!=='admin')?button('Edit account','staff',person.id,'link'):'';
    const override=person.role==='driver'?button(person.override?.until>Date.now()?'Edit pickup override':'Pickup override','override-driver',person.id,'link'):'';
    const records=owner()?'<details class="optional-fields"><summary>Records and settings</summary><div class="actions">'+
      staffExportControl(person,'link')+
      staffExportControl(person,'link','json')+override+'</div></details>':'';
    return '<div class="event"><div><h3>'+esc(person.name)+'</h3><small>'+esc(roles[person.role])+'</small><div class="presence">'+
      pill(!person.active?'Access disabled':person.activeNow?'Active':'Inactive',person.active&&person.activeNow?'green':'')+
      (person.lastSeen?'<small>Last seen '+esc(date.format(person.lastSeen))+'</small>':'')+'</div>'+editControl+records+'</div></div>';
  }).join('');
  return intro('Team','Manage access and find staff records.',manage()?button('Add staff','staff','','primary'):'')+
    panel('Team directory','','<div class="panelbody">'+people+'</div>');
}
function staffExportPath(id,format){return '/api/staff-export?'+new URLSearchParams({staff:id,format})}
function staffExportControl(member,style,format='html'){
  const label=format==='html'?'Download report':'Raw JSON';
  return data.previewOnly?'<button type="button" class="'+style+'" data-action="download-staff" data-id="'+esc(member.id)+'" data-format="'+format+'">'+label+'</button>':
    '<a class="action-link '+style+'" href="'+esc(staffExportPath(member.id,format))+'" download aria-label="'+label+' for '+esc(member.name)+'">'+label+'</a>';
}
async function downloadPreviewStaff(id,format){
  const result=await api(staffExportPath(id,format));
  const html=format==='html';
  const url=URL.createObjectURL(new Blob([html?result.html:JSON.stringify(result,null,2)],{type:html?'text/html;charset=utf-8':'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download=html?result.filename:'relay-staff-'+result.records.account.username.replace(/[^a-z0-9._-]/gi,'-')+'.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const priced=pence=>pence==null?'Needs review':payCurrency.format(pence/100);
function hoursWorked(ms){
  const minutes=Math.floor(ms/60000);
  return Math.floor(minutes/60)+'h '+(minutes%60)+'m';
}
function describeRate(rate){
  if(!rate)return 'Rate needed';
  return rate.kind==='hourly'?priced(rate.hourlyPence)+'/hour':priced(rate.basePence)+' up to '+rate.firstMiles+' mi · '+priced(rate.extraPence)+'/extra mi';
}
function payTable(title,headers,rows,empty){
  return panel(title,'',rows.length?'<div class="tablewrap" tabindex="0" role="region" aria-label="'+esc(title)+'"><table><thead><tr>'+headers.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">'+esc(empty)+'</p>');
}
function payPerson(){return owner()?person(payStaff)||data.people.find(member=>member.role!=='owner')||data.user:data.user}
function mileageRows(){
  return data.jobs.filter(matches).sort((a,b)=>Number(b.step===4)-Number(a.step===4)||compareJobSchedule(b,a)).map(job=>
    '<tr><td><strong>'+esc(job.car)+'</strong><small>'+esc(job.id+' · '+job.plate)+'</small></td><td>'+esc(name(job.driver))+
    '</td><td>'+status(job)+'</td><td><button class="link" data-action="pay-mileage" data-id="'+esc(job.id)+'" aria-label="Record or edit mileage for '+esc(job.id)+'">Edit miles</button></td></tr>').join('')||
    '<tr><td colspan="4" class="empty">No jobs match your search.</td></tr>';
}
function mileagePanel(){
  const search='<label>Find a job<input type="search" id="mileage-search" value="'+esc(query)+'" placeholder="Vehicle, registration, job or driver"></label>';
  const table='<div class="tablewrap" role="region" aria-label="Job mileage" tabindex="0"><table><thead><tr>'+
    ['Vehicle','Driver','Status','Mileage'].map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody id="mileage-rows">'+mileageRows()+'</tbody></table></div>';
  return panel('Job mileage','','<div class="section-filters">'+search+'</div>'+table);
}
function payPage(){
  const tabs=inOffice()?'<div class="inbox-sections actions" role="group" aria-label="Payment sections">'+
    [['estimates',owner()?'Pay estimates':'My pay'],['mileage','Job mileage']].map(([key,label])=>
      '<button type="button" class="soft" data-action="payment-section" data-id="'+key+'" aria-pressed="'+(paySection===key)+'">'+label+'</button>').join('')+'</div>':'';
  const header=intro(inOffice()?'Payments':'My pay',owner()?'Manage rates, pay estimates and delivery mileage.':inOffice()?'Record delivery miles and review your own pay.':'See your delivery miles and estimated earnings before tax.');
  if(inOffice()&&paySection==='mileage')return header+tabs+mileagePanel();
  const member=payPerson(),today=jobDate(),driver=member.role==='driver';
  payFrom||=today.slice(0,7)+'-01';payTo||=today;
  const staff=owner()?'<label>Staff member<select id="pay-staff">'+data.people.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(person=>'<option value="'+esc(person.id)+'" '+(person.id===member.id?'selected':'')+'>'+esc(person.name)+'</option>').join('')+'</select></label>':'';
  const filter='<div class="panelbody"><div id="pay-filters" class="form pay-filters">'+staff+field('From','payFrom',payFrom,'id="pay-from" type="date"')+field('To','payTo',payTo,'id="pay-to" type="date"')+button('Refresh','pay-refresh')+'</div></div>';
  return header+tabs+
    panel('Pay period',owner()?'<div class="actions">'+button(driver?'Set mileage rate':'Set rate','pay-rate',member.id,'primary')+
      (driver?'':button('Record verified hours','pay-time',member.id))+button('Record proposed adjustment','pay-adjustment',member.id)+'</div>':'',filter)+
    '<div id="pay-results" class="pay-results">'+payResults()+'</div>';
}
function payResults(){
  if(!payRecords)return '<p class="empty" role="status">Loading pay records…</p>';
  if(payRecords.error)return '<p class="activity-error" role="alert">'+esc(payRecords.error)+'</p>';
  const {rates,days,shifts,hourly,deliveries,adjustments,exceptions,withdrawnTime,pending,grossPence,recordedMs,deliveryMiles}=payRecords;
  const driver=payRecords.staff.role==='driver';
  const summary=driver?[[deliveryMiles.toFixed(2)+' mi','Recorded delivery miles'],[priced(grossPence),'Estimated delivery pay before tax'],[deliveries.length,'Completed deliveries'],[pending,'Deliveries needing pay review']]:
    [[priced(grossPence),'Priced work before tax'],[hoursWorked(recordedMs),'Closed recorded and verified hours'],[deliveries.length,'Completed delivery records'],[pending,'Pay lines needing review']];
  const shiftRecords=payTable('Daily hours',['Date','Total','Of which verified'],days.map(day=>[esc(day.day),esc(hoursWorked(day.duration)),esc(hoursWorked(day.verified))]),'No closed hours in this period.')+
    payTable('Shift records',['Record','Clocked on','Clocked off','Hours in period'],shifts.map(shift=>[
      esc(shift.id)+(shift.reason?'<small>'+esc('Verified by '+shift.by+' · '+shift.reason)+'</small>'+(owner()?button('Withdraw','pay-withdraw-time',shift.id,'link'):''):''),
      esc(date.format(shift.inAt)),shift.outAt?esc(date.format(shift.outAt)):pill('Open','amber'),shift.outAt?esc(hoursWorked(shift.recordedMs)):'—']), 'No shifts in this period.')+
    (withdrawnTime.length?payTable('Withdrawn time entries',['Record','Dates','Reason'],withdrawnTime.map(shift=>[esc(shift.id),esc(date.format(shift.inAt)+' → '+date.format(shift.outAt)),esc(shift.withdrawal.reason)]),''):'');
  const relevantRates=driver?rates.filter(rate=>rate.kind==='mileage'):rates;
  return '<div class="stats">'+summary.map(([value,label])=>'<div class="card"><div class="metric">'+esc(value)+'</div><small>'+esc(label)+'</small></div>').join('')+'</div>'+
    (driver||deliveries.length?payTable('Delivery pay',['Job and date','Miles and evidence','Rate','Amount'],deliveries.map(line=>[
      '<strong>'+esc(line.id+' · '+line.car)+'</strong><small>'+esc(line.day||'Completion date needed')+'</small>',
      '<strong>'+esc(line.miles==null?'Mileage needs review':line.miles.toFixed(2)+' mi')+'</strong><small>'+esc(line.source+(line.extraMiles==null?'':' · '+line.extraMiles.toFixed(2)+' extra mi'))+'</small>'+(line.reason?'<small>'+esc(line.reason)+'</small>':'')+
        (owner()?button('Edit mileage','pay-mileage',line.id,'link'):''),esc(describeRate(line.rate)),esc(priced(line.pence))]),'No completed deliveries for this period.'):'')+
    (driver?'':shiftRecords+payTable('Hourly pay',['Date','Shift','Hours','Rate','Amount'],hourly.map(line=>[esc(line.day),esc(line.shiftId),esc(hoursWorked(line.duration)),esc(describeRate(line.rate)),esc(priced(line.pence))]),'No hourly pay lines in this period.'))+
    payTable('Proposed adjustments',['Date','Amount','Reason and authority','Status'],adjustments.map(item=>[esc(item.day),esc(priced(item.pence)),esc(item.reason)+(item.basis?'<small>'+esc(item.basis)+'</small>':'')+(item.flag?'<small>'+esc(item.flag)+'</small>':'')+'<small>'+esc('Recorded by '+item.by)+'</small>',
      item.withdrawal?pill('Withdrawn')+'<small>'+esc(item.withdrawal.reason)+'</small>':pill('Separate from gross','amber')+(owner()?button('Withdraw','pay-withdraw-adjustment',item.id,'link'):'')]),'No proposed adjustments in this period.')+
    payTable('Work record exceptions',['Date','Exception','Review'],exceptions.map(flag=>[esc(date.format(flag.at)),esc(flag.kind)+(flag.jobId?'<small>'+esc(flag.jobId)+'</small>':''),flag.review?esc(flag.review.note):pill('Needs review','amber')]),'No work record exceptions in this period.')+
    payTable(driver?'Mileage rate history':'Rate history',['Effective date','Rate','Recorded by'],relevantRates.slice().reverse().map(rate=>[esc(rate.from),esc(describeRate(rate)),esc(rate.by)+(rate.at?'<small>'+esc(date.format(rate.at))+'</small>':'')]),'No rates configured for this staff member.')+
    (driver?'<details class="panel optional-fields"><summary>Driver shift records</summary><p class="muted">For attendance and job review. Delivery miles determine pay.</p>'+
      (owner()?button('Record verified shift','pay-time',payRecords.staff.id):'')+shiftRecords+'</details>':'');
}
async function loadPay(){
  if(page!=='pay'||!data||paySection==='mileage')return;
  const staff=payPerson().id,params=new URLSearchParams({staff,from:payFrom,to:payTo}),id=++payRequest;
  const results=root.querySelector('#pay-results');
  payRecords=null;
  if(results)results.innerHTML=payResults();
  try{
    const result=await api('/api/pay?'+params);
    if(id!==payRequest||page!=='pay')return;
    payRecords=result;
  }catch(error){
    if(id!==payRequest||page!=='pay')return;
    if(error.status===401){showLogin('Your session ended. Sign in again.');return}
    payRecords={error:error.message};
  }
  const current=root.querySelector('#pay-results');
  if(current)current.innerHTML=payResults();
}
function payForm(kind,id){
  const member=payPerson(),staff=hide('staff',member.id),today=jobDate(),money='required type="number" step="0.01" min="0" max="99999.99"';
  if(kind==='pay-rate'){
    const rate=payRecords?.rates?.filter(item=>item.kind===(member.role==='driver'?'mileage':'hourly')).at(-1);
    const value=pence=>pence==null?'':(pence/100).toFixed(2);
    const fields=member.role==='driver'?field('Miles included in base amount','firstMiles',rate?.firstMiles??'',money)+field('Base amount per completed delivery (£)','base',value(rate?.basePence),money)+field('Amount per additional mile (£)','extra',value(rate?.extraPence),money):field('Hourly rate (£)','hourly',value(rate?.hourlyPence),money);
    show(kind,id,(member.role==='driver'?'Set mileage rate':'Set rate')+' · '+member.name,form(kind,staff+field('Effective date','from',today,'required type="date"')+fields+
      '<p class="muted">The effective date controls which dates are repriced. Previous entries remain in rate history.</p>','Save rate'));
  }else if(kind==='pay-time'){
    const driver=member.role==='driver';
    show(kind,id,(driver?'Record verified shift':'Record verified hours')+' · '+member.name,form(kind,staff+field('Work date','day',today,'required type="date"')+
      '<div class="two">'+field('Clocked on','start','','required type="time"')+field('Clocked off','end','','required type="time"')+'</div>'+check('Clock-off was the following day','overnight',false)+
      area('Reason and evidence','reason','',500,true),driver?'Save shift record':'Save verified hours'));
  }else if(kind==='pay-adjustment'){
    const flags=(payRecords?.exceptions||[]).map(flag=>'<option value="'+esc(flag.id)+'">'+esc(flag.kind+(flag.jobId?' · '+flag.jobId:''))+'</option>').join('');
    show(kind,id,'Proposed adjustment · '+member.name,form(kind,staff+field('Date','day',today,'required type="date"')+
      '<label>Type<select name="kind"><option value="credit">Proposed addition</option><option value="deduction">Proposed deduction</option></select></label>'+
      field('Amount (£)','amount','','required type="number" step="0.01" min="0.01" max="99999.99"')+
      (flags?'<label>Work record exception<select name="flag"><option value="">Choose if applicable</option>'+flags+'</select></label>':'')+
      field('Authority or contract reference (required for a deduction)','basis','','maxlength="200"')+
      area('Reason','reason','',500,true)+'<p class="muted">Proposals are listed separately from the gross estimate.</p>','Save proposal'));
  }else{
    const type=kind==='pay-withdraw-time'?'time':'adjustment';
    show('pay-withdraw',id,'Withdraw '+(type==='time'?'verified time':'proposed adjustment'),form('pay-withdraw',staff+hide('id',id)+hide('recordType',type)+
      area('Reason for withdrawal','reason','',500,true),'Withdraw record'));
  }
}
async function jobMileage(id){
  const title='Job mileage · '+id;
  show('pay-mileage',id,title,'<div class="form"><p role="status">Loading mileage…</p></div>');
  try{
    const details=await api('/api/job-mileage?'+new URLSearchParams({job:id}));
    if(modalKind!=='pay-mileage'||modalId!==id||!modal.open)return;
    const payee=details.eligibleDrivers.length>1?'<label>Payee<select name="staff" required>'+details.eligibleDrivers.map(id=>
      '<option value="'+esc(id)+'"'+(details.driver===id?' selected':'')+'>'+esc(name(id))+'</option>').join('')+'</select></label>':
      '<p><strong>Driver</strong> '+esc(name(details.driver))+'</p>';
    const gps=details.roadMiles!=null?details.roadMiles.toFixed(2)+' mi · '+(details.roadComplete?'Road-matched estimate':'Partial road match'):
      details.gpsMiles===null?'No GPS mileage recorded':details.gpsMiles.toFixed(2)+' mi · Estimate from GPS points';
    const recorded=details.recorded;
    const latest=recorded?'<p><strong>Saved mileage</strong> '+esc(recorded.miles.toFixed(2))+' mi · '+esc(recorded.by)+' · '+esc(date.format(recorded.confirmedAt))+'</p><p>'+esc(recorded.reason)+'</p>':'';
    const history=details.history.length>1||(!recorded&&details.history.length)?'<details><summary>Mileage history</summary><ul>'+details.history.slice().reverse().map(entry=>
      '<li>'+esc(entry.miles.toFixed(2))+' mi · '+esc(name(entry.driver))+' · '+esc(entry.by)+' · '+esc(date.format(entry.confirmedAt))+'<br>'+esc(entry.reason)+'</li>').join('')+'</ul></details>':'';
    const reassigned=!recorded&&details.history.length?'<p class="muted">The previous mileage was recorded for an earlier assignment. Enter the miles for this assignment.</p>':'';
    const dayField=details.completed?(details.completedDay?'<p class="muted">Delivered '+esc(details.completedDay)+'</p>':
      field('Verified delivery date','completedDay','','required type="date" max="'+jobDate()+'"')):'';
    const miles=recorded?.miles??(details.gpsUsable?(details.roadMiles??details.gpsMiles):null);
    show('pay-mileage',id,title,form('pay-mileage',hide('job',id)+hide('mileageRevision',details.revision)+
      payee+dayField+'<p class="muted">'+esc(gps)+'</p>'+latest+reassigned+history+
      field('Delivery miles','miles',miles?.toFixed(2)??'','required type="number" inputmode="decimal" step="0.01" min="0" max="99999.99"')+
      area('Reason for entering or changing mileage','reason','',500,true)+
      '<p class="muted">'+(details.completed?'These miles are used for the driver’s pay estimate.':'These miles are used for the driver’s pay estimate once the job is delivered on this assignment.')+'</p>','Save mileage'));
    modal.querySelector('[name="completedDay"], [name="miles"]')?.focus();
  }catch(error){
    if(error.status===401){showLogin('Your session ended. Sign in again.');return}
    if(modalKind==='pay-mileage'&&modalId===id&&modal.open)show('pay-mileage',id,title,'<div class="form"><p role="alert">'+esc(error.message)+'</p></div>');
  }
}
function resetActivity(){
  activityCursors=[0];activityRequest++;activityRecords=null;activityPending=null;
}
function activityOptions(){
  const selected=activityFilter.get('staff');
  return '<option value="">All staff</option>'+data.people.filter(member=>activityFilter.has('hidden')||!member.activityHidden)
    .sort((a,b)=>a.name.localeCompare(b.name,'en-GB')||a.login.localeCompare(b.login,'en-GB'))
    .map(member=>'<option value="'+esc(member.id)+'"'+(selected===member.id?' selected=""':'')+'>'+esc(member.name+' ('+member.login+')'+(member.activityHidden?' · Hidden':!member.active?' · Access disabled':''))+'</option>').join('');
}
function activityStaffActions(){
  const member=person(activityFilter.get('staff'));
  if(!member)return '';
  return staffExportControl(member,'soft')+button(member.activityHidden?'Restore to activity':'Hide from activity','activity-visibility',member.id,'link');
}
function activityResults(){
  if(!activityRecords)return '<p class="empty" role="status">Loading activity…</p>';
  if(activityRecords.error)return '<p class="activity-error" role="alert">'+esc(activityRecords.error)+'</p>';
  const {items,nextBefore}=activityRecords;
  const events=items.map(item=>{
    const detail=[item.subject,item.detail?.place,item.detail?.status,item.detail?.note].filter(Boolean).join(' · ');
    return '<li class="activity-event"><div><strong>'+esc(item.event)+'</strong><small>'+esc(item.user)+(detail?' · '+esc(detail):'')+'</small></div><time datetime="'+new Date(item.at).toISOString()+'">'+esc(date.format(item.at))+'</time></li>';
  }).join('');
  return (events?'<ul class="activity-events" aria-label="Activity results">'+events+'</ul>':'<p class="empty" role="status">No activity matches these filters.</p>')+
    (activityCursors.length>1||nextBefore?'<div class="actions activity-pagination">'+
    (activityCursors.length>1?button('Newer activity','activity-page','newer'):'')+(nextBefore?button('Older activity','activity-page','older'):'')+'</div>':'');
}
function activityPage(){
  const tabs=activityTabs.map(([id,label])=>'<button type="button" class="soft" data-action="activity-kind" data-id="'+id+'" aria-pressed="'+((activityFilter.get('kind')||'')===id)+'" aria-controls="activity-results">'+label+'</button>').join('');
  const filters='<div class="activity-filters"><label>Staff member<select id="activity-staff" name="staff">'+activityOptions()+'</select></label>'+
    '<label>From date<input type="date" name="from" value="'+esc(activityFilter.get('from'))+'"></label><label>To date<input type="date" name="to" value="'+esc(activityFilter.get('to'))+'"></label></div>'+
    '<div class="actions activity-tools"><label class="choice"><input type="checkbox" name="hidden"'+(activityFilter.has('hidden')?' checked':'')+'>Include hidden staff</label>'+button('Clear filters','activity-clear','','link')+'<div class="actions" id="activity-staff-actions">'+activityStaffActions()+'</div></div>';
  return intro('Recent activity','Review sign-ins, shifts and dispatch actions. Dates use UK time.')+
    panel('Activity log','','<div class="panelbody"><div id="activity-tabs" class="actions activity-tabs" role="group" aria-label="Activity type">'+tabs+'</div><div id="activity-filters">'+filters+'</div><div id="activity-results" tabindex="-1">'+activityResults()+'</div></div>','activity-panel');
}
function updateActivityResults(){
  const results=root.querySelector('#activity-results');
  if(results){
    const next=activityResults();
    if(results.innerHTML!==next)results.innerHTML=next;
  }
}
function syncActivityFilters(){
  const select=root.querySelector('#activity-staff'),actions=root.querySelector('#activity-staff-actions');
  if(!select||!actions)return;
  const options=activityOptions(),controls=activityStaffActions();
  if(select.innerHTML!==options)select.innerHTML=options;
  select.value=activityFilter.get('staff')||'';
  if(actions.innerHTML!==controls)actions.innerHTML=controls;
  for(const tab of root.querySelectorAll('#activity-tabs button'))tab.setAttribute('aria-pressed',String((activityFilter.get('kind')||'')===tab.dataset.id));
}
async function loadActivity(){
  if(page!=='activity'||!owner())return;
  const params=new URLSearchParams(activityFilter);
  if(activityCursors.at(-1))params.set('before',activityCursors.at(-1));
  const key=params.toString();
  if(activityPending===key)return;
  activityPending=key;
  const request=++activityRequest;
  try{
    const result=await api('/api/activity?'+key);
    if(activityRequest===request&&page==='activity'&&owner())activityRecords=result;
  }catch(error){
    if(activityRequest!==request||page!=='activity'||!owner())return;
    if(error.status===401){showLogin('Your session ended. Sign in again.');return}
    activityRecords={error:error.message};
  }finally{
    if(activityRequest===request){activityPending=null;updateActivityResults()}
  }
}
function changeActivityFilter(key,value){
  if(value)activityFilter.set(key,value);
  else activityFilter.delete(key);
  if(!activityFilter.has('hidden')&&person(activityFilter.get('staff'))?.activityHidden)activityFilter.delete('staff');
  resetActivity();syncActivityFilters();updateActivityResults();loadActivity();
}
function devicePage(){
  const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const enabled=pushActive||localAlerts(),blocked=canNotify()&&Notification.permission==='denied';
  const alertStatus=pushActive?'Push enabled':enabled?'On while Relay is open':blocked?'Blocked':'In-app alerts on';
  const alertControls=canNotify()&&!blocked?(enabled?button('Send test alert','test-notifications')+
    (data.pushKey&&!pushActive?button('Enable background alerts','notifications'):'')+
    button('Turn off device alerts','disable-notifications','','link'):button('Allow notifications','notifications','','primary')):'';
  const alertHelp=blocked?'Open this site’s browser settings, allow notifications, then return to Relay.':!canNotify()?'Open Relay in a supported browser. On iPhone or iPad, add Relay to the Home Screen first.':data.previewOnly?'This preview can show a device alert while it is open.':'Enable device alerts for changes to jobs and support replies. Push alerts require a supported browser.';
  const locationLabel=gpsJob?'Monitoring':!canLocate()?'Unavailable':locationPermission==='granted'?'Allowed':locationPermission==='denied'?'Blocked':'Permission needed';
  const locationHelp=locationPermission==='denied'?'Allow location in this site’s browser settings and make sure your device’s Location Services are on.':'Check permission here. At the collection address, start monitoring from the job while parked.';
  return intro('Device settings','Set up Relay on this device.')+'<div class="split">'+
    panel('Notifications',pill(alertStatus,enabled?'green':''),'<div class="panelbody setting-copy"><p>'+esc(alertHelp)+'</p><div class="actions">'+alertControls+'</div></div>')+
    panel('Install Relay',installed?pill('Installed','green'):'','<div class="panelbody setting-copy"><p>'+esc(installed?'Relay is already open as an installed app.':'On Android, open Relay in Chrome. Choose Install app or Add to Home screen from the browser menu.')+'</p>'+(!installed&&installEvent?button('Install Relay','install','','primary'):'')+'</div>')+
    (!inOffice()?panel('Collection location',pill(locationLabel,gpsJob||locationPermission==='granted'?'green':''),'<div class="panelbody setting-copy"><p>'+esc(locationHelp)+'</p><div class="actions">'+(canLocate()?button(locationPermission==='granted'?'Check location':'Allow location','location-permission','','primary'):'')+(gpsJob?button('Stop monitoring','gps','stop'):'')+'</div></div>'):'')+'</div>';
}
let returnFocus=null;
function show(kind,id,title,body){
  modalKind=kind;modalId=id;
  if(!modal.open)returnFocus=document.activeElement;
  modal.innerHTML='<div class="panelhead"><h2 id="modal-title">'+esc(title)+'</h2>'+button('Close','close','','link')+'</div>'+body;
  if(!modal.open){modal.showModal();recordNavigation(true)}
  modal.scrollTop=0;
}
function closeModal(focus=true){
  const back=modal.open&&focus&&navigationSession&&!navigationRestoring&&history.state?.relay===navigationSession&&history.state.overlay;
  if(modal.open)modal.close();
  modalKind='';modalId='';
  if(focus&&returnFocus?.isConnected)returnFocus.focus();
  if(back)history.back();
}
function contactDetails(job){
  const details=[['Client',job.client],['Client contact',job.clientContact],['Collection contact',job.collectionContact],['Delivery contact',job.deliveryContact]];
  return '<div class="vehicle-info">'+details.filter(([,value])=>value).map(([label,value])=>'<div><small>'+label+'</small>'+esc(value)+'</div>').join('')+'</div>';
}
function addresses(job){
  return '<div class="two job-addresses"><div><small>Collection · '+esc(job.pick)+'</small><address>'+esc(job.collectionAddress||job.from)+'</address></div><div><small>Delivery due · '+esc(job.due)+'</small><address>'+esc(job.deliveryAddress||job.to)+'</address></div></div>';
}
function mileage(trip){
  if(Number.isFinite(trip?.roadMetres))return (trip.roadMetres/1609.344).toFixed(1)+(trip.roadComplete?' mi road-matched estimate':' mi partial road match');
  return trip?.pointCount>=2?(trip.metres/1609.344).toFixed(1)+' mi GPS point estimate':'Mileage unavailable';
}
function routeSummary(job){
  if(!job.trip)return '';
  const trip=job.trip;
  return '<div class="vehicle-info"><div><small>Delivery route</small><strong>'+esc(mileage(trip))+'</strong><small>'+
    esc(trip.gaps?trip.gaps+' reporting '+(trip.gaps===1?'gap':'gaps'):trip.endedAt?'Completed delivery':'Collection logged · updates while sharing')+'</small></div></div>';
}
function handoverPhotoForm(job){
  return form('photo',hide('id',job.id)+kit.zone()+'<label>Photo stage<select name="stage"><option>Collection</option><option '+(job.step>=3?'selected':'')+'>Delivery</option></select></label><label>Photo up to 3 MB<input name="image" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label>','Upload photo');
}
const handoverStages=['Collection','Delivery'];
function photoUrl(photo){
  return data.previewOnly&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo.data)?photo.data:'/api/photo/'+encodeURIComponent(photo.id);
}
function proofCard(job,stage){
  const record=job.handovers?.[stage]?.at(-1);
  return '<section class="proof-card"><h3>'+stage+'</h3>'+(record?'<strong>'+esc(record.condition)+'</strong><small>'+
    'Acknowledged by '+esc(record.signedBy)+' · '+esc(date.format(record.at))+'</small>'+
    (record.odometer!==null?'<small>Odometer '+esc(record.odometer.toLocaleString('en-GB'))+' mi</small>':'')+
    (record.note?'<p>'+esc(record.note)+'</p>':'')+'<small>Recorded by '+esc(record.by)+'</small>'+kit.record(record):'<small>No handover recorded.</small>')+'</section>';
}
function handoverForm(job){
  const available=job.step>=3?handoverStages:['Collection'];
  const stage=available.at(-1);
  const options=available.map(value=>'<option'+(value===stage?' selected':'')+'>'+value+'</option>').join('');
  const conditions=(data.handoverConditions||[]).map(value=>'<option>'+esc(value)+'</option>').join('');
  const formMarkup=job.step>0?form('handover',hide('id',job.id)+'<label>Handover<select name="stage">'+options+'</select></label>'+
    '<div class="two"><label>Vehicle condition<select name="condition" required><option value="">Choose condition</option>'+conditions+'</select></label>'+
    field('Odometer miles (optional)','odometer','','inputmode="numeric" maxlength="7" pattern="[0-9]*"')+'</div>'+
    area('Condition notes','note','',600)+field('Name of person confirming the handover','signedBy','','required maxlength="100"')+
    kit.inspection()+kit.sign()+
    '<label class="choice"><input type="checkbox" name="acknowledged" required>The named person confirmed this handover.</label>','Save handover'):
    '<p class="muted">Start collection before recording the handover.</p>';
  show('driver-handover',job.id,'Handover · '+job.id,'<div class="form">'+formMarkup+'<h3>Add a condition photo</h3>'+kit.guidancePhotos(job)+handoverPhotoForm(job)+'</div>');
}
async function downloadHandover(job){
  const images=await Promise.all(job.photos.map(async photo=>{
    const url=photoUrl(photo);
    if(url.startsWith('data:'))return {stage:photo.stage,url};
    const response=await fetch(url);
    if(!response.ok)throw new Error('A handover photo could not be loaded. Try again.');
    const blob=await response.blob();
    if(!['image/jpeg','image/png','image/webp'].includes(blob.type))throw new Error('A handover photo could not be read.');
    return {stage:photo.stage,url:await fileURL(blob)};
  }));
  const report='<!doctype html><html lang="en-GB"><meta charset="utf-8"><title>Relay handover '+esc(job.id)+'</title>'+
    '<style>body{font:16px system-ui;color:#102a2a;max-width:820px;margin:36px auto;padding:0 20px}main{display:grid;gap:18px}section{border:1px solid #d0dcda;padding:14px;break-inside:avoid}small{display:block}address{white-space:pre-line;font-style:normal}img{max-width:32%;margin:8px 5px 0 0}h1,h2,h3,p{margin-block:4px 10px}</style>'+
    '<main><header><strong>Relay Dispatch</strong><h1>Vehicle handover</h1><p>'+esc(job.id+' · '+job.car+' · '+job.plate)+'</p><p>'+esc(job.client)+'</p></header>'+
    handoverStages.map((stage,index)=>'<div><h2>'+stage+' address</h2><address>'+esc(index?job.deliveryAddress||job.to:job.collectionAddress||job.from)+'</address>'+
      proofCard(job,stage)+images.filter(image=>image.stage===stage).map(image=>'<img alt="'+stage+' condition photo" src="'+esc(image.url)+'">').join('')+'</div>').join('')+'</main></html>';
  const url=URL.createObjectURL(new Blob([report],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download='relay-handover-'+job.id+'.html';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function jobDetail(job){
  const missing=new Set(job.outstanding);
  const activelyDriving=!inOffice()&&job.step<4;
  const pickup=job.step<4?'<h3>Pickup checklist</h3><ul class="collection-list">'+[['collection confirmation','Confirm collection'],['collection photo','Attach a collection photo']].map(([item,label])=>'<li>'+pill(missing.has(item)?'Needed':'Complete or waived',missing.has(item)?'amber':'green')+'<span>'+label+'</span></li>').join('')+'</ul>':'';
  const warning=job.warning?'<p class="collection-alert" role="alert">'+esc(job.warning.text)+(job.warning.test?' Demo event.':'')+'</p>':'';
  const gps=activelyDriving&&job.step>0&&job.step<3?data.shift?'<div class="actions">'+pill(job.siteStatus,gpsJob===job.id?'green':'')+(canLocate()?button(gpsJob===job.id?'Stop collection monitoring':job.siteConfigured?'Start collection monitoring':'I’m at collection · start monitoring','gps',job.id):'')+(data.demo&&gpsJob!==job.id?button('Simulate arrival','arrive',job.id)+button('Simulate departure','leave',job.id):'')+'</div><small>Start monitoring at the collection address while parked. Keep Relay open for departure warnings.</small>':'<small>Clock on to use collection location monitoring.</small>':'';
  const override=owner()?button(job.override?.until>Date.now()?'Edit job override':'Job pickup override','override-job',job.id):'';
  const actions=inOffice()?button('Edit job','edit',job.id,'primary'):activelyDriving?navigationLink(job)+button(nextDriverAction(job),'step',job.id)+button('Parked check-in','check',job.id,'link'):'';
  const photos=job.photos.length?'<div class="photos">'+job.photos.map(photo=>{
    return '<a href="'+esc(photoUrl(photo))+'" download="'+esc(job.id+'-'+photo.stage.toLowerCase()+'.'+photo.extension)+'"><img src="'+esc(photoUrl(photo))+'" alt="'+esc(photo.stage)+' evidence" loading="lazy">'+esc(photo.stage)+' · Download</a>';
  }).join('')+'</div>':'<small>No handover photos yet.</small>';
  show('detail',job.id,job.car,status(job)+' '+pill(job.id)+'<div class="form"><p><strong>'+esc(job.plate)+'</strong> · '+esc(name(job.driver))+'</p>'+(job.issue&&job.issue!==job.warning?.text?'<div class="collection-alert"><strong>Needs attention</strong><p>'+esc(job.issue)+'</p></div>':'')+addresses(job)+contactDetails(job)+(!inOffice()?routeSummary(job):'')+(job.notes?'<p>'+esc(job.notes)+'</p>':'')+(job.location?'<p><strong>Last report</strong> · '+esc(job.location)+(job.locationAt?' · '+esc(when.format(job.locationAt)):'')+'</p>':'')+(job.checkNote?'<p>'+esc(job.checkNote)+'</p>':'')+warning+'<div class="actions">'+actions+(inOffice()?override:button('Job messages','thread',job.id,'link'))+'</div>'+pickup+gps+
    '<div class="proof-head"><h3>Handover evidence</h3>'+button('Compare evidence','dk-compare',job.id,'link')+(inOffice()?button('Download handover report','download-handover',job.id,'link'):button('Record handover','driver-handover',job.id,'link'))+'</div><div class="two">'+
    handoverStages.map(stage=>proofCard(job,stage)).join('')+'</div>'+photos+'</div>');
}
function vehicle(job){
  const history=data.jobs.filter(item=>item.plate.toUpperCase().replace(/\s/g,'')===job.plate.toUpperCase().replace(/\s/g,'')).sort((a,b)=>compareJobSchedule(b,a));
  show('vehicle',job.id,job.plate+' · '+job.car,'<div class="form">'+addresses(job)+contactDetails(job)+'<div><small>Current or most recent driver</small>'+esc(name(job.driver))+'</div><h3>Movement history</h3><ul class="movement-list">'+
    history.map(item=>'<li class="movement-row"><div><strong>'+esc(item.from+' → '+item.to)+'</strong><small>'+esc(item.workDate||item.id)+' · '+esc(name(item.driver))+'</small></div><div class="actions">'+status(item)+'</div></li>').join('')+'</ul></div>');
}
function edit(job){
  if(!inOffice())return;
  const draft=job||{};
  const drivers=data.people.filter(person=>person.role==='driver'&&(person.active||person.id===draft.driver));
  const driverField='<label>Driver<select name="driver" required><option value="">Select a driver</option>'+drivers.map(person=>'<option value="'+esc(person.id)+'" '+(person.id===draft.driver?'selected':'')+'>'+esc(person.name)+'</option>').join('')+'</select></label>';
  const leg=(title,town,address,time,placeholder)=>'<div class="form job-leg"><h3>'+title+'</h3>'+field('Town or city',town,draft[town])+
    area('Address and postcode',address,draft[address],500,!job||!!draft[address])+field('Time',time,draft[time]||placeholder,'type="time" required')+'</div>';
  const extra='<details class="optional-fields"><summary>Contacts and instructions</summary><div class="form">'+field('Client contact','clientContact',draft.clientContact,'maxlength="160"')+
    field('Collection contact','collectionContact',draft.collectionContact,'maxlength="160"')+field('Delivery contact','deliveryContact',draft.deliveryContact,'maxlength="160"')+
    area('Job instructions','notes',draft.notes)+'</div></details>';
  show('edit',job?.id,job?'Edit job':'New job',form('job',hide('id',job?.id)+hide('revision',job?.detailsRevision||0)+
    '<div class="two">'+field('Vehicle','car',draft.car)+field('Registration','plate',draft.plate)+
    field('Client','client',draft.client)+driverField+'</div>'+
    kit.savedPlaces()+
    field('Job date','workDate',draft.workDate||jobDate(),'type="date" required')+
    '<div class="two">'+leg('Collection','from','collectionAddress','pick','09:00')+leg('Delivery','to','deliveryAddress','due','12:00')+'</div>'+extra,
    'Save job'));
}
function staff(person){
  if(!manage())return;
  const roleOptions=owner()?['driver','office','admin']:['driver','office'];
  show('staff',person?.id,person?'Edit staff account':'New staff account',form('staff',hide('id',person?.id)+field('Name','name',person?.name)+field('Username','login',person?.login)+field(person?'New password (optional)':'Temporary password','password','','type="password" minlength="12" autocomplete="new-password" '+(person?'':'required'))+
    '<label>Role<select name="role">'+roleOptions.map(role=>'<option value="'+role+'" '+(person?.role===role?'selected':'')+'>'+roles[role]+'</option>').join('')+'</select></label>'+
    (owner()&&person?'<label>Account access<select name="active"><option value="yes">Enabled</option><option value="no" '+(!person.active?'selected':'')+'>Disabled</option></select></label>':hide('active',person?.active===false?'no':'yes')),'Save account'));
}
function override(scope,id){
  if(!owner())return;
  const target=scope==='driver'?person(id):jobById(id);
  if(!target)return;
  const rule=target.override;
  const active=rule?.until>Date.now();
  show('override',id,scope==='driver'?'Driver pickup override':'Job pickup override',
    (active?'<p class="collection-alert">Active until '+esc(date.format(rule.until))+' · '+esc(rule.reason)+'</p>':'')+
    form('override',hide('scope',scope)+hide('id',id)+check('Mute departure warning','mute',active&&rule.mute)+check('Waive collection confirmation task','confirmation',active&&rule.confirmation)+check('Waive collection photo task','photo',active&&rule.photo)+field('Duration in hours','hours',8,'required type="number" min="1" max="168"')+field('Reason','reason',active?rule.reason:'','required maxlength="240"'),'Save override')+
    (active?button('Remove override','clear-override',scope+':'+id,'link'):''));
}
const readinessTitle=warning=>warning==='off-shift'?'You’re clocked off':'No current shared location';
const readinessAction=warning=>warning==='off-shift'?'Clock on and share location':'Start or retry location sharing';
function readinessCopy(warning,underway=false){
  if(warning==='off-shift')return underway?'You have a job underway. Clock on when safely parked to resume tracking.':'Clock on before setting off. If you continue clocked off, the entry goes to the office for review.';
  return underway?'Your job is underway and dispatch has no current location. Check sharing when safely parked.':'Turn on location sharing and wait for a fix before setting off. Mileage can only be recorded while Relay receives your location.';
}
function activeReadiness(){
  return !inOffice()&&data.jobs.some(job=>job.step>0&&job.step<4)?data.driverReadiness||'':'';
}
function step(job,place){
  const missing=job.step===2&&job.outstanding.length&&!job.pickupMuted;
  const evidence=job.step===3?deliveryEvidence(job):[];
  const readiness=job.step<3?data.driverReadiness:'';
  show('step',job.id,stages[job.step+1],form('step',hide('id',job.id)+hide('from',job.step)+hide('revision',job.detailsRevision||0)+
    (readiness?'<div class="collection-alert"><strong>'+readinessTitle(readiness)+'</strong><p>'+readinessCopy(readiness)+'</p><div class="actions">'+button(readinessAction(readiness),'driver-prepare',job.id)+'</div><label class="choice"><input type="checkbox" name="readinessAcknowledged" value="'+readiness+'" required>Continue and log the exception</label></div>':
      job.step===3&&!data.shift?'<p class="collection-alert">This handover will be flagged because you’re clocked off.</p>':'')+
    (evidence.length?'<div class="collection-alert"><strong>Before you leave</strong><p>Missing '+evidence.join(' and ')+'.</p>'+button('Record handover','driver-handover',job.id,'link')+'</div>':'')+
    (missing?'<div class="collection-alert"><strong>Check before leaving</strong><p>Still needed: '+esc(job.outstanding.join(' and '))+'.</p>'+check('Continue with an incomplete checklist','acknowledged',false)+'</div>':'')+
    field('Town, city or village','location',place??(job.step===1?job.from:job.step===3?job.to:job.location),'required maxlength="100"'),'Save status'));
}
async function prepareDriver(job){
  const place=modalKind==='step'?modal.querySelector('[name="location"]')?.value:undefined;
  if(!data.shift)await act('clock-in');
  if(!sharingLocation())await toggleLiveSharing();
  else await publishLiveFix();
  await refresh(true);
  if(job&&jobById(job.id)?.step===job.step)step(jobById(job.id),place);
  notify(data.driverReadiness?'No current location yet. Check permission and wait for a fix while parked.':data.previewOnly?'Clocked on with sample location.':'Clocked on and sharing your location.');
}
function checkIn(job){
  const labels=['Waiting at collection','Waiting at delivery','On break','Available','Delayed'];
  show('check',job.id,'Parked check-in',form('check',hide('id',job.id)+field('Town, city or village','location',job.location,'required maxlength="100"')+'<label>Status<select name="status">'+labels.map(label=>'<option>'+label+'</option>').join('')+'</select></label>'+area('Note for the office','note','',240)+check('Flag this to the office','flag'),'Save check-in'));
}
async function serviceWorker(){
  if(!('serviceWorker' in navigator)||!isSecureContext||location.protocol==='file:')return null;
  return pushRegistration??=navigator.serviceWorker.register(globalThis.relayPreview?'preview-sw.js':'/sw.js').catch(error=>{
    pushRegistration=null;
    throw error;
  });
}
function subscriptionKey(value){
  const base=value.replace(/-/g,'+').replace(/_/g,'/');
  return Uint8Array.from(atob(base.padEnd(Math.ceil(base.length/4)*4,'=')),character=>character.charCodeAt(0));
}
async function restoreNotifications(generation){
  if(!data?.pushKey||!canNotify()||Notification.permission!=='granted'||devicePreference('alerts')==='off')return;
  try{
    const registration=await serviceWorker(),existing=await registration?.pushManager?.getSubscription();
    if(!existing||generation!==signedInGeneration||!data)return;
    await api('/api/action',{action:'push-subscribe',subscription:existing.toJSON()});
    if(generation!==signedInGeneration||!data)return;
    pushActive=true;
    if(page==='device')render();
  }catch{}
}
async function enableNotifications(){
  try{
    if(!canNotify())throw new Error('Open Relay in a supported browser to allow notifications.');
    const generation=signedInGeneration;
    const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
    if(generation!==signedInGeneration||!data)return;
    if(permission!=='granted')throw new Error(permission==='denied'?'Allow notifications in this site’s browser settings.':'Notifications were skipped.');
    await showDeviceAlert('This device can show Relay notifications.','device','relay-test');
    if(generation!==signedInGeneration||!data)return;
    devicePreference('alerts','on');
    if(data.pushKey){
      try{
        const registration=await navigator.serviceWorker.ready;
        let subscription=await registration.pushManager?.getSubscription();
        if(!registration.pushManager)throw new Error('Push is unavailable');
        if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:subscriptionKey(data.pushKey)});
        if(generation!==signedInGeneration||!data)return;
        await api('/api/action',{action:'push-subscribe',subscription:subscription.toJSON()});
        if(generation===signedInGeneration&&data)pushActive=true;
      }catch{
        if(generation===signedInGeneration&&data)notify('Device alerts work while Relay is open. Background push could not connect.');
        updatePermissionView();
        return;
      }
    }
    if(generation===signedInGeneration&&data)notify(pushActive?'Device notifications enabled.':'Device notifications enabled while Relay is open.');
  }catch(error){notify(error.message+' In-app alerts remain on.')}
  updatePermissionView();
}
async function disableNotifications(){
  const registration=await serviceWorker(),subscription=await registration?.pushManager?.getSubscription();
  if(subscription){
    if(data?.pushKey)await api('/api/action',{action:'push-unsubscribe',endpoint:subscription.endpoint});
    await subscription.unsubscribe();
  }
  devicePreference('alerts','off');pushActive=false;updatePermissionView();notify('Device notifications off.');
}
function updatePermissionView(){
  if(!data)return;
  if(page==='device')render();
  else updateCues();
}
function locationFailure(error){
  if(error.code===1){
    locationPermission='denied';
    return 'Location is blocked. Allow it in this site’s browser settings and turn on your device’s Location Services.';
  }
  if(error.code===3)return 'The phone could not find your location in time. Try again with a clearer view of the sky.';
  return error.message||'Your device could not find its location. Check that Location Services are on.';
}
async function refreshLocationPermission(){
  if(!canLocate()||!navigator.permissions||locationStatus)return;
  try{
    locationStatus=await navigator.permissions.query({name:'geolocation'});
    const sync=()=>{
      locationPermission=locationStatus.state;
      if(locationPermission==='denied'&&gpsJob){stopGPS();notify('Location permission was removed. Collection monitoring stopped.')}
      updatePermissionView();
    };
    locationStatus.addEventListener('change',sync);
    sync();
  }catch{}
}
async function requestLocation(){
  if(!canLocate()){notify('Open Relay over HTTPS in a browser with location support.');return}
  try{
    await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{maximumAge:0,timeout:15000}));
    locationPermission='granted';
    notify('Location allowed. Start monitoring from your collection job when parked.');
  }catch(error){notify(locationFailure(error))}
  updatePermissionView();
}
const liveGpsOptions={timeout:12000,maximumAge:0,enableHighAccuracy:true};
function deviceFix({coords,timestamp}){
  return {lat:coords.latitude,lon:coords.longitude,accuracy:coords.accuracy,
    speedMps:coords.speed??null,capturedAt:Number.isFinite(timestamp)?Math.round(timestamp):Date.now()};
}
async function getDeviceFix(timeout){
  if(!canLocate())throw new Error('Location access is unavailable here.');
  const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{...liveGpsOptions,timeout}));
  return deviceFix(position);
}
function stopLiveTracking(){
  liveGeneration++;
  if(liveTimer!==null)clearInterval(liveTimer);
  if(liveWatch!==null)navigator.geolocation.clearWatch(liveWatch);
  liveTimer=null;liveWatch=null;lastCaptureAt=0;lastLiveError='';lastSuccessfulLive=0;interruptedTracking=false;
}
function liveFailure(error,generation){
  if(generation!==liveGeneration)return;
  const message=locationFailure(error);
  if(lastLiveError!==message)notify(message);
  lastLiveError=message;
  if(error.code===1){
    stopLiveTracking();
    api('/api/action',{action:'live-stop',tab}).catch(()=>{});
    render();
  }
}
async function publishLiveFix(captured){
  if(!data?.shift||!sharingLocation()||document.hidden||liveWrite)return;
  const generation=liveGeneration;
  const task=(async()=>{
    const fix=captured||(data.previewOnly?{lat:53.521,lon:-1.132+Math.min(sampleMovement++,12)*0.001,accuracy:24,capturedAt:Date.now()}:await getDeviceFix(12000));
    if(generation!==liveGeneration||!sharingLocation()||document.hidden)return;
    if(!interruptedTracking&&fix.capturedAt-lastCaptureAt<4000)return;
    const resumed=interruptedTracking;
    interruptedTracking=false;
    try{await api('/api/action',{action:'live-position',tab,fix,resumed})}
    catch(error){if(generation===liveGeneration)interruptedTracking=true;throw error}
    if(generation!==liveGeneration)return;
    lastCaptureAt=fix.capturedAt;
    lastSuccessfulLive=Date.now();
    lastLiveError='';
  })();
  liveWrite=task;
  try{await task}catch(error){liveFailure(error,generation)}
  finally{if(liveWrite===task)liveWrite=null;updateSharingStatus()}
}
async function finishLiveSharing(){
  const active=sharingLocation();
  stopLiveTracking();
  if(!active)return;
  try{await liveWrite}catch{}
  await api('/api/action',{action:'live-stop',tab});
}
async function toggleLiveSharing(){
  if(sharingLocation()){
    try{await finishLiveSharing();notify('Location sharing stopped.')}
    catch{notify('This device stopped sharing. The last fix may remain visible until it expires.')}
    render();return;
  }
  if(!data.shift){notify('Clock on before sharing location.');return}
  if(!data.previewOnly&&!canLocate()){notify('Open Relay in an HTTPS browser with location access.');return}
  if(data.previewOnly){
    liveTimer=setInterval(()=>publishLiveFix(),5000);
    render();await publishLiveFix();
  }else{
    const generation=liveGeneration;
    liveWatch=navigator.geolocation.watchPosition(position=>publishLiveFix(deviceFix(position)),error=>liveFailure(error,generation),liveGpsOptions);
    render();await publishLiveFix();
  }
}
function trackJob(job){
  stopPlayback();
  playbackTime=null;
  selectedDriver=job.driver;
  fleetTrip={id:job.id,points:[],loading:false,loaded:false};
  const fix=data.livePositions?.[selectedDriver];
  if(!job.trip?.pointCount&&fix)fleetMapView('focus',fix);
  else fleetMapView('fit');
  return refreshTrip();
}
async function refreshTrip(){
  if(!fleetPageOpen()||!fleetTrip||fleetTrip.loading)return;
  const selected=fleetTrip,job=jobById(selected.id);
  if(!job?.trip||(selected.loaded&&job.trip.pointCount===selected.points.length&&
    job.trip.roadMatchedAt===selected.road?.at&&Boolean(job.trip.endedAt)===Boolean(selected.endedAt)))return;
  selected.loading=true;
  try{
    const current=await api('/api/route/'+encodeURIComponent(selected.id));
    if(fleetTrip!==selected)return;
    if(!selected.points.length&&current.points.length)fleetMapView('fit');
    Object.assign(selected,current,{loaded:true});
    updateFleetPanels();
  }catch{}finally{selected.loading=false}
}
function fixAtTime(points,at,gap=20_000){
  if(!points.length||at<points[0].at)return null;
  let left=0,right=points.length;
  while(left+1<right){
    const middle=Math.floor((left+right)/2);
    if(points[middle].at<=at)left=middle;
    else right=middle;
  }
  const point=points[left],next=points[left+1];
  if(at>point.at&&next&&(next.segment!==point.segment||next.at-point.at>gap))return null;
  return point;
}
function stopPlayback(){
  if(playbackFrame!==null)cancelAnimationFrame(playbackFrame);
  playbackFrame=null;
  playbackTick=null;
}
function syncPlayback(){
  const controls=root.querySelector('#journey-controls');
  if(!controls)return;
  const points=fleetTrip?.points||[];
  controls.hidden=points.length<2;
  if(controls.hidden)return;
  const first=points[0].at,last=points.at(-1).at,time=playbackTime??first;
  const slider=controls.querySelector('#journey-slider');
  slider.max=Math.ceil((last-first)/1000);
  slider.value=Math.round((time-first)/1000);
  slider.setAttribute('aria-valuetext',playbackClock.format(time));
  controls.querySelector('#journey-rate').value=String(playbackRate);
  controls.querySelector('[data-action="play-journey"]').textContent=playbackFrame===null?'Play journey':'Pause';
  const fix=fixAtTime(points,time,fleetTrip.gapMs);
  controls.querySelector('#journey-status').textContent=playbackClock.format(time)+' · '+
    (fix?speedLabel(fix.speedMps)+(Number.isFinite(fix.speedMps)?(fleetTrip.sample?' · Simulated GPS':' · Device GPS'):''):'GPS gap');
}
function playbackStep(now){
  const last=fleetTrip?.points.at(-1)?.at;
  if(last==null||!fleetPageOpen()){stopPlayback();return}
  playbackTime=Math.min(last,playbackTime+Math.max(0,now-(playbackTick??now))*playbackRate);
  playbackTick=now;
  if(playbackTime>=last)stopPlayback();
  else playbackFrame=requestAnimationFrame(playbackStep);
  syncPlayback();redrawFleet();
}
function togglePlayback(){
  const points=fleetTrip?.points;
  if(!points||points.length<2)return;
  if(playbackFrame!==null)stopPlayback();
  else{
    if(playbackTime===null||playbackTime>=points.at(-1).at)playbackTime=points[0].at;
    playbackFrame=requestAnimationFrame(playbackStep);
  }
  syncPlayback();redrawFleet();
}
function clearFleetRoute(){
  stopPlayback();playbackTime=null;fleetTrip=null;selectedDriver='';
  fleetMapView('fit');
}
async function installRelay(){
  if(!installEvent){notify('In Chrome on Android, open the menu and choose Install app or Add to Home screen.');return}
  const prompt=installEvent;installEvent=null;
  await prompt.prompt();await prompt.userChoice;
  if(data)render();
}
function stopGPS(){
  gpsGeneration++;
  if(gpsWatch!==null)navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch=null;gpsJob='';gpsLast=0;
}
async function toggleGPS(job){
  if(gpsJob===job.id){stopGPS();jobDetail(job);return}
  if(!navigator.geolocation||!isSecureContext){notify('Collection monitoring requires a secure browser with location support.');return}
  stopGPS();
  gpsJob=job.id;
  gpsRevision=job.collectionRevision||0;
  const revision=gpsRevision,generation=gpsGeneration;
  const options={enableHighAccuracy:true,maximumAge:0,timeout:20000};
  const locationFields=coords=>({id:job.id,siteRevision:revision,lat:coords.latitude,lon:coords.longitude,accuracy:coords.accuracy});
  const fail=error=>{
    if(gpsJob!==job.id||gpsGeneration!==generation)return;
    stopGPS();notify(locationFailure(error));
    if(modalKind==='detail'&&modalId===job.id)jobDetail(jobById(job.id)||job);
  };
  if(!job.siteConfigured){
    try{
      const {coords}=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,options));
      if(gpsJob!==job.id||gpsGeneration!==generation||gpsRevision!==revision)return;
      locationPermission='granted';
      await act('site',{...locationFields(coords),mode:'anchor'});
    }catch(error){fail(error);return}
  }
  if(gpsJob!==job.id||gpsGeneration!==generation||gpsRevision!==revision)return;
  gpsWatch=navigator.geolocation.watchPosition(({coords})=>{
    if(document.hidden||gpsJob!==job.id||gpsGeneration!==generation||gpsRevision!==revision||Date.now()-gpsLast<4000)return;
    locationPermission='granted';
    gpsLast=Date.now();
    act('site',locationFields(coords)).catch(fail);
  },fail,options);
  if(modalKind==='detail'&&modalId===job.id)jobDetail(jobById(job.id)||job);
}
async function touch(force=false){
  if(!data||document.hidden||!force&&Date.now()-lastTouch<20000)return;
  lastTouch=Date.now();
  try{await api('/api/action',{action:'presence',tab})}catch{}
}
function readSelected(){
  const job=jobById(conversation);
  const messages=job?incoming(job):[];
  if(!messages.length||page!=='support'||document.hidden||!document.hasFocus()||reading)return;
  reading=true;
  api('/api/action',{action:'read',id:job.id,through:messages.at(-1).id}).then(()=>refresh()).catch(()=>{}).finally(()=>reading=false);
}
function setThread(job){
  if(page!=='support'){query='';inboxFilter='';page='support'}
  conversation=job.id;closeModal(false);render();readSelected();
  recordNavigation();
  const log=root.querySelector('#message-log');
  if(log)log.scrollTop=log.scrollHeight;
  if(innerWidth<=750)root.querySelector('.inbox-thread')?.scrollIntoView({block:'start'});
}
const listMarkup=new WeakMap();
function updateList(selector,html){
  const node=root.querySelector(selector),focused=document.activeElement;
  if(!node||listMarkup.get(node)===html)return;
  listMarkup.set(node,html);
  if(node.innerHTML===html)return;
  const active=node.contains(focused)?focused.dataset:null;
  node.innerHTML=html;
  if(active)Array.from(node.querySelectorAll('button')).find(item=>item.dataset.action===active.action&&item.dataset.id===active.id)?.focus({preventScroll:true});
}
function syncFleetRoute(){
  const select=root.querySelector('#fleet-route');
  if(!select)return;
  const options=fleetRouteOptions();
  if(select.innerHTML!==options)select.innerHTML=options;
  select.value=fleetTrip?.id||'';
}
function updateFleetPanels(){
  const next=document.createElement('template');
  next.innerHTML=fleetPage();
  for(const selector of ['#fleet-drivers','#fleet-route-summary','#fleet-incidents']){
    updateList(selector,next.content.querySelector(selector).innerHTML);
  }
  syncFleetRoute();
  syncPlayback();
  redrawFleet();
}
function updateView(force){
  const focused=document.activeElement;
  if(force||!root.querySelector('#page-content')){render();return}
  updateCues();
  if(page==='pay'){if(inOffice()&&paySection==='mileage')updateList('#mileage-rows',mileageRows());return}
  if(page==='jobs'&&inOffice()){refreshBoard();return}
  if(page==='assist'&&root.querySelector('.dk-stack')&&(document.activeElement?.closest?.('form')||root.querySelector('[data-filter]')?.value||root.querySelector('[data-lane]')))return;
  if(page==='attention'){
    const rows=root.querySelector('#review-rows'),select=root.querySelector('#attention-filter');
    if(rows&&select){
      for(const [key,label,count] of reviewFilters()){
        const option=Array.from(select.options).find(option=>option.value===key);
        const text=label+' ('+count+')';
        if(option&&option.textContent!==text)option.textContent=text;
      }
      const html=reviewRows();
      if(rows.innerHTML!==html){
        const restoreFocus=rows.contains(focused)?focused.dataset:null;
        rows.innerHTML=html;
        if(restoreFocus){
          const next=Array.from(rows.querySelectorAll('button')).find(item=>item.dataset.action===restoreFocus.action&&item.dataset.id===restoreFocus.id);
          (next||select).focus({preventScroll:true});
        }
      }
    }
    return;
  }
  if(page==='activity'&&owner()){syncActivityFilters();return}
  if(fleetPageOpen()){updateFleetPanels();return}
  if(focused?.matches('input,select,textarea')&&root.contains(focused)){
    if(page==='support'&&conversation){
      const log=root.querySelector('#message-log'),job=jobById(conversation);
      if(log&&job){
        const fragment=document.createElement('template');
        fragment.innerHTML=threadView(job);
        const next=fragment.content.querySelector('#message-log').innerHTML;
        if(log.innerHTML!==next){log.innerHTML=next;log.scrollTop=log.scrollHeight}
      }
    }
    return;
  }
  if(focused?.matches('button,a')&&root.contains(focused))return;
  const view=root.querySelector('#page-content'),html=pageContent();
  if(page==='assist'){
    const next=document.createElement('template');
    next.innerHTML=html;
    if(view.innerHTML===next.innerHTML)return;
  }
  if(view.innerHTML!==html){
    const expanded=Boolean(view.querySelector('.driver-completed[open]'));
    view.innerHTML=html;
    if(expanded)view.querySelector('.driver-completed')?.setAttribute('open','');
  }
}
function announceReviews(initial){
  if(!inOffice())return false;
  const open=reviewAlertItems();
  const added=open.filter(item=>{
    const prior=seenReviews.get(item.id);
    if(!prior)return true;
    if(owner())return item.escalation.at!==prior.escalation?.at;
    return (item.warningAt&&item.warningAt!==prior.warningAt)||(item.discussion?.replyId&&item.discussion.replyId!==prior.discussion?.replyId);
  });
  if(!owner())seenReviews.clear();
  const known=owner()?data.reviews.filter(item=>item.escalation):open;
  known.forEach(item=>seenReviews.set(item.id,item));
  if(!initial&&added.length){
    const message=owner()?'Office escalated '+added.length+' '+(added.length===1?'item':'items')+' for your review.':
      added.some(item=>item.discussion?.side==='driver')?'A driver replied to a review.':
      added.some(item=>item.type==='incident')?'A driver incident needs a response.':added.length+' new '+(added.length===1?'item needs':'items need')+' review.';
    notify(message);
    notifyDevice(message,'attention',owner()?'relay-owner-review':'relay-office-review');
    return true;
  }
  const digest=data.reviewDigest,key='review-digest-'+data.user.id;
  if(owner()&&digest&&devicePreference(key)!==digest.id){
    devicePreference(key,digest.id);
    const count=openReviews().length;
    if(count){
      const message='Shift update. '+count+' '+(count===1?'review remains':'reviews remain')+' unresolved.';
      notify(message);
      if(!initial)notifyDevice(message,'attention','relay-owner-digest');
      return true;
    }
  }
  return false;
}
function announceDriverChecks(initial){
  if(inOffice())return;
  const requests=(data.reviewDiscussions||[]).filter(unreadReview);
  const newQuestion=requests.some(item=>item.messages.some(message=>message.side==='office'&&message.id>Math.max(item.readThrough,seenReviewQuestions.get(item.id)||0)));
  for(const item of requests)seenReviewQuestions.set(item.id,item.messages.at(-1).id);
  const warning=activeReadiness();
  const showWarning=warning&&warning!==activeDriverWarning;
  activeDriverWarning=warning;
  if(initial)return;
  if(newQuestion){
    notify('The office asked about a review. Reply from Updates when parked.');
    notifyDevice('The office asked about a review. Reply in Relay when parked.','updates','relay-review-question');
  }else if(showWarning){
    const message=readinessTitle(warning)+'. Check Relay when safely parked.';
    notify(message);notifyDevice(message,'jobs','relay-driver-readiness');
  }
}
async function refresh(force=false){
  if(refreshing&&!force)return;
  const version=viewVersion;
  refreshing=true;
  try{
    let offline=false;
    const snapshot=await api('/api/state').catch(async err=>{
      if(!data&&!err.status&&firstSnapshot){
        const saved=await kit.offlineSession();
        if(saved){offline=true;return saved}
      }
      throw err;
    });
    if(version!==viewVersion)return;
    const initial=firstSnapshot;
    const newMessages=snapshot.jobs.flatMap(job=>incoming(job,snapshot)).filter(message=>!seen.has(message.id));
    const newUpdates=(snapshot.jobUpdates||[]).filter(update=>!update.read&&!seenJobUpdates.has(update.id));
    const officeSnapshot=snapshot.user.role!=='driver';
    const incidentNotices=officeSnapshot?[]:(snapshot.incidents||[]).filter(item=>item.history?.length)
      .map(item=>item.id+':'+item.status).filter(key=>!seenIncidents.has(key));
    const watchJob=gpsJob?snapshot.jobs.find(job=>job.id===gpsJob):null;
    const warning=watchJob?.warning;
    const newWarning=warning&&warning.at!==jobById(gpsJob)?.warning?.at;
    const siteChanged=watchJob&&watchJob.siteStatus!==jobById(gpsJob)?.siteStatus;
    if(gpsJob&&(!watchJob||watchJob.step>=3||(watchJob.collectionRevision||0)!==gpsRevision))stopGPS();
    if(!snapshot.shift&&(sharingLocation()||gpsJob)){stopLiveTracking();stopGPS()}
    if(initial){page=notificationScreens.includes(initialScreen)?initialScreen:'jobs';paySection=officeSnapshot&&snapshot.user.role!=='owner'?'mileage':'estimates';firstSnapshot=false}
    if(data&&data.user.id!==snapshot.user.id){showLogin('Your account changed in another tab. Sign in again.');return}
    data=snapshot;
    kit.sync().catch(()=>notify('Check local browser storage for pending items.'));
    networkOnline=!offline;
    if(!offline)kit.saveSession(snapshot).catch(()=>{});
    newMessages.forEach(message=>seen.add(message.id));
    newUpdates.forEach(update=>seenJobUpdates.add(update.id));
    incidentNotices.forEach(key=>seenIncidents.add(key));
    if(!initial&&incidentNotices.length){
      const summary='Dispatch updated your incident report.';
      notify(summary);
      notifyDevice(summary,'jobs','relay-incident');
    }
    const reviewAlert=announceReviews(initial);
    announceDriverChecks(initial);
    if(!initial&&newMessages.length&&!owner()&&!reviewAlert)announce(newMessages.length);
    if(!initial&&newUpdates.length){
      notify('Job details changed. Check Updates when parked.');
      notifyDevice('Your assigned jobs have changed. Check Relay when parked.','updates','relay-job-details');
    }
    updateView(force||initial);
    if(initial)startNavigation();
    syncReviewDialog();
    if(page==='activity'&&owner()){
      if(!activityFilter.has('hidden')&&person(activityFilter.get('staff'))?.activityHidden)changeActivityFilter('staff','');
      else if(force||activityCursors.length===1)loadActivity();
    }
    refreshTrip();
    if(newWarning){
      notify(warning.text+' Pull over safely before using Relay.');
      notifyDevice('A collection checklist needs attention. Open Relay when it is safe.','jobs','relay-collection');
    }
    if(siteChanged&&modalKind==='detail'&&modalId===gpsJob&&!document.activeElement?.matches('input,select,textarea'))jobDetail(jobById(gpsJob));
    if(!initial&&modal.open&&newUpdates.some(update=>update.jobId===modalId)){
      const current=jobById(modalId);
      if(!current)closeModal();
      else if(modalKind==='detail'&&!document.activeElement?.matches('input,select,textarea')){
        jobDetail(current);
        modal.querySelector('[data-action="close"]').insertAdjacentHTML('afterend','<small role="status">Dispatch updated this job. Check the details below.</small>');
      }else if(!modal.querySelector('[data-job-changed]')){
        modal.insertAdjacentHTML('afterbegin','<p class="alert-banner" role="status" data-job-changed>Dispatch updated this job. Reopen it to review the latest details.</p>');
      }
    }
    if(initial&&!offline){
      touch(true);
      serviceWorker().catch(()=>{});
      if(!inOffice())refreshLocationPermission();
      restoreNotifications(++signedInGeneration);
    }
    readSelected();
  }catch(error){
    if(error.status===401&&version===viewVersion){
      if(data||!root.querySelector('[data-form="login"]'))showLogin(data?'Your session ended. Sign in again.':'');
    }else if(version===viewVersion){
      networkOnline=false;
      if(data?.security?.expires&&data.security.expires<Date.now())showLogin('Sign in again when you reconnect.');
      if(data)updateCues();
      if(force)notify('Relay could not connect. Please try again.');
    }
  }finally{refreshing=false}
}
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-action]')||event.target.closest('tr[data-job]')?.querySelector('.open-record');
  if(!target)return;
  if(target.dataset.action==='install'){await installRelay();return}
  if(target.dataset.action==='preview-login'&&typeof globalThis.relayPreview==='function'){
    try{await api('/api/login',{login:target.dataset.id,password:'relay-preview'});viewVersion++;await refresh(true)}catch(error){notify(error.message)}
    return;
  }
  if(!data)return;
  const {action,id}=target.dataset,job=jobById(id);
  try{
    if(action?.startsWith('dk-')){await kit.click(action.slice(3),id||'',target);return}
    switch(action){
      case 'page':setPage(id);break;
      case 'job-filter':if(inOffice()&&Object.hasOwn(jobStates,id)){
        jobsFilter=jobsFilter===id?'all':id;refreshBoard();
      }break;
      case 'board-view':if(inOffice()){
        boardView=id==='timeline'?id:'list';
        for(const control of root.querySelectorAll('[data-action="board-view"]'))control.setAttribute('aria-pressed',String(control.dataset.id===boardView));
        refreshBoard();
      }break;
      case 'reset-board':if(inOffice()){
        jobsFilter='open';boardDay='';boardDriver='';query='';boardQuery='';render();root.querySelector('#office-jobs-search')?.focus();
      }break;
      case 'open-review':openReview(id);break;
      case 'driver-prepare':if(!inOffice()){
        target.disabled=true;
        try{await prepareDriver(job)}finally{target.disabled=false}
      }break;
      case 'review-bell':if(inOffice()){
        attentionFilter=owner()&&reviewAlertItems().length?'escalated':'open';
        setPage('attention');
      }break;
      case 'escalate-review':if(inOffice()&&!owner()){
        const item=openReviews().find(candidate=>candidate.id===id);
        if(item&&!item.escalation)show('escalate-review',id,'Escalate to owner',form('escalate-review',hide('id',id)+
          '<p>'+esc(item.title)+(item.jobId?' · '+esc(item.jobId):'')+'</p>'+area('What does the owner need to review?','note','',500,true),'Send to owner'));
      }break;
      case 'pay-refresh':await loadPay();break;
      case 'payment-section':if(page==='pay'&&inOffice()&&['mileage','estimates'].includes(id)&&paySection!==id){
        paySection=id;payRequest++;query='';render();root.querySelector('[data-action="payment-section"][aria-pressed="true"]')?.focus();await loadPay();
      }break;
      case 'pay-mileage':if(page==='pay'&&inOffice()&&job)await jobMileage(id);break;
      case 'pay-rate':
      case 'pay-time':
      case 'pay-adjustment':
      case 'pay-withdraw-time':
      case 'pay-withdraw-adjustment':if(owner())payForm(action,id);break;
      case 'activity-kind':if(owner())changeActivityFilter('kind',id);break;
      case 'activity-clear':if(owner()){
        activityFilter=new URLSearchParams();resetActivity();
        for(const input of root.querySelectorAll('#activity-filters input[type="date"]'))input.value='';
        root.querySelector('#activity-filters [name="hidden"]').checked=false;
        syncActivityFilters();updateActivityResults();loadActivity();
      }break;
      case 'activity-page':if(owner()){
        if(id==='older'&&activityRecords?.nextBefore)activityCursors.push(activityRecords.nextBefore);
        else if(id==='newer'&&activityCursors.length>1)activityCursors.pop();
        else break;
        activityRecords=null;updateActivityResults();root.querySelector('#activity-results')?.focus();loadActivity();
      }break;
      case 'activity-visibility':if(owner()&&person(id)){
        const hidden=!person(id).activityHidden;
        await act('activity-visibility',{id,hidden});
        notify(hidden?'Staff member hidden from activity.':'Staff member restored to activity.');
      }break;
      case 'download-staff':if(owner()&&data.previewOnly)await downloadPreviewStaff(id,target.dataset.format);break;
      case 'close':closeModal();break;
      case 'detail':if(job)jobDetail(job);break;
      case 'driver-handover':if(!inOffice()&&job)handoverForm(job);break;
      case 'download-handover':if(inOffice()&&job)await downloadHandover(job);break;
      case 'vehicle':if(job)vehicle(job);break;
      case 'edit':edit(job);break;
      case 'thread':if(job)setThread(job);break;
      case 'staff':staff(person(id));break;
      case 'step':if(job&&job.step<4)step(job);break;
      case 'check':if(job)checkIn(job);break;
      case 'notifications':await enableNotifications();break;
      case 'test-notifications':
        await showDeviceAlert('This device can show Relay notifications.','device','relay-test');
        notify('Test notification sent.');
        break;
      case 'disable-notifications':await disableNotifications();break;
      case 'location-permission':if(!inOffice())await requestLocation();break;
      case 'dismiss-device-setup':permissionSetupDismissed=true;devicePreference('setup-dismissed','yes');updatePermissionView();break;
      case 'live-toggle':if(!inOffice())await toggleLiveSharing();break;
      case 'clock-in':
        await act('clock-in');notify('Clocked on.');
        if(!inOffice()&&data.shift&&!sharingLocation())await toggleLiveSharing();
        break;
      case 'clock-out':
        stopLiveTracking();stopGPS();await act('clock-out');notify('Clocked off.');
        break;
      case 'report-incident':if(!inOffice())reportIncident();break;
      case 'attach-incident-fix':if(!inOffice()&&data.shift&&modalKind==='incident')await attachIncidentFix();break;
      case 'incident-ack':if(inOffice()){
        await act('acknowledge-incident',{id});
        if(modalKind==='review-case')openReview(modalId);
        notify('Report acknowledged. The driver can see your response.');
      }break;
      case 'map-view':if(inOffice()){fleetMapView(id);redrawFleet()}break;
      case 'play-journey':if(inOffice()&&fleetPageOpen())togglePlayback();break;
      case 'match-road':if(inOffice()&&fleetTrip?.id===id){
        const selected=fleetTrip;
        target.disabled=true;
        try{
          const match=await api('/api/route/'+encodeURIComponent(id)+'/match',{});
          if(fleetTrip===selected){Object.assign(selected,match);await refresh(true)}
          notify(match.road?.complete?'Road match saved.':'Road match checked. Review the unmatched mileage.');
        }finally{target.disabled=false}
      }break;
      case 'select-driver':if(inOffice()){
        const next=data.jobs.filter(job=>job.driver===id&&job.step<4).sort(driverWorkOrder)[0];
        if(next){const pending=trackJob(next);updateFleetPanels();await pending}
        else{
          clearFleetRoute();selectedDriver=id;
          const fix=data.livePositions?.[id];
          fleetMapView(fix?'focus':'fit',fix);updateFleetPanels();
        }
      }break;
      case 'clear-route':if(inOffice()){clearFleetRoute();updateFleetPanels();root.querySelector('#fleet-map')?.focus({preventScroll:true})}break;
      case 'map-focus':if(inOffice()){
        fleetMapView('focus',fleetPoints().find(point=>point.key===id));redrawFleet();
        root.querySelector('#fleet-map')?.scrollIntoView({block:'nearest'});
      }break;
      case 'copy-incident-fix':if(inOffice()){
        const item=(data.incidents||[]).find(incident=>incident.id===id);
        if(!item?.fix)break;
        const fix=item.fix;
        await navigator.clipboard.writeText(item.id+' · '+name(item.driver)+' · '+fix.lat.toFixed(6)+', '+fix.lon.toFixed(6)+' · accuracy ±'+fix.accuracy+' m · '+date.format(fix.at));
        notify('Incident GPS fix copied.');
      }break;
      case 'gps':if(id==='stop'){stopGPS();render()}else if(job)await toggleGPS(job);break;
      case 'read-job-update':await act('read-job-update',{updateId:Number(id)});break;
      case 'arrive':
      case 'leave':if(job){
        await act('site',{id,mode:action});const updated=jobById(id);
        jobDetail(updated);notify(updated.warning?.text||(action==='arrive'?'Demo arrival recorded.':'Demo departure recorded.'));
        if(action==='leave'&&updated.warning?.at!==job.warning?.at)notifyDevice('A sample collection checklist needs attention.','jobs','relay-collection');
      }break;
      case 'override-job':override('job',id);break;
      case 'override-driver':override('driver',id);break;
      case 'clear-override':{
        const [scope,targetId]=id.split(':');
        await act('override',{scope,id:targetId,clear:true});closeModal();notify('Override removed.');break;
      }
      case 'availability':await touch(true);await act('availability',{available:!data.user.available});break;
      case 'attention-history':if(job&&inOffice())attentionHistory(job);break;
      case 'resolve':
      case 'update-issue':if(job&&inOffice())issueForm(job,action);break;
      case 'confirm-undo':if(job&&owner())undoForm(job);break;
      case 'claim':
      case 'close-chat':
      case 'escalate':await act(action,{id});break;
      case 'logout':
        try{await finishLiveSharing()}catch{}
        viewVersion++;await api('/api/logout',{});viewVersion++;showLogin();break;
    }
  }catch(error){notify(error.message)}
});
function fileURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('The photo could not be read.'));
    reader.readAsDataURL(file);
  });
}
document.addEventListener('submit',async event=>{
  const element=event.target;
  const kind=element.dataset.form;
  if(!kind)return;
  event.preventDefault();
  const values=Object.fromEntries(new FormData(element));
  const submit=element.querySelector('[type="submit"]');
  const feedback=element.querySelector('.save-feedback');
  feedback.textContent='';submit.disabled=true;
  try{
    if(kind.startsWith('dk-')){await kit.submit(kind,values,element);return}
    if(kind==='photo'&&values.zone==='General')values.zone='';
    if(kind==='handover'){values.damage=kit.getDamage(element);delete values.part;delete values.severity;delete values.defect}
    if(kind==='login'){
      await api('/api/login',values);
      viewVersion++;
      await refresh(true);
      return;
    }
    for(const key of ['mute','confirmation','photo','acknowledged','withoutReply','overnight'])if(element.querySelector('[name="'+key+'"]'))values[key]=values[key]==='on';
    if(kind==='check')values.flag=values.flag==='on';
    if(kind==='staff')values.active=values.active==='yes';
    if(['job','step','update-issue','resolve','undo-issue','review-decision'].includes(kind))values.revision=Number(values.revision);
    if(kind==='photo'){
      const file=values.image;
      if(!file?.size||file.size>3*1024*1024)throw new Error('Choose a photo up to 3 MB.');
      values.data=await fileURL(file);delete values.image;
    }
    if(kind==='report-incident'&&data.shift&&incidentFix&&Date.now()-incidentFix.at<120000)values.fix=incidentFix.point;
    if(kind==='pay-mileage'){
      await act(kind,values);
      await loadPay();closeModal();notify('Mileage saved.');return;
    }
    if(await kit.send(kind,values)){kit.clearDraft(element);closeModal();return}
    kit.clearDraft(element);
    if(kind.startsWith('pay-')){closeModal();await loadPay();notify('Pay record saved.');return}
    if(['photo','handover','check','step'].includes(kind)){
      const job=jobById(values.id);
      jobDetail(job);
      if(kind==='step'&&job.step===2)publishLiveFix();
    }
    else if(['update-issue','resolve','undo-issue'].includes(kind))attentionHistory(jobById(values.id));
    else if(['review-question','review-reply','review-decision'].includes(kind))openReview(values.id);
    else if(kind==='send'){
      const log=root.querySelector('#message-log');
      if(log)log.scrollTop=log.scrollHeight;
      root.querySelector('[name="message"]')?.focus();
    }else closeModal();
    notify(({job:'Job saved.',staff:'Account saved.',step:'Status saved.',check:'Check-in saved.',photo:'Photo uploaded.',handover:'Handover saved.',send:'Message sent.',override:'Pickup override saved.','update-issue':'Issue updated.',resolve:'Issue resolved.','undo-issue':'Previous issue state restored.','review-question':'Question sent to the driver.','review-reply':'Response sent to the office.','review-decision':'Decision saved and review closed.','escalate-review':'Escalated to the owner.','report-incident':'Report sent. Keep Relay open for the office response.','resolve-incident':'Incident report resolved.'})[kind]);
  }catch(error){
    if(kind==='step'&&error.status===409&&/Clock on or confirm|Share a current location/.test(error.message)){
      await refresh(true);
      const job=jobById(values.id);
      if(job&&job.step===Number(values.from)){
        step(job,values.location);
        modal.querySelector('.save-feedback').textContent=error.message;
      }else feedback.textContent=error.message;
    }else feedback.textContent=error.message;
  }
  finally{submit.disabled=false}
});
root.addEventListener('input',event=>{
  const {id,value}=event.target;
  if(id==='journey-slider'&&fleetTrip?.points.length){
    stopPlayback();playbackTime=Math.min(fleetTrip.points.at(-1).at,fleetTrip.points[0].at+Number(value)*1000);
    syncPlayback();redrawFleet();return;
  }
  if(!['office-jobs-search','mileage-search','search'].includes(id))return;
  query=value;
  if(id==='office-jobs-search'){boardQuery=query;refreshBoard()}
  if(id==='mileage-search')updateList('#mileage-rows',mileageRows());
  if(id==='search')updateList('#search-results',vehicleRows());
});
root.addEventListener('change',event=>{
  if(event.target.id==='journey-rate'){playbackRate=Number(event.target.value);syncPlayback();return}
  if(event.target.id==='board-driver'){boardDriver=event.target.value;refreshBoard();return}
  if(event.target.id==='board-day'){boardDay=event.target.value;refreshBoard();return}
  if(event.target.id==='fleet-route'){
    const job=jobById(event.target.value);
    if(job)trackJob(job);
    else clearFleetRoute();
    updateFleetPanels();return;
  }
  if(event.target.id==='inbox-filter'){inboxFilter=event.target.value;render();root.querySelector('#inbox-filter')?.focus()}
  if(event.target.id==='attention-filter'){attentionFilter=event.target.value;render();root.querySelector('#attention-filter')?.focus()}
  if(page==='activity'&&owner()&&event.target.closest('#activity-filters')){
    const field=event.target;
    changeActivityFilter(field.name,field.type==='checkbox'?(field.checked?'1':''):field.value);
  }
  if(page==='pay'){
    if(event.target.id==='pay-staff'){payStaff=event.target.value;payRecords=null;render();root.querySelector('#pay-staff')?.focus();loadPay()}
    if(event.target.id==='pay-from'){payFrom=event.target.value;loadPay()}
    if(event.target.id==='pay-to'){payTo=event.target.value;loadPay()}
  }
});
for(const type of ['pointerdown','keydown','wheel'])document.addEventListener(type,()=>touch(),{passive:true});
document.addEventListener('click',armNavigationGuard,{capture:true});
document.addEventListener('keydown',armNavigationGuard,{capture:true});
window.addEventListener('popstate',event=>restoreNavigation(event.state));
modal.addEventListener?.('cancel',event=>{event.preventDefault();closeModal()});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    if(sharingLocation())interruptedTracking=true;
  }else if(data){touch(true);refresh(true);publishLiveFix()}
});
window.addEventListener('focus',()=>{if(data){touch();updatePermissionView();refresh()}});
window.addEventListener('storage',event=>{
  if(event.key?.startsWith('relay-device-'))volatilePreferences.delete(event.key.slice('relay-device-'.length));
});
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installEvent=event;
  if(data&&page==='device')render();
  else if(!data){
    const panel=root.querySelector('.loginForm');
    if(panel&&!panel.querySelector('[data-action="install"]'))panel.insertAdjacentHTML('beforeend',button('Install Relay','install','','link'));
  }
});
window.addEventListener('appinstalled',()=>{installEvent=null;if(data&&page==='device')render()});
window.addEventListener('offline',()=>{networkOnline=false;if(data)updateCues()});
window.addEventListener('online',()=>{if(data)refresh()});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{
  if(data&&event.data?.type==='relay-navigate'&&notificationScreens.includes(event.data.screen)){
    if(event.data.screen==='attention')attentionFilter='open';
    setPage(event.data.screen);
  }
});
window.addEventListener('pagehide',()=>{
  if(data)fetch('/api/action',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'presence',tab,closed:true})}).catch(()=>{});
  if(sharingLocation()&&data&&!globalThis.relayPreview)fetch('/api/action',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'live-stop',tab})}).catch(()=>{});
  stopLiveTracking();
  stopGPS();
});
window.addEventListener('resize',redrawFleet);
const kit=createDesk({esc,button,form,field,area,hide,show,closeModal,modal,notify,api,act,setPage,refresh,glyph,photoUrl,jobById,get:()=>({data,page}),jobDate,boardDate,dayLabel,name,owner,inOffice,when,date,jobDetail,edit,routeSummary,proofCard,fileURL,handoverForm});
setInterval(()=>{if(data)refresh()},3500);
serviceWorker().catch(()=>{});
refresh(true);

