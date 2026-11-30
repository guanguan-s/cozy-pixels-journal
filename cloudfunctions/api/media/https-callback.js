const crypto=require('node:crypto');
const reject=status=>{throw Object.assign(Error('CALLBACK_REJECTED'),{status});};
const response=(statusCode,body)=>({statusCode,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'},isBase64Encoded:false,body});
function config(env){
 const {PHOTO_CALLBACK_TOKEN:token,PHOTO_CALLBACK_AES_KEY:aes,ALLOWED_APP_ID:appId}=env;
 const path=env.PHOTO_CALLBACK_PATH||'/wechat/media-review';
 if(env.PHOTO_CALLBACK_ENABLED!=='true'||typeof token!=='string'||!/^[A-Za-z0-9]{3,32}$/.test(token)||typeof aes!=='string'||!/^[A-Za-z0-9+/]{43}$/.test(aes)||typeof appId!=='string'||!/^wx[a-f0-9]{16}$/.test(appId)||!/^\/[A-Za-z0-9/_-]{1,127}$/.test(path))return null;
 const key=Buffer.from(aes+'=','base64');if(key.length!==32||key.toString('base64')!==aes+'=')return null;
 return {token,key,appId,path};
}
function verify(signature,values){
 if(typeof signature!=='string'||!/^[a-f0-9]{40}$/.test(signature))reject(403);
 const expected=crypto.createHash('sha1').update(values.sort().join('')).digest();
 if(!crypto.timingSafeEqual(expected,Buffer.from(signature,'hex')))reject(403);
}
function query(event,time){
 const q=event.queryStringParameters;
 if(!q||typeof q!=='object'||Array.isArray(q)||typeof q.timestamp!=='string'||!/^\d{1,12}$/.test(q.timestamp)||typeof q.nonce!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(q.nonce))reject(403);
 const stamp=Number(q.timestamp)*1000;
 if(!Number.isSafeInteger(stamp)||Math.abs(time-stamp)>300000)reject(403);
 return q;
}
function json(bytes){
 try{const text=bytes.toString('utf8');if(!Buffer.from(text,'utf8').equals(bytes))reject(400);const result=JSON.parse(text);if(!result||typeof result!=='object'||Array.isArray(result))reject(400);return result;}
 catch(_){reject(400);}
}
function body(event){
 if(typeof event.body!=='string'||(event.isBase64Encoded!==undefined&&typeof event.isBase64Encoded!=='boolean')||event.body.length>22000)reject(400);
 let bytes=Buffer.from(event.body,'utf8');
 if(event.isBase64Encoded){bytes=Buffer.from(event.body,'base64');if(bytes.toString('base64')!==event.body)reject(400);}
 if(bytes.length>16384)reject(400);
 return json(bytes);
}
function decrypt(encrypted,cfg){
 if(typeof encrypted!=='string'||encrypted.length>16384||!/^[A-Za-z0-9+/]+={0,2}$/.test(encrypted))reject(400);
 const bytes=Buffer.from(encrypted,'base64');
 if(bytes.toString('base64')!==encrypted||!bytes.length||bytes.length%32)reject(400);
 let padded;
 try{const cipher=crypto.createDecipheriv('aes-256-cbc',cfg.key,cfg.key.subarray(0,16));cipher.setAutoPadding(false);padded=Buffer.concat([cipher.update(bytes),cipher.final()]);}catch(_){reject(403);}
 const pad=padded[padded.length-1];if(pad<1||pad>32||!padded.subarray(-pad).every(value=>value===pad))reject(403);
 const raw=padded.subarray(0,-pad);if(raw.length<21)reject(403);
 const length=raw.readUInt32BE(16),end=20+length;
 if(length<2||end>raw.length||!raw.subarray(end).equals(Buffer.from(cfg.appId)))reject(403);
 return json(raw.subarray(20,end));
}
function verdict(event,appId){
 if(event.appid!==appId||event.version!==2||typeof event.trace_id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(event.trace_id)||!Number.isSafeInteger(event.errcode)||Math.abs(event.errcode)>=1000000000)reject(400);
 const suggest=event.errcode===0?event.result?.suggest:'';
 if(event.errcode===0&&!['pass','review','risky'].includes(suggest))reject(400);
 return {traceId:event.trace_id,errcode:event.errcode,suggest};
}
function createMediaHttpCallback({repo,reviewStore,env,now=Date.now}){
 return async event=>{
  const cfg=config(env);if(!cfg)return response(503,'unavailable');
  if(event?.path!==cfg.path)return response(404,'not found');
  if(!['GET','POST'].includes(event.httpMethod))return response(405,'method not allowed');
  try{
   const time=now(),q=query(event,time);
   if(event.httpMethod==='GET'){
    if(typeof q.echostr!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(q.echostr))reject(400);
    verify(q.signature,[cfg.token,q.timestamp,q.nonce]);return response(200,q.echostr);
   }
   const outer=body(event);if(typeof outer.Encrypt!=='string')reject(400);
   if(q.encrypt_type!=='aes')reject(403);
   verify(q.msg_signature,[cfg.token,q.timestamp,q.nonce,outer.Encrypt]);
   const message=decrypt(outer.Encrypt,cfg),isMedia=message.MsgType==='event'&&message.Event==='wxa_media_check';
   let outcome='observed';
   if(isMedia){const result=await reviewStore.receive(verdict(message,cfg.appId));outcome=result.applied?'applied':result.matched?'ignored':'unmatched';}
   // A single bounded receipt confirms transport; never persist event/context or identities.
   await repo.runTransaction(tx=>tx.set('readiness_probes','media-http-latest',{kind:'media-http-diagnostic',schemaVersion:1,observedAt:time,eventTypeClass:isMedia?'media':'other',outcome}));
   return response(200,'success');
  }catch(error){return response([400,403].includes(error?.status)?error.status:503,'request not accepted');}
 };
}
module.exports={createMediaHttpCallback};
