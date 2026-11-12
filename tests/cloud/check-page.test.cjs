const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');const {stripTypeScriptTypes}=require('node:module');const {runInNewContext}=require('node:vm');
function page(run,databaseRun=run,storageRun=run,privacyRun=run,textRun=run,callbackRun=run,media={start:run,query:run,finish:run}){
  const path=`${__dirname}/../../miniprogram/pages/cloud-check/index.ts`;assert.ok(existsSync(path),'cloud check page must exist');let definition;
  const source=stripTypeScriptTypes(readFileSync(path,'utf8')).replace(/^import .*?;\s*$/gm,'');
  runInNewContext(source,{Page:value=>{definition=value;},developmentChecksAvailable:()=>true,runtime:{cloudEnvId:'test-env'},runCloudReadiness:run,runDatabaseReadiness:databaseRun,runStorageReadiness:storageRun,runPrivacyReadiness:privacyRun,runTextReadiness:textRun,runCallbackIsolation:callbackRun,startMediaReadiness:media.start,queryMediaReadiness:media.query,finishMediaReadiness:media.finish});
  const result={data:JSON.parse(JSON.stringify(definition.data)),setData(values){Object.assign(this.data,values);}};
  for(const[key,value]of Object.entries(definition))if(typeof value==='function')result[key]=value.bind(result);
  result.onLoad();return result;
}
test('cloud check page prevents concurrent runs and reports only a completed real-service result',async()=>{
  let complete;let calls=0;const target=page(()=>{calls++;return new Promise(resolve=>{complete=resolve;});});
  const pending=target.onCheck();await target.onCheck();assert.equal(calls,1);assert.equal(target.data.status,'checking');
  complete({appId:'test-app',nodeVersion:'test-node'});await pending;
  assert.equal(target.data.status,'passed');assert.equal(target.data.appId,'test-app');assert.equal(target.data.nodeVersion,'test-node');
});
test('failed recheck clears a previous success result and remains retryable',async()=>{
  let fail=false;const target=page(async()=>{if(fail)throw Error('连接失败');return{appId:'test-app',nodeVersion:'test-node'};});
  await target.onCheck();fail=true;await target.onCheck();assert.equal(target.data.status,'failed');assert.equal(target.data.appId,'');assert.equal(target.data.nodeVersion,'');assert.equal(target.data.error,'连接失败');
  fail=false;await target.onCheck();assert.equal(target.data.status,'passed');
});
test('database and identity checks cannot overlap and failed database retry clears old success',async()=>{
  let complete;let identityCalls=0;let fail=false;
  const target=page(async()=>{identityCalls++;return{appId:'test-app',nodeVersion:'test-node'};},()=>new Promise((resolve,reject)=>{complete=()=>fail?reject(Error('数据库未通过')):resolve({appId:'test-app',nodeVersion:'test-node'});}));
  assert.equal(typeof target.onCheckDatabase,'function','database page action must exist');
  let pending=target.onCheckDatabase();await target.onCheck();await target.onCheckDatabase();
  assert.equal(identityCalls,0);assert.equal(target.data.databaseStatus,'checking');complete();await pending;
  assert.equal(target.data.databaseStatus,'passed');assert.equal(target.data.databaseAppId,'test-app');
  fail=true;pending=target.onCheckDatabase();assert.equal(target.data.databaseAppId,'');complete();await pending;
  assert.equal(target.data.databaseStatus,'failed');assert.equal(target.data.databaseError,'数据库未通过');
  assert.equal(target.data.databaseNodeVersion,'');
});
test('an identity request in progress blocks the database button handler',async()=>{
  let complete;let databaseCalls=0;
  const target=page(()=>new Promise(resolve=>{complete=resolve;}),async()=>{databaseCalls++;return{};});
  assert.equal(typeof target.onCheckDatabase,'function','database page action must exist');
  const pending=target.onCheck();await target.onCheckDatabase();assert.equal(databaseCalls,0);
  complete({appId:'test-app',nodeVersion:'test-node'});await pending;
});
test('storage checks block all three buttons and failed retry clears previous metrics',async()=>{
  let complete;let otherCalls=0;let fail=false;
  const target=page(async()=>{otherCalls++;return{};},async()=>{otherCalls++;return{};},()=>new Promise((resolve,reject)=>{complete=()=>fail?reject(Error('清理失败')):resolve({appId:'test-app',nodeVersion:'16.13.1',bytes:524288,base64Bytes:699052,uploadMs:100,downloadMs:80,serverMs:250,roundTripMs:600});}));
  assert.equal(typeof target.onCheckStorage,'function','storage page action must exist');
  let pending=target.onCheckStorage();await target.onCheck();await target.onCheckDatabase();await target.onCheckStorage();
  assert.equal(otherCalls,0);assert.equal(target.data.storageStatus,'checking');complete();await pending;
  assert.equal(target.data.storageStatus,'passed');assert.equal(target.data.storageRoundTripMs,600);
  fail=true;pending=target.onCheckStorage();assert.equal(target.data.storageBytes,0);assert.equal(target.data.storageAppId,'');complete();await pending;
  assert.equal(target.data.storageStatus,'failed');assert.equal(target.data.storageRoundTripMs,0);assert.equal(target.data.storageError,'清理失败');
});
test('a database check in progress cannot start a storage request',async()=>{
  let complete;let storageCalls=0;
  const target=page(async()=>({}),()=>new Promise(resolve=>{complete=resolve;}),async()=>{storageCalls++;return{};});
  assert.equal(typeof target.onCheckStorage,'function','storage page action must exist');
  const pending=target.onCheckDatabase();await target.onCheckStorage();assert.equal(storageCalls,0);complete({appId:'test-app',nodeVersion:'16.13.1'});await pending;
});
test('privacy request blocks all four handlers and a failed retry clears old denial results',async()=>{
  let complete;let otherCalls=0;let fail=false;
  const other=async()=>{otherCalls++;return{};};
  const target=page(other,other,other,()=>new Promise(resolve=>{complete=()=>resolve({passed:!fail,download:fail?'unknown':'denied',url:'denied',upload:'denied',localCleanupVerified:true,cloudCleanupVerified:true,error:fail?'未确认拒绝':''});}));
  assert.equal(typeof target.onCheckPrivacy,'function','privacy page action must exist');
  let pending=target.onCheckPrivacy();await target.onCheck();await target.onCheckDatabase();await target.onCheckStorage();await target.onCheckPrivacy();assert.equal(otherCalls,0);complete();await pending;
  assert.equal(target.data.privacyStatus,'passed');assert.equal(target.data.privacyDownload,'denied');
  fail=true;pending=target.onCheckPrivacy();assert.equal(target.data.privacyDownload,'unknown');complete();await pending;
  assert.equal(target.data.privacyStatus,'failed');assert.equal(target.data.privacyDownload,'unknown');assert.equal(target.data.privacyError,'未确认拒绝');
});

