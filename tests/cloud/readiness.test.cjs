const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const formalApp='wx7f02dd2e11a071cb';
const envId='wechatmini-dev-d7gwuxyqt2ff2e0a2';
function server(context,broken=false,databaseCheck,storageCheck,privacyCheck){
  const path=`${__dirname}/../../cloudfunctions/readiness/index.js`;
  assert.ok(existsSync(path),'readiness cloud function must exist');
  const exports={};const dynamic=Symbol('current env');let initialized;
  runInNewContext(readFileSync(path,'utf8'),{exports,process:{versions:{node:'test-runtime'},env:{READINESS_DEVELOPER_HASHES:['private-user','real','trusted'].map(id=>require('node:crypto').createHash('sha256').update(`${formalApp}:${id}`).digest('hex')).join(',')}},require:name=>{
    if(name==='./developer-access')return require('../../cloudfunctions/readiness/developer-access');
    if(name==='./database-check')return {checkDatabase:databaseCheck};
    if(name==='./storage-check')return {checkStorage:storageCheck};
    if(name==='./privacy-check')return privacyCheck;
    assert.equal(name,'wx-server-sdk');
    return {DYNAMIC_CURRENT_ENV:dynamic,init:options=>{initialized=options.env;},database:()=>({trustedDatabase:true}),getWXContext:()=>{if(broken)throw Error('secret-openid');return context;}};
  }});
  return {call:async input=>{const result=await exports.main(input);assert.equal(initialized,dynamic);return result;}};
}
test('cloud identity comes from trusted context and response never contains the raw openid',async()=>{
  const h=server({OPENID:'private-user',APPID:formalApp});
  const result=await h.call({OPENID:'forged',APPID:'forged'});
  assert.equal(result.ok,true);assert.equal(result.identityVerified,true);assert.equal(result.appId,formalApp);
  assert.equal(result.nodeVersion,'test-runtime');assert.equal(JSON.stringify(result).includes('private-user'),false);
});
test('missing context and wrong app cannot be repaired by forged event identity',async()=>{
  for(const context of [{},{OPENID:'user',APPID:'wx-other'},{APPID:formalApp}]){
    const result=await server(context).call({OPENID:'forged',APPID:formalApp});
    assert.equal(result.ok,false);assert.equal(result.code,'UNAUTHENTICATED');
  }
});
test('server exceptions are sanitized rather than returning credentials or false success',async()=>{
  const result=await server({},true).call({});
  assert.equal(result.ok,false);assert.equal(result.code,'CHECK_FAILED');assert.equal(JSON.stringify(result).includes('secret-openid'),false);
});
test('database action authenticates before accessing the probe and ignores client-supplied targets',async()=>{
  let calls=0;
  const probe=async db=>{calls++;assert.equal(db.trustedDatabase,true);return{ok:true,databaseVerified:true,protocolVersion:1};};
  const denied=await server({APPID:formalApp},false,probe).call({action:'database',OPENID:'forged'});
  assert.equal(denied.ok,false);assert.equal(calls,0);
  const allowed=await server({APPID:formalApp,OPENID:'real'},false,probe).call({action:'database',collection:'spaces',docId:'someone-else'});
  assert.equal(allowed.databaseVerified,true);assert.equal(allowed.identityVerified,true);assert.equal(allowed.appId,formalApp);assert.equal(calls,1);
  const unknown=await server({APPID:formalApp,OPENID:'real'},false,probe).call({action:'deleteEverything'});
  assert.equal(unknown.ok,false);assert.equal(unknown.code,'INVALID_ACTION');assert.equal(calls,1);
});
test('storage action authenticates first and passes only image payload to the trusted SDK helper',async()=>{
  let calls=0;const probe=async(sdk,image)=>{calls++;assert.equal(typeof sdk.database,'function');assert.equal(image,'synthetic-fixture');return{ok:true,storageVerified:true};};
  const denied=await server({APPID:formalApp},false,undefined,probe).call({action:'storage',imageBase64:'synthetic-fixture',OPENID:'forged'});assert.equal(denied.ok,false);assert.equal(calls,0);
  const result=await server({APPID:formalApp,OPENID:'trusted'},false,undefined,probe).call({action:'storage',imageBase64:'synthetic-fixture',fileID:'someone-else',cloudPath:'business/private.jpg'});
  assert.equal(result.storageVerified,true);assert.equal(result.identityVerified,true);assert.equal(calls,1);
});
test('privacy prepare and finish use only the trusted openid and fixed action payload',async()=>{
  let calls=0;const helper={preparePrivacy:async(_sdk,owner,image)=>{calls++;assert.equal(owner,'trusted');assert.equal(image,'fixture');return{ok:true,privacyProtocolVersion:1};},finishPrivacy:async(_sdk,owner,id)=>{calls++;assert.equal(owner,'trusted');assert.equal(id,'probe');return{ok:true,privacyCleanupVerified:true};}};
  const denied=await server({APPID:formalApp},false,undefined,undefined,helper).call({action:'privacyPrepare',OPENID:'forged'});assert.equal(denied.ok,false);assert.equal(calls,0);
  const h=server({APPID:formalApp,OPENID:'trusted'},false,undefined,undefined,helper);
  assert.equal((await h.call({action:'privacyPrepare',imageBase64:'fixture',OPENID:'forged'})).privacyProtocolVersion,1);
  assert.equal((await h.call({action:'privacyFinish',probeId:'probe',fileID:'some-other-file',OPENID:'forged'})).privacyCleanupVerified,true);assert.equal(calls,2);
});

