const crypto=require('node:crypto');
const env={PHOTO_CALLBACK_ENABLED:'true',PHOTO_CALLBACK_TOKEN:'AAAAA',PHOTO_CALLBACK_AES_KEY:'A'.repeat(43),ALLOWED_APP_ID:'wxba5fad812f8e6fb9'};
const now=1714112445000,path='/wechat/media-review';
const sign=values=>crypto.createHash('sha1').update(values.sort().join('')).digest('hex');
function encryptedRequest(message,options={}){
 const appId=options.appId||env.ALLOWED_APP_ID,key=Buffer.from(env.PHOTO_CALLBACK_AES_KEY+'=','base64'),body=Buffer.from(JSON.stringify(message));
 const len=Buffer.alloc(4);len.writeUInt32BE(body.length);let raw=Buffer.concat([Buffer.alloc(16,7),len,body,Buffer.from(appId)]);const pad=32-raw.length%32;raw=Buffer.concat([raw,Buffer.alloc(pad,pad)]);
 if(options.badPadding)raw[raw.length-2]=0;
 const cipher=crypto.createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);const encrypted=Buffer.concat([cipher.update(raw),cipher.final()]).toString('base64');
 const timestamp=String(options.timestamp??Math.floor(now/1000)),nonce='415670741';
 return {httpMethod:'POST',path,queryStringParameters:{encrypt_type:'aes',timestamp,nonce,msg_signature:sign([env.PHOTO_CALLBACK_TOKEN,timestamp,nonce,encrypted])},isBase64Encoded:false,body:JSON.stringify({Encrypt:encrypted})};
}
const media=(trace='trace-test')=>({MsgType:'event',Event:'wxa_media_check',appid:env.ALLOWED_APP_ID,version:2,trace_id:trace,errcode:0,result:{suggest:'pass'},FromUserName:'private-identity',detail:[{private:'never-persist'}]});
module.exports={env,now,path,sign,encryptedRequest,media};