test('text check blocks all five actions and failed retries clear old verdict and trace',async()=>{
  let complete;let others=0;let fail=false;const other=async()=>{others++;return{};};
  const target=page(other,other,other,other,()=>new Promise((resolve,reject)=>{complete=()=>fail?reject(Error('额度不足')):resolve({passed:true,suggest:'pass',traceId:'safe-trace'});}));
  assert.equal(typeof target.onCheckText,'function','text page action must exist');
  let pending=target.onCheckText();await target.onCheck();await target.onCheckDatabase();await target.onCheckStorage();await target.onCheckPrivacy();await target.onCheckText();assert.equal(others,0);complete();await pending;
  assert.equal(target.data.textStatus,'passed');assert.equal(target.data.textSuggest,'pass');assert.equal(target.data.textTraceId,'safe-trace');
  fail=true;pending=target.onCheckText();assert.equal(target.data.textSuggest,'');assert.equal(target.data.textTraceId,'');complete();await pending;
  assert.equal(target.data.textStatus,'failed');assert.equal(target.data.textError,'额度不足');
});
test('existing checks block text requests and risk verdicts remain visible without approval',async()=>{
  for(const action of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy']){
    let complete;let texts=0;const other=()=>new Promise(resolve=>{complete=()=>resolve({passed:true});});
    const target=page(other,other,other,other,async()=>{texts++;return{};});
    assert.equal(typeof target.onCheckText,'function','text page action must exist');
    const pending=target[action]();await target.onCheckText();assert.equal(texts,0);complete();await pending;
  }
  for(const suggest of ['risky','review']){
    const target=page(async()=>({}),undefined,undefined,undefined,async()=>({passed:false,suggest,traceId:'safe-trace'}));
    await target.onCheckText();assert.equal(target.data.textStatus,'completed');assert.equal(target.data.textSuggest,suggest);assert.equal(target.data.textTraceId,'safe-trace');
  }
});

