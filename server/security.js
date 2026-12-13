import {createHmac,randomBytes,createHash} from 'node:crypto';
import {requireThat,logEvent} from './domain.js';
const hash=v=>createHash('sha256').update(v).digest('hex');
const base32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function otp(secret,step){
  const bytes=Buffer.from(secret.split('').map(c=>base32.indexOf(c).toString(2).padStart(5,'0')).join('').match(/.{8}/g).map(x=>parseInt(x,2)));
  const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));
  const mac=createHmac('sha1',bytes).update(b).digest();
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
export function security(db,verify,secure){
  db.exec('CREATE TABLE IF NOT EXISTS factors(actor TEXT PRIMARY KEY,secret TEXT,last INTEGER,enabled INTEGER);CREATE TABLE IF NOT EXISTS trust(key TEXT PRIMARY KEY,actor TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS devices(token TEXT PRIMARY KEY,label TEXT,seen INTEGER);');
  db.prepare("INSERT OR IGNORE INTO service_settings VALUES('vault',?)").run(randomBytes(32).toString('hex'));
  const key=db.prepare("SELECT value FROM service_settings WHERE key='vault'").get().value;
  const factor=user=>db.prepare('SELECT * FROM factors WHERE actor=?').get(user.id);
  const forget=id=>db.prepare('DELETE FROM trust WHERE actor=?').run(id);
  const revoke=(id,keep)=>{
    forget(id);
    for(const table of ['push_devices','presence','sessions'])db.prepare('DELETE FROM '+table+' WHERE actor=? AND token<>?').run(id,keep);
  };
  const valid=(f,code,now)=>{
    const counter=Math.floor(now/30000);
    const step=[counter,counter-1,counter+1].find(n=>n>f.last&&otp(f.secret,n)===code);
    if(!step)return false;
    db.prepare('UPDATE factors SET last=? WHERE actor=?').run(step,f.actor);
    return true;
  };
  return {
    forget,
    info:user=>({vault:createHmac('sha256',key).update(user.id).digest('hex'),factor:!!factor(user)?.enabled}),
    register(token,req,now){
      db.prepare('DELETE FROM devices WHERE token NOT IN (SELECT token FROM sessions)').run();
      db.prepare('DELETE FROM trust WHERE expires<=?').run(now);
      db.prepare('INSERT INTO devices VALUES(?,?,?)').run(token,String(req.headers['user-agent']||'Browser').slice(0,150),now);
    },
    challenge(user,input,req,res,now){
      const f=factor(user);
      if(!f?.enabled)return true;
      const trust=(req.headers.cookie||'').match(/(?:^|; *)relay_trust=([a-f0-9]{64})/)?.[1];
      if(trust&&db.prepare('SELECT 1 FROM trust WHERE actor=? AND key=? AND expires>?').get(user.id,hash(trust),now))return true;
      if(!valid(f,input.code,now))return false;
      if(input.trust==='on'&&secure){
        const raw=randomBytes(32).toString('hex');
        db.prepare('INSERT INTO trust VALUES(?,?,?)').run(hash(raw),user.id,now+2592000000);
        res.setHeader('Set-Cookie','relay_trust='+raw+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000');
      }
      return true;
    },
    run(s,u,token,input,now){
      const f=factor(u);
      if(input.mode==='list'){
        const rows=db.prepare('SELECT sessions.token,actor,expires,label,seen FROM sessions LEFT JOIN devices USING(token) WHERE expires>?').all(now);
        return {devices:rows.filter(r=>u.role==='owner'||r.actor===u.id).map(({token:t,...row})=>({...row,current:t===token,id:hash(t)})),enabled:!!f?.enabled};
      }
      requireThat(verify(String(input.password||'').trim(),u.passwordHash),'Check your current password.',403);
      if(input.mode==='revoke'){
        const target=s.users.find(x=>x.id===input.member);
        requireThat(target&&(u.id===target.id||u.role==='owner'),'Account unavailable.',403);
        revoke(target.id,token);
        logEvent(s,u,'Ended other sessions and cleared trusted browsers',target.name,now);
      }else if(input.mode==='start'){
        requireThat(!f?.enabled,'Already enabled.');
        const secret=[...randomBytes(32)].map(x=>base32[x%32]).join('');
        db.prepare('INSERT OR REPLACE INTO factors VALUES(?,?,-1,0)').run(u.id,secret);
        return {secret};
      }else{
        requireThat(f&&['enable','disable'].includes(input.mode)&&valid(f,input.code,now),'Check the code or wait for a new one.',403);
        if(input.mode==='enable')db.prepare('UPDATE factors SET enabled=1 WHERE actor=?').run(u.id);
        else db.prepare('DELETE FROM factors WHERE actor=?').run(u.id);
        revoke(u.id,token);logEvent(s,u,'Authenticator '+input.mode+'d');
      }
      return {ok:true};
    }
  };
}
