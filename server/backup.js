import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,readdirSync,unlinkSync,renameSync,copyFileSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
export function snapshot(db,folder,keep=14){
  mkdirSync(folder,{recursive:true,mode:0o700});
  const file=join(folder,'relay-'+Date.now()+'.sqlite');
  db.prepare('VACUUM INTO ?').run(file+'.part');
  chmodSync(file+'.part',0o600);renameSync(file+'.part',file);
  for(const old of readdirSync(folder).filter(x=>/^relay-\d{13}\.sqlite$/.test(x)).sort().reverse().slice(keep))unlinkSync(join(folder,old));
  return file;
}
export function restore(file,output){
  if(!existsSync(file)||['','-wal','-shm'].some(ext=>existsSync(output+ext)))throw Error('Choose an existing snapshot and an unused destination.');
  copyFileSync(file,output,1);
  const db=new DatabaseSync(output);
  try{
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||!db.prepare('SELECT id FROM workspace WHERE id=1').get())throw Error('Invalid backup');
    db.exec('DELETE FROM sessions;DELETE FROM presence;DELETE FROM trust;DELETE FROM push_devices;DELETE FROM devices;');
    db.exec("UPDATE workspace SET json=json_remove(json,'$.desk.pending','$.desk.shares')");
  }finally{db.close()}
}
if(process.argv[1]===fileURLToPath(import.meta.url))restore(process.argv[2],process.argv[3]);