test('callback isolation blocks all six checks and retry clears prior platform denial',async()=>{
  let complete;let others=0;let passed=true;const other=async()=>{others++;return{};};
  const target=page(other,other,other,other,other,()=>new Promise(resolve=>{complete=()=>resolve({passed,reason:passed?'平台权限拒绝':'未确认',code:'-1'});}));
  assert.equal(typeof target.onCheckCallback,'function','callback isolation page action must exist');
  let pending=target.onCheckCallback();for(const method of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy','onCheckText','onCheckCallback'])await target[method]();assert.equal(others,0);complete();await pending;assert.equal(target.data.callbackStatus,'passed');
  passed=false;pending=target.onCheckCallback();assert.equal(target.data.callbackReason,'');assert.equal(target.data.callbackCode,'');complete();await pending;assert.equal(target.data.callbackStatus,'failed');
});
test('each existing check prevents a simultaneous callback isolation request',async()=>{
  for(const method of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy','onCheckText']){
    let complete;let callbacks=0;const other=()=>new Promise(resolve=>{complete=()=>resolve({passed:true});});const target=page(other,other,other,other,other,async()=>{callbacks++;return{};});
    assert.equal(typeof target.onCheckCallback,'function','callback isolation page action must exist');const pending=target[method]();await target.onCheckCallback();assert.equal(callbacks,0);complete();await pending;
  }
});

const mediaObserved={probeId:'a'.repeat(32),mediaPhase:'accepted',mediaAccepted:true,mediaTraceId:'trace',mediaCallbackArrived:true,mediaSource:'wx_push_observed',mediaSourceConfirmed:false,mediaSuggest:'pass',mediaErrorCode:'0',mediaPassed:false,mediaCleanupVerified:false};
test('media submission blocks old checks, clears stale data and never renders an observed source as passed',async()=>{
  let finish;let calls=0;const other=async()=>{calls++;return{};};
  const target=page(other,other,other,other,other,other,{start:()=>new Promise(resolve=>{finish=resolve;}),query:async()=>mediaObserved,finish:async()=>mediaObserved});
  assert.equal(typeof target.onStartMedia,'function'); const pending=target.onStartMedia();
  for(const method of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy','onCheckText','onCheckCallback'])await target[method]();
  assert.equal(calls,0); assert.equal(target.data.mediaStatus,'checking');finish(mediaObserved);await pending;
  assert.equal(target.data.mediaStatus,'observed');assert.equal(target.data.mediaResult.mediaSourceConfirmed,false);
});
test('reenter restores server probe without submission and cleanup uses that generation',async()=>{
  let starts=0;let cleaned='';const other=async()=>({});
  const target=page(other,other,other,other,other,other,{start:async()=>{starts++;return mediaObserved;},query:async()=>mediaObserved,finish:async id=>{cleaned=id;return{...mediaObserved,mediaPhase:'cleaned',mediaCleanupVerified:true};}});
  assert.equal(typeof target.onShow,'function');await target.onShow();assert.equal(starts,0);assert.equal(target.data.mediaResult.probeId,mediaObserved.probeId);
  await target.onFinishMedia();assert.equal(cleaned,mediaObserved.probeId);assert.equal(target.data.mediaStatus,'cleaned');
});
test('all old checks block media actions and failed query clears prior results without retrying submission',async()=>{
  for(const method of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy','onCheckText','onCheckCallback']){
    let complete;let mediaCalls=0;const other=()=>new Promise(resolve=>{complete=()=>resolve({passed:true});});
    const m=async()=>{mediaCalls++;return mediaObserved;};const target=page(other,other,other,other,other,other,{start:m,query:m,finish:m});
    assert.equal(typeof target.onStartMedia,'function');const pending=target[method]();await target.onStartMedia();await target.onQueryMedia();await target.onFinishMedia();assert.equal(mediaCalls,0);complete();await pending;
  }
  let queries=0;const other=async()=>({});const target=page(other,other,other,other,other,other,{start:async()=>{throw Error('do not start');},query:async()=>{queries++;if(queries===1)return mediaObserved;throw Error('请恢复查询');},finish:other});
  await target.onQueryMedia();await target.onQueryMedia();assert.equal(queries,2);assert.equal(target.data.mediaResult,null);assert.equal(target.data.mediaStatus,'failed');
});
test('a refused media cleanup retains the probe and previous observation for recovery',async()=>{
  const other=async()=>({});const target=page(other,other,other,other,other,other,{start:async()=>mediaObserved,query:async()=>mediaObserved,finish:async()=>{throw Error('审核仍在处理中');}});
  await target.onQueryMedia();await target.onFinishMedia();
  assert.equal(target.data.mediaStatus,'failed');assert.equal(target.data.mediaResult?.probeId,mediaObserved.probeId);assert.match(target.data.mediaError,/审核仍在处理中/);
});
