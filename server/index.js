import { createServer } from 'node:http';
import {deskAction,deskView,inspectFields} from './operations.js';
import {checkArrivals,newShare,trackingPage,scheduleNotice,sendPending,services,connect} from './services.js';
import {security} from './security.js';
import {snapshot} from './backup.js';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { dirname, extname, join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { allowedJob, applyAction, clearCompletedWarning, logEvent, mayManage, office, officeReviewRecipients, rememberOverdueReviews, requireThat, reviewClock, reviewItems, STALE, text, viewFor } from './domain.js';
import { activityAccount, activityBatch, activityDay, activityFilters, activityPageSize, activityTypes, identifyActivity, staffRecords } from './activity.js';
import { acceptSubscription, newKeys, sendWebPush } from './push.js';
import { applyPayAction, jobMileageView, payResponse } from './pay.js';
import { staffReport } from './staff-report.js';
import { walkthroughJobs } from './walkthrough.js';
import { matchTripToRoads, roadMatcherUrl, routeEvidence } from './routes.js';

const assetsDir=fileURLToPath(new URL('../public/',import.meta.url));
const assets=new Map([['/','index.html'],...['manrope.woff2','Manrope-OFL.txt','app.js','desk.js','desk.css','fleet-map.js','app.css','designs.css','sw.js','manifest.webmanifest','relay-192.png','relay-512.png','relay-road.webp'].map(file=>['/'+file,file])]);
const assetTypes={'.woff2':'font/woff2','.txt':'text/plain','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp'};
const sessionAge=12*60*60_000;
const photoLimit=3*1024*1024;
const jsonLimit=photoLimit*4/3+4096;
const sessionCookie='relay_session';
const reviewActions=new Set(['job','step','clock-out','site','check','report-incident','escalate','escalate-review','review-work-flag','undo-issue']);
const deadlineActions=new Set(['job','step','escalate-review','review-work-flag','review-question','review-decision']);
const digest=value=>createHash('sha256').update(value).digest('hex');

function hashPassword(password){
  const salt=randomBytes(16).toString('hex');
  return salt+':'+scryptSync(password,salt,64).toString('hex');
}
function verify(password,stored){
  const [salt,hex]=stored.split(':');
  return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(hex,'hex'));
}
function initialData(options){
  const owner={id:'owner',name:options.ownerName||'Company owner',role:'owner',login:options.ownerLogin,active:true,passwordHash:hashPassword(options.ownerPassword)};
  const state={users:[owner],jobs:[],threads:{},read:{},audit:[],nextMessage:1,nextJob:1046,demo:options.demo===true};
  if(!options.demo)return state;
  const demoHash=hashPassword(options.demoPassword);
  state.users.push(
    {id:'office',name:'Morgan Ellis',role:'admin',login:'office',active:true,passwordHash:demoHash},
    {id:'jamie',name:'Jamie Cole',role:'driver',login:'driver',active:true,passwordHash:demoHash},
    {id:'taylor',name:'Taylor Reed',role:'driver',login:'taylor',active:true,passwordHash:demoHash}
  );
  state.jobs=walkthroughJobs(Date.now());
  state.threads['RL-1043']={owner:'',status:'open',messages:[{id:state.nextMessage++,name:'Taylor Reed',side:'driver',text:'I’m parked at collection. Could someone follow up with the contact?',at:Date.now()}]};
  return state;
}
function cookieToken(req){
  return (req.headers.cookie||'').split(';').map(value=>value.trim()).find(value=>value.startsWith(sessionCookie+'='))?.slice(sessionCookie.length+1)||'';
}
function readBody(req){
  requireThat(req.headers['content-type']?.split(';')[0]==='application/json','Send a JSON request.',415);
  return (async()=>{
    const buffers=[];
    let size=0;
    for await(const chunk of req){
      size+=chunk.length;
      requireThat(size<=jsonLimit,'The upload is too large.',413);
      buffers.push(chunk);
    }
    try{return JSON.parse(Buffer.concat(buffers).toString('utf8'))}
    catch{requireThat(false,'Invalid JSON.')}
  })();
}
function response(res,status,data,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...headers});
  res.end(JSON.stringify(data));
}
function fileBytes(data){
  const match=typeof data==='string'&&/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  requireThat(match,'Choose a JPEG, PNG or WebP photo.');
  const bytes=Buffer.from(match[2],'base64');
  requireThat(bytes.length&&bytes.length<=photoLimit,'Photos must be no larger than 3 MB.',413);
  const signatures={
    'image/jpeg':()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
    'image/png':()=>bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),
    'image/webp':()=>bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'
  };
  requireThat(signatures[match[1]](),'The contents do not match the image format.');
  return {type:match[1],bytes};
}
export function makeRelay(options){
  const {dbPath,origin,secure}=options;
  const matcher=roadMatcherUrl(options.roadMatcher);
  const matchesInProgress=new Set();
  if(dbPath!==':memory:')mkdirSync(dirname(dbPath),{recursive:true});
  const db=new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, actor TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS presence(tab TEXT NOT NULL, token TEXT NOT NULL, actor TEXT NOT NULL, updated INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(token,tab));
    CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, job TEXT NOT NULL, type TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS service_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS push_devices(endpoint TEXT PRIMARY KEY, actor TEXT NOT NULL, token TEXT NOT NULL, subscription TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, actorId TEXT NOT NULL, user TEXT NOT NULL, event TEXT NOT NULL, subject TEXT NOT NULL, targetId TEXT NOT NULL, at INTEGER NOT NULL, day TEXT NOT NULL, detail TEXT);
    CREATE INDEX IF NOT EXISTS activity_actor ON activity(actorId,id);
    CREATE INDEX IF NOT EXISTS activity_target ON activity(targetId,id);
    CREATE INDEX IF NOT EXISTS activity_day ON activity(day,id);
  `);
  const env=options.integrations||{};
  const auth=security(db,verify,secure);
  db.exec('CREATE TABLE IF NOT EXISTS submitted(actor TEXT,ref TEXT,PRIMARY KEY(actor,ref))');
  const features=services(env);
  const estimates=new Map();
  let estimating=false;
  const etaTimer=features.routes&&env.RELAY_AUTO_ETA==='true'?setInterval(async()=>{
    if(estimating)return;
    estimating=true;
    try{await checkArrivals(state(),env,estimates,dispatchPush)}finally{estimating=false}
  },60000):null;
  etaTimer?.unref();
  const throttle=new Map();
  function limited(key,max){
    const now=Date.now(),entry=throttle.get(key);
    if(!entry||entry.until<now)throttle.set(key,{count:1,until:now+60000});
    else requireThat(++entry.count<=max,'Wait a minute before trying again.',429);
  }
  const load=db.prepare('SELECT json FROM workspace WHERE id=1');
  const save=db.prepare('UPDATE workspace SET json=? WHERE id=1');
  const fallbackHash=hashPassword(randomBytes(32).toString('hex'));
  if(!load.get()){
    requireThat(options.ownerLogin&&typeof options.ownerPassword==='string'&&options.ownerPassword.length>=12,'Set RELAY_OWNER_LOGIN and RELAY_OWNER_PASSWORD (12 characters minimum).');
    requireThat(!options.demo||(options.demoPassword?.length>=12&&options.ownerPassword!==options.demoPassword&&!['office','driver','taylor'].includes(options.ownerLogin)),'The demo requires a separate password at least 12 characters long and a unique owner login.');
    db.prepare('INSERT INTO workspace VALUES(1,?)').run(JSON.stringify(initialData(options)));
  }
  let liveFleet={};
  const state=()=>({...JSON.parse(load.get().json),livePositions:{...liveFleet}});
  const activityFields='id,actorId,user,event,subject,targetId,at,detail';
  const insertActivity=db.prepare('INSERT INTO activity(actorId,user,event,subject,targetId,at,day,detail) VALUES(?,?,?,?,?,?,?,?)');
  const recentActivity=db.prepare('SELECT '+activityFields+' FROM activity ORDER BY id DESC LIMIT 100');
  const staffActivity=db.prepare('SELECT '+activityFields+' FROM activity WHERE actorId=? OR targetId=? ORDER BY id DESC');
  const activityRow=({detail,...item})=>({...item,...(detail?{detail:JSON.parse(detail)}:{})});
  const photoFile=db.prepare('SELECT type,bytes FROM photos WHERE id=? AND job=?');
  const readKeys=db.prepare("SELECT value FROM service_settings WHERE key='push-keys'");
  db.prepare("INSERT OR IGNORE INTO service_settings VALUES('push-keys', ?)").run(JSON.stringify(newKeys()));
  const keys=JSON.parse(readKeys.get().value);
  const pushSend=options.pushSend||sendWebPush;
  const vapid={...keys,subject:options.pushContact||origin};
  function dispatchPush(event){
    if(!secure||!event)return;
    const devices=db.prepare('SELECT push_devices.endpoint,subscription FROM push_devices JOIN sessions USING(token) WHERE push_devices.actor=? AND sessions.expires>?');
    for(const actor of event.recipients){
      for(const device of devices.all(actor,Date.now())){
        const payload={kind:event.kind,...(event.count?{count:event.count}:{})};
        Promise.resolve().then(()=>pushSend(JSON.parse(device.subscription),payload,vapid)).catch(error=>{
          if(error.statusCode===404||error.statusCode===410)db.prepare('DELETE FROM push_devices WHERE endpoint=?').run(device.endpoint);
          else console.error('Web push delivery failed:',error.statusCode||error.code||error.name);
        });
      }
    }
  }
  function update(fn){
    db.exec('BEGIN IMMEDIATE');
    try{
      const workspace=state();
      const result=fn(workspace);
      const {livePositions,audit=[],...persisted}=workspace;
      for(const raw of audit.toReversed()){
        const item=identifyActivity(workspace.users,raw);
        insertActivity.run(item.actorId||'',item.user,item.event,item.subject||'',item.targetId||'',item.at,activityDay(item.at),item.detail?JSON.stringify(item.detail):null);
      }
      save.run(JSON.stringify(persisted));
      db.exec('COMMIT');
      liveFleet=livePositions;
      return result;
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  if(state().audit)update(()=>{});
  function checkReviewClock(){
    const now=Date.now();
    try{
      if(!reviewClock(state(),now).changed)return;
      const {events}=update(workspace=>reviewClock(workspace,now));
      events.forEach(dispatchPush);
    }catch(error){console.error('Relay could not process scheduled reviews:',error.message)}
  }
  const reviewTimer=setInterval(checkReviewClock,15_000);
  reviewTimer.unref();
  let busy=false;
  const notices=setInterval(async()=>{
    if(!features.messages||busy)return;
    busy=true;
    try{await sendPending(state,update,env)}catch{console.error('Check message queue')}finally{busy=false}
  },15000);
  notices.unref();
  const folder=options.backups;
  const saveBackup=()=>{
    const last=db.prepare("SELECT value FROM service_settings WHERE key='last_snapshot'").get()?.value;
    if(last&&Date.now()-Number(last)<86400000)return;
    try{
      snapshot(db,folder);
      db.prepare("INSERT OR REPLACE INTO service_settings VALUES('last_snapshot',?)").run(String(Date.now()));
    }catch{console.error('Backup failed. Check storage.')}
  };
  const backups=folder?setInterval(saveBackup,3600000):null;
  backups?.unref();
  if(folder)saveBackup();

  function queryActivity(workspace,query){
    const conditions=[],params=[];
    function where(sql,...values){conditions.push(sql);params.push(...values)}
    if(query.staff)where('(actorId=? OR targetId=?)',query.staff,query.staff);
    if(query.from)where('day>=?',query.from);
    if(query.to)where('day<=?',query.to);
    if(query.before)where('id<?',query.before);
    if(query.kind==='other')where('event NOT IN (?,?,?,?)',...Object.values(activityTypes));
    else if(query.kind)where('event=?',activityTypes[query.kind]);
    const hidden=workspace.users.filter(member=>member.activityHidden).map(member=>member.id);
    if(!query.includeHidden&&hidden.length){
      const ids=JSON.stringify(hidden);
      where('actorId NOT IN (SELECT value FROM json_each(?)) AND targetId NOT IN (SELECT value FROM json_each(?))',ids,ids);
    }
    const sql='SELECT '+activityFields+' FROM activity'+(conditions.length?' WHERE '+conditions.join(' AND '):'')+' ORDER BY id DESC LIMIT ?';
    return activityBatch(db.prepare(sql).all(...params,activityPageSize+1).map(activityRow));
  }

  function* exportPhotos(report){
    for(const photo of report.photos){
      const file=photoFile.get(photo.id,photo.jobId);
      if(!file)continue;
      yield {id:photo.id,jobId:photo.jobId,type:file.type,base64:Buffer.from(file.bytes).toString('base64')};
    }
  }
  function* exportStaff(report){
    yield '{\n  "records": '+JSON.stringify(report,null,2)+',\n  "photoFiles": [';
    let separator='';
    for(const file of exportPhotos(report)){
      yield separator+JSON.stringify(file);
      separator=',\n';
    }
    yield ']\n}\n';
  }
  function actorFor(workspace,token){
    const session=db.prepare('SELECT actor FROM sessions WHERE token=? AND expires>?').get(token,Date.now());
    const user=workspace.users.find(person=>person.id===session?.actor&&person.active);
    requireThat(user,'Please sign in.',401);
    return user;
  }
  function presence(){
    const now=Date.now();
    const seen=Object.create(null);
    for(const point of db.prepare('SELECT actor, updated, closed FROM presence').iterate()){
      const item=seen[point.actor]??={active:false,last:0};
      item.active||=!point.closed&&now-point.updated<STALE;
      item.last=Math.max(item.last,point.updated);
    }
    return seen;
  }
  const attempts=new Map();
  function cookie(value,maxAge){
    return sessionCookie+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
  }
  function staff(workspace,actor,input){
    requireThat(mayManage(actor),'Staff management access required.',403);
    const current=workspace.users.find(person=>person.id===input.id);
    const owner=actor.role==='owner';
    requireThat(!input.id||current,'Staff account unavailable.',404);
    requireThat(current?.role!=='owner'&&(owner||current?.role!=='admin'),'This account can only be managed by its owner.',403);
    const name=text(input.name,100),login=text(input.login,60).toLowerCase(),password=text(input.password,200);
    requireThat(name&&/^[a-z0-9][a-z0-9._-]{2,59}$/.test(login)&&['office','driver',...(owner?['admin']:[])].includes(input.role),'Enter a name, username and valid role.');
    requireThat(owner||!current||input.active===current.active,'Only the company owner can disable or re-enable staff access.',403);
    requireThat(!workspace.users.some(person=>person.login===login&&person.id!==current?.id),'This username is already used.',409);
    requireThat(current&&!password||password.length>=12,'Use at least 12 characters for the password.');
    const fields={name,login,role:input.role,active:current?(owner?input.active===true:current.active):true};
    if(password)fields.passwordHash=hashPassword(password);
    if(current){
      if(!fields.active||password||current.role!==fields.role)auth.forget(current.id);
      if(!fields.active||password||current.role!==fields.role)db.prepare('DELETE FROM sessions WHERE actor=?').run(current.id);
      if(!fields.active)db.prepare('UPDATE presence SET closed=1 WHERE actor=?').run(current.id);
      if(!fields.active||password||current.role!==fields.role)db.prepare('DELETE FROM push_devices WHERE actor=?').run(current.id);
      Object.assign(current,fields);
    }else workspace.users.push({id:randomUUID(),...fields});
    logEvent(workspace,actor,!fields.active?'Disabled staff access':current?'Edited staff account':'Created staff account',name,Date.now(),{targetId:current?.id||workspace.users.at(-1).id});
  }
  const listener=async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','geolocation=(self), camera=(self)');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https://tile.openstreetmap.org; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    try{
      const url=new URL(req.url,'http://relay.invalid'),route=url.pathname;
      if(req.method==='GET'&&assets.has(route)){
        const file=assets.get(route);
        res.writeHead(200,{'Content-Type':assetTypes[extname(file)]});
        res.end(file==='relay-road.webp'?Buffer.from(readFileSync(join(assetsDir,file+'.base64'),'utf8'),'base64'):readFileSync(join(assetsDir,file)));return;
      }
      if(req.method==='GET'&&route==='/health'){response(res,200,{ok:true});return}
      if(req.method==='GET'&&/^\/track\/[a-f0-9]{64}$/.test(route)){
        const html=trackingPage(state(),route.slice(7));
        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html);return;
      }
      const token=digest(cookieToken(req));
      if(req.method==='POST')
        requireThat(req.headers.origin===origin||(options.development&&req.headers.origin==='http://'+req.headers.host),'Request origin could not be verified.',403);
      if(req.method==='POST'&&route==='/api/login'){
        const input=await readBody(req);
        const login=text(input?.login,60).toLowerCase(),password=text(input?.password,200);
        const now=Date.now();
        for(const [key,item] of attempts)if(item.until<now)attempts.delete(key);
        const rateKey=req.socket.remoteAddress||'local';
        const count=attempts.get(rateKey)??{number:0,until:now+5*60_000};
        requireThat(count.number<30,'Too many sign-in attempts. Try again in five minutes.',429);
        const user=state().users.find(person=>person.login===login&&person.active);
        const matches=verify(password,user?.passwordHash||fallbackHash);
        if(!user||!matches||!auth.challenge(user,input,req,res,now)){
          count.number++;attempts.set(rateKey,count);
          requireThat(false,'Username or password is incorrect.',401);
        }
        const value=randomBytes(32).toString('base64url');
        auth.register(digest(value),req,now);
        db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now,token);
        db.prepare('DELETE FROM push_devices WHERE token NOT IN (SELECT token FROM sessions)').run();
        db.prepare('DELETE FROM presence WHERE updated<?').run(now-30*24*60*60_000);
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(value),user.id,now+sessionAge);
        update(workspace=>logEvent(workspace,user,'Signed in'));
        response(res,200,{ok:true},{'Set-Cookie':res.getHeader?.('Set-Cookie')?[cookie(value,sessionAge/1000),res.getHeader('Set-Cookie')]:cookie(value,sessionAge/1000)});return;
      }
      if(req.method==='POST'&&route==='/api/logout'){
        try{
          const actor=actorFor(state(),token);
          update(workspace=>{
            if(!office(actor))applyAction(workspace,actor,{action:'live-stop',tab:workspace.livePositions?.[actor.id]?.tab});
            logEvent(workspace,actor,'Signed out');
          });
        }catch(error){if(error.status!==401)throw error}
        db.prepare('DELETE FROM sessions WHERE token=?').run(token);
        db.prepare('DELETE FROM push_devices WHERE token=?').run(token);
        db.prepare('UPDATE presence SET closed=1 WHERE token=?').run(token);
        response(res,200,{ok:true},{'Set-Cookie':cookie('',0)});return;
      }
      if(req.method==='GET'&&route==='/api/state'){
        const workspace=state(),actor=actorFor(workspace,token);
        if(actor.role==='owner')workspace.audit=recentActivity.all().map(activityRow);
        const eta=Object.fromEntries([...estimates].filter(([id,x])=>Date.now()-x.at<360000&&workspace.jobs.some(j=>j.id===id&&j.driver===x.driver&&j.step===x.step&&j.detailsRevision===x.revision&&(office(actor)||actor.id===j.driver))));
        response(res,200,{...viewFor(workspace,actor,presence()),eta,desk:deskView(workspace,actor),features,security:{...auth.info(actor),expires:db.prepare('SELECT expires FROM sessions WHERE token=?').get(token).expires},pushKey:secure?keys.publicKey:null});return;
      }
      if(req.method==='POST'&&['/api/security','/api/share','/api/connect','/api/receipt'].includes(route)){
        const input=await readBody(req),ws=state(),actor=actorFor(ws,token);
        limited(actor.id+route,route==='/api/security'?12:35);
        if(route==='/api/receipt'){
          const item=ws.desk?.expenses?.find(x=>x.uid===input.id);
          requireThat(item&&(office(actor)||item.actor===actor.id),'Receipt unavailable.',404);
          response(res,200,{receipt:item.receipt});return;
        }
        if(route==='/api/connect'){
          const output=await connect(ws,actor,input,env,(id,job)=>photoFile.get(id,job));
          update(s=>logEvent(s,actorFor(s,token),'Used integration '+input.type,text(input.id,100)));
          response(res,200,output);return;
        }
        const output=update(s=>route==='/api/security'?auth.run(s,actor,token,input,Date.now()):newShare(s,actor,input,env));
        response(res,200,output);return;
      }
      if(req.method==='GET'&&route==='/api/activity'){
        const workspace=state(),actor=actorFor(workspace,token);
        requireThat(actor.role==='owner','Owner access required.',403);
        const filters=activityFilters(url.searchParams);
        if(filters.staff)activityAccount(workspace,actor,filters.staff);
        response(res,200,queryActivity(workspace,filters));return;
      }
      if(req.method==='GET'&&route==='/api/staff-export'){
        const workspace=state(),actor=actorFor(workspace,token);
        const member=activityAccount(workspace,actor,url.searchParams.get('staff'));
        const report=staffRecords(workspace,member,staffActivity.all(member.id,member.id).map(activityRow),presence()[member.id]?.last);
        const html=url.searchParams.get('format')==='html';
        const filename='relay-staff-'+member.login.replace(/[^a-z0-9._-]/gi,'-')+(html?'.html':'.json');
        res.writeHead(200,{'Content-Type':html?'text/html; charset=utf-8':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="'+filename+'"'});
        await pipeline(Readable.from(html?staffReport(report,exportPhotos(report)):exportStaff(report)),res);return;
      }
      if(req.method==='GET'&&route==='/api/pay'){
        const workspace=state(),actor=actorFor(workspace,token),now=Date.now();
        response(res,200,payResponse(workspace,actor,url.searchParams,now));return;
      }
      if(req.method==='GET'&&route==='/api/job-mileage'){
        const workspace=state(),actor=actorFor(workspace,token);
        response(res,200,jobMileageView(workspace,actor,url.searchParams.get('job')));return;
      }
      if(req.method==='GET'&&/^\/api\/route\/RL-\d+$/.test(route)){
        const workspace=state(),actor=actorFor(workspace,token);
        const job=allowedJob(workspace,actor,route.split('/').at(-1));
        response(res,200,routeEvidence(job,Boolean(matcher)&&office(actor)));return;
      }
      if(req.method==='POST'&&/^\/api\/route\/RL-\d+\/match$/.test(route)){
        const workspace=state(),actor=actorFor(workspace,token),id=route.split('/').at(-2);
        requireThat(office(actor),'Office access required.',403);
        const job=allowedJob(workspace,actor,id),trip=job.trip;
        requireThat(matcher,'Road matching is unavailable on this server.',503);
        if(trip?.roadMatch?.complete&&trip.roadMatch.pointCount===trip.points.length){
          response(res,200,routeEvidence(job,true));return;
        }
        requireThat(!matchesInProgress.has(id),'This journey is already being matched.',409);
        matchesInProgress.add(id);
        try{
          const road=await matchTripToRoads(trip,matcher,options.matcherFetch??fetch);
          const evidence=update(current=>{
            const savedActor=actorFor(current,token),saved=allowedJob(current,savedActor,id);
            requireThat(office(savedActor),'Office access required.',403);
            requireThat(saved.trip?.endedAt===trip.endedAt&&saved.trip.points.length===road.pointCount,'The journey changed. Refresh and try again.',409);
            saved.trip.roadMatch=road;
            logEvent(current,savedActor,'Matched delivery route',id,road.at,{detail:{matchedLegs:road.matchedLegs,complete:road.complete}});
            return routeEvidence(saved,true);
          });
          response(res,200,evidence);return;
        }finally{matchesInProgress.delete(id)}
      }
      if(req.method==='GET'&&/^\/api\/photo\/[a-f0-9-]{36}$/.test(route)){
        const workspace=state(),actor=actorFor(workspace,token);
        const photo=db.prepare('SELECT job,type,bytes FROM photos WHERE id=?').get(route.split('/').at(-1));
        requireThat(photo,'Photo unavailable.',404);
        const job=allowedJob(workspace,actor,photo.job);
        const metadata=job.photos.find(item=>item.id===route.split('/').at(-1));
        requireThat(metadata,'Photo unavailable.',404);
        const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[photo.type];
        res.writeHead(200,{'Content-Type':photo.type,'Content-Disposition':'inline; filename="'+job.id+'-'+metadata.stage.toLowerCase()+'.'+extension+'"'});
        res.end(Buffer.from(photo.bytes));return;
      }
      if(req.method==='POST'&&route==='/api/action'){
        const input=await readBody(req);
        requireThat(input&&typeof input==='object'&&!Array.isArray(input),'Invalid request.');
        if(input.action==='push-subscribe'||input.action==='push-unsubscribe'){
          const actor=actorFor(state(),token);
          requireThat(secure,'Push notifications require HTTPS.',400);
          if(input.action==='push-subscribe'){
            const subscription=acceptSubscription(input.subscription);
            requireThat(subscription,'This push provider or subscription is unsupported.');
            db.prepare('INSERT INTO push_devices VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET actor=excluded.actor,token=excluded.token,subscription=excluded.subscription').run(subscription.endpoint,actor.id,token,JSON.stringify(subscription));
          }else db.prepare('DELETE FROM push_devices WHERE endpoint=? AND token=?').run(text(input.endpoint,1200),token);
          response(res,200,{ok:true});return;
        }
        if(input.action==='presence'){
          const actor=actorFor(state(),token);
          requireThat(typeof input.tab==='string'&&/^[a-z0-9-]{8,80}$/i.test(input.tab),'Invalid tab.');
          if(input.closed===true)db.prepare('UPDATE presence SET closed=1 WHERE token=? AND tab=?').run(token,input.tab);
          else db.prepare('INSERT INTO presence VALUES(?,?,?,?,0) ON CONFLICT(token,tab) DO UPDATE SET updated=excluded.updated,closed=0').run(input.tab,token,actor.id,Date.now());
          response(res,200,{ok:true});return;
        }
        const pushEvents=update(workspace=>{
          const actor=actorFor(workspace,token);
          if(input.ref!=null){
            requireThat(typeof input.ref==='string'&&/^[a-f0-9-]{36}$/.test(input.ref)&&input.actor===actor.id,'Check your pending upload.',409);
            if(!db.prepare('INSERT OR IGNORE INTO submitted VALUES(?,?)').run(actor.id,input.ref).changes)return [];
            if(input.id&&['step','handover','photo','check','desk-expense'].includes(input.action))
              requireThat((allowedJob(workspace,actor,input.id).detailsRevision||0)===input.savedRevision,'Job changed. Check this upload with dispatch.',409);
          }
          if(typeof input.action==='string'&&input.action.startsWith('desk-')){
            const event=deskAction(workspace,actor,input);return event?[event]:[];
          }
          if(input.action==='staff'){staff(workspace,actor,input);return []}
          if(typeof input.action==='string'&&input.action.startsWith('pay-')){applyPayAction(workspace,actor,input,Date.now());return []}
          if(input.action==='photo'){
            const job=allowedJob(workspace,actor,input.id);
            requireThat(!office(actor),'Only the assigned driver can attach photos.',403);
            requireThat(['Collection','Delivery'].includes(input.stage)&&job.photos.length<20,'Choose a photo stage. A job can contain up to 20 photos.');
            const file=fileBytes(input.data);
            const id=randomUUID();
            db.prepare('INSERT INTO photos VALUES(?,?,?,?)').run(id,job.id,file.type,file.bytes);
            const at=Date.now();
            job.photos.push({id,zone:inspectFields(input),stage:input.stage,at,actorId:actor.id,extension:{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type]});
            clearCompletedWarning(workspace,job,actor,actor,at);
            logEvent(workspace,actor,'Attached '+input.stage.toLowerCase()+' photo',job.id,at,{detail:{photoId:id}});
            return [];
          }
          const now=Date.now(),events=[];
          const previousReviews=reviewActions.has(input.action)?new Set(reviewItems(workspace,now,false).filter(item=>!item.resolved).map(item=>item.id)):null;
          if(deadlineActions.has(input.action))rememberOverdueReviews(workspace,now);
          const affected=workspace.jobs.find(job=>job.id===input.id);
          const previousWarning=affected?.warning;
          const actionNotice=applyAction(workspace,actor,input,now);
          if(input.action==='step')scheduleNotice(workspace,input.id,now);
          if(input.action==='job'&&workspace.desk?.shares?.[input.id]&&affected.detailsRevision!==workspace.desk.shares[input.id].revision){
            delete workspace.desk.shares[input.id];
            workspace.desk.pending=(workspace.desk.pending||[]).filter(x=>x.id!==input.id);
          }
          const newReview=previousReviews&&reviewItems(workspace,now,false).some(item=>!item.resolved&&!previousReviews.has(item.id));
          const newWarning=input.action!=='undo-issue'&&affected?.warning&&affected.warning!==previousWarning;
          if(newReview||newWarning)events.push({kind:'office-review',recipients:officeReviewRecipients(workspace)});
          if(actionNotice)events.push(actionNotice);
          if(input.action==='send'||(input.action==='escalate'&&!newReview)){
            const recipients=office(actor)?[affected.driver]:officeReviewRecipients(workspace);
            events.push({kind:'support',recipients});
          }
          if(newWarning)events.push({kind:'pickup',recipients:[affected.driver]});
          return events;
        });
        response(res,200,{ok:true});pushEvents.forEach(dispatchPush);return;
      }
      response(res,404,{error:'Page unavailable.'});
    }catch(error){
      if(!error.status)console.error(error);
      if(!res.headersSent)response(res,error.status||500,{error:error.status?error.message:'Relay could not complete this request.'});
      else res.end();
    }
  };
  return {server:createServer(listener),close:()=>{clearInterval(reviewTimer);clearInterval(etaTimer);clearInterval(notices);clearInterval(backups);db.close()}};
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const port=Number(process.env.PORT||8080);
  const production=process.env.NODE_ENV==='production';
  const origin=process.env.RELAY_PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:'+port;
  if(production&&!origin.startsWith('https://'))throw new Error('Set RELAY_PUBLIC_ORIGIN to the HTTPS URL of this deployment.');
  const {server}=makeRelay({
    dbPath:join(process.env.RELAY_DATA_DIR||'data','relay.sqlite'),origin,secure:production,development:!production,
    ownerLogin:(process.env.RELAY_OWNER_LOGIN||'').toLowerCase(),ownerPassword:process.env.RELAY_OWNER_PASSWORD,ownerName:process.env.RELAY_OWNER_NAME,
    demo:process.env.RELAY_DEMO==='true',demoPassword:process.env.RELAY_DEMO_PASSWORD,pushContact:process.env.RELAY_PUSH_CONTACT,
    roadMatcher:process.env.RELAY_OSRM_URL,integrations:process.env,backups:process.env.RELAY_BACKUP_DIR||join(process.env.RELAY_DATA_DIR||'data','snapshots')
  });
  server.listen(port,'0.0.0.0',()=>console.log('Relay Dispatch is listening on port '+port));
}

