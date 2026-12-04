import { createECDH } from 'node:crypto';

const hosts=new Set(['fcm.googleapis.com','android.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com']);
const hostSuffixes=['.notify.windows.com','.push.apple.com','.push.services.mozilla.com'];

export function acceptSubscription(input){
  if(typeof input?.endpoint!=='string'||input.endpoint.length>1200)return null;
  let url;
  try{url=new URL(input.endpoint)}catch{return null}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||
    !hosts.has(url.hostname)&&!hostSuffixes.some(suffix=>url.hostname.endsWith(suffix)))return null;
  if(!/^B[A-Za-z0-9_-]{86}$/.test(input.keys?.p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(input.keys?.auth))return null;
  return {endpoint:url.href,keys:{p256dh:input.keys.p256dh,auth:input.keys.auth}};
}

export function newKeys(){
  const key=createECDH('prime256v1');
  key.generateKeys();
  const privateKey=key.getPrivateKey();
  return {publicKey:key.getPublicKey().toString('base64url'),privateKey:Buffer.concat([Buffer.alloc(32-privateKey.length),privateKey]).toString('base64url')};
}

export async function sendWebPush(subscription,payload,vapidDetails){
  const library=(await import('web-push')).default;
  await library.sendNotification(subscription,JSON.stringify(payload),{vapidDetails,TTL:900,urgency:'normal',timeout:7000});
}