function client({environment=envId,capable=true,fail=false,response}={}){
  const path=`${__dirname}/../../miniprogram/services/cloud-readiness.ts`;
  assert.ok(existsSync(path),'cloud readiness service must exist');
  let call;let initialized;let service;
  const source=stripTypeScriptTypes(readFileSync(path,'utf8')).replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');
  runInNewContext(`${source}\nservice={identity:runCloudReadiness,database:typeof runDatabaseReadiness==='function'?runDatabaseReadiness:undefined};`,{
    runtime:{mode:'preview',cloudEnvId:environment},
    wx:{getAccountInfoSync:()=>({miniProgram:{appId:formalApp,envVersion:'develop',version:''}}),cloud:capable?{
      init:options=>{initialized=options;},callFunction:async options=>{call=options;if(fail)throw Error('private-diagnostic');return {result:response||{ok:true,service:'wechatmini-readiness',identityVerified:true,appId:formalApp,nodeVersion:'test-runtime'}};}
    }:undefined},set service(value){service=value;},
  });
  return {run:()=>service.identity(),runDatabase:()=>{assert.equal(typeof service.database,'function','database client must exist');return service.database();},getCall:()=>call,getInit:()=>initialized};
}
test('client explicitly targets configured environment and verifies server identity result',async()=>{
  const h=client();const result=await h.run();
  assert.equal(h.getInit().env,envId);assert.equal(h.getInit().traceUser,false);
  assert.equal(h.getCall().name,'readiness');assert.equal(h.getCall().config.env,envId);
  assert.equal(result.appId,formalApp);assert.equal(result.nodeVersion,'test-runtime');
});
test('client rejects unavailable SDK or missing configuration without making a request',async()=>{
  for(const options of [{capable:false},{environment:''}]){const h=client(options);await assert.rejects(h.run());assert.equal(h.getCall(),undefined);}
});
test('failed cloud call or invalid result cannot appear as a passed connection',async()=>{
  for(const options of [{fail:true},{response:{ok:false,code:'UNAUTHENTICATED'}},{response:{ok:true}},{response:{ok:true,service:'wechatmini-readiness',identityVerified:true,appId:'wx-other',nodeVersion:'x'}}]){
    const h=client(options);await assert.rejects(h.run(),error=>!error.message.includes('private-diagnostic'));
  }
});
const databasePassed={ok:true,service:'wechatmini-readiness',identityVerified:true,appId:formalApp,nodeVersion:'test-runtime',protocolVersion:1,databaseVerified:true,readWriteVerified:true,commitVerified:true,rollbackVerified:true,cleanupVerified:true};
test('database client requests the fixed action and requires every verification flag',async()=>{
  const h=client({response:databasePassed});const result=await h.runDatabase();
  assert.equal(h.getCall().data.action,'database');assert.equal(h.getCall().config.env,envId);assert.equal(result.appId,formalApp);
  for(const key of ['databaseVerified','readWriteVerified','commitVerified','rollbackVerified','cleanupVerified']){
    await assert.rejects(client({response:{...databasePassed,[key]:false}}).runDatabase());
  }
  await assert.rejects(client().runDatabase()); // An old identity-only deployment cannot pass a database check.
  await assert.rejects(client({response:{...databasePassed,protocolVersion:2}}).runDatabase());
});
test('database failures expose only bounded stage/probe information and missing capabilities never call the cloud',async()=>{
  const h=client({response:{...databasePassed,ok:false,stage:'cleanup',probeId:'a'.repeat(32),message:'secret-openid'}});
  await assert.rejects(h.runDatabase(),error=>error.message.includes('清理')&&error.message.includes('a'.repeat(32))&&!error.message.includes('secret-openid'));
  const offline=client({capable:false});await assert.rejects(offline.runDatabase());assert.equal(offline.getCall(),undefined);
});
