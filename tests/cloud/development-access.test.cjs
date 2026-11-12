const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {harness}=require('../anniversary/harness.cjs');
const root=path.resolve(__dirname,'../..'),appId='wx7f02dd2e11a071cb';
const hash=id=>crypto.createHash('sha256').update(`${appId}:${id}`).digest('hex');
function client(version,mode='cloud') {
  const h=harness(mode);let sideEffects=0;
  h.wx.getAccountInfoSync=()=>{if(version==='throws')throw Error('private identity');return {miniProgram:{appId,envVersion:version}};};
  h.wx.getFileSystemManager=()=>{sideEffects++;throw Error('file access');};
  h.wx.cloud.init=()=>{sideEffects++;};
  h.wx.cloud.callFunction=async options=>{sideEffects++;h.calls.push(options);return {result:{ok:true,service:'wechatmini-readiness',identityVerified:true,appId,nodeVersion:'test'}};};
  return {...h,effects:()=>sideEffects};
}
test('all non-develop and unknown versions reject every direct service before file or cloud side effects',async()=>{
  for(const version of ['trial','release',undefined,'unexpected','throws']){
    const h=client(version);
    const readiness=h.load('services/cloud-readiness'),media=h.load('services/media-readiness');
    const actions=[()=>readiness.runCloudReadiness(),()=>readiness.runDatabaseReadiness(),()=>readiness.runStorageReadiness(),()=>readiness.runTextReadiness(),()=>readiness.requestReadiness('identity'),()=>h.load('services/privacy-readiness').runPrivacyReadiness(),()=>h.load('services/callback-isolation').runCallbackIsolation(),()=>media.startMediaReadiness(),()=>media.queryMediaReadiness(),()=>media.finishMediaReadiness('a'.repeat(32))];
    for(const run of actions)await assert.rejects(run());
    assert.equal(h.effects(),0,`unexpected side effects for ${version}`);
  }
});
test('the develop gate is independent of cloud versus preview business mode',async()=>{
  for(const mode of ['cloud','preview']){
    const h=client('develop',mode);const result=await h.load('services/cloud-readiness').runCloudReadiness();
    assert.equal(result.appId,appId);assert.equal(h.calls[0].name,'readiness');assert.equal(h.calls[0].config.env,'exact-env');
    const p=h.page('us');assert.equal(p.data.showCloudCheck,true);const routes=[];h.wx.navigateTo=o=>routes.push(o.url);p.onCloudCheck();assert.deepEqual(routes,['/pages/cloud-check/index']);
  }
});
test('direct check page entry in trial and release neither restores a probe nor runs button actions',async()=>{
  for(const version of ['trial','release',undefined,'throws']){
    const h=client(version),p=h.page('cloud-check');p.onLoad();await p.onShow();
    for(const method of ['onCheck','onCheckDatabase','onCheckStorage','onCheckPrivacy','onCheckText','onCheckCallback','onStartMedia','onQueryMedia','onFinishMedia'])await p[method]();
    assert.equal(p.data.checksAllowed,false);assert.equal(p.data.envId,'');assert.equal(h.effects(),0);
    const us=h.page('us');assert.equal(us.data.showCloudCheck,false);const routes=[];h.wx.navigateTo=o=>routes.push(o.url);us.onCloudCheck();assert.equal(routes.length,0);
  }
});
test('an unavailable account-info API fails closed without invoking probes',async()=>{
  const h=client('develop');delete h.wx.getAccountInfoSync;
  await assert.rejects(h.load('services/cloud-readiness').runCloudReadiness());
  const p=h.page('cloud-check');p.onLoad();await p.onShow();assert.equal(h.effects(),0);
});
test('the develop check page restores only a query and never automatically submits a test image',async()=>{
  const h=client('develop'),p=h.page('cloud-check');p.onLoad();await p.onShow();
  assert.equal(p.data.checksAllowed,true);assert.equal(p.data.envId,'exact-env');assert.equal(h.calls.length,1);assert.equal(h.calls[0].data.action,'mediaQuery');
});
function server(configuration,context={APPID:appId,OPENID:'developer'}) {
  const env={READINESS_DEVELOPER_HASHES:configuration},effects=[],exports={};
  const sdk={DYNAMIC_CURRENT_ENV:'current',init(){},getWXContext:()=>context,database:()=>{effects.push('db');return {};}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'cloudfunctions/readiness/index.js'),'utf8'),{exports,process:{env,versions:{node:'test'}},require:name=>{
    if(name==='wx-server-sdk')return sdk;
    if(name==='./database-check')return {checkDatabase:async()=>{effects.push('probe');return {ok:true,databaseVerified:true};}};
    return require(path.join(root,'cloudfunctions/readiness',name));
  }});
  return {call:event=>exports.main(event),env,effects};
}
test('empty malformed or mismatching server allowlists reject all actions before accessing a probe',async()=>{
  for(const config of [undefined,'',' ','invalid',`${hash('developer')},invalid`,hash('other'),JSON.stringify([hash('developer')]),'a'.repeat(4097)]){
    const h=server(config);
    for(const action of ['identity','database','storage','privacyPrepare','privacyFinish','text','callbackControl','mediaStart','mediaQuery','mediaFinish']){
      const result=await h.call({action,OPENID:'developer',envVersion:'develop',READINESS_DEVELOPER_HASHES:hash('developer')});
      assert.equal(result.ok,false);assert.equal(result.code,'DEVELOPER_REQUIRED');assert.equal(JSON.stringify(result).includes(hash('developer')),false);
    }
    assert.equal(h.effects.length,0);
  }
});
test('allowlisted trusted identity succeeds and allowlist changes take effect on the next invocation',async()=>{
  const h=server(` ${hash('other')}, ${hash('developer')} `);
  const result=await h.call({action:'database',OPENID:'forged',envVersion:'release'});assert.equal(result.databaseVerified,true);assert.deepEqual(h.effects,['db','probe']);assert.equal(JSON.stringify(result).includes('developer'),false);
  h.env.READINESS_DEVELOPER_HASHES=hash('other');assert.equal((await h.call({action:'identity'})).code,'DEVELOPER_REQUIRED');
  h.env.READINESS_DEVELOPER_HASHES=hash('developer');assert.equal((await h.call({})).identityVerified,true);
});
test('forged event identities cannot repair an unauthorized context or a different app',async()=>{
  for(const context of [{APPID:appId,OPENID:'other'},{APPID:'other-app',OPENID:'developer'},{APPID:appId}]){
    const h=server(hash('developer'),context),r=await h.call({action:'database',APPID:appId,OPENID:'developer',userInfo:{openId:'developer'},developerHash:hash('developer')});
    assert.equal(r.ok,false);assert.equal(h.effects.length,0);assert.equal(JSON.stringify(r).includes('developer'),false);
  }
});
test('the local hash CLI prints only the configured-app digest and rejects malformed input',()=>{
  const script=path.join(root,'scripts/readiness-developer-hash.cjs');
  const good=spawnSync(process.execPath,[script],{input:'local-test-user\n',encoding:'utf8'});
  assert.equal(good.status,0);assert.equal(good.stdout.trim(),hash('local-test-user'));assert.equal(good.stderr.includes('local-test-user'),false);
  for(const input of ['','\n','invalid value\n']){const r=spawnSync(process.execPath,[script],{input,encoding:'utf8'});assert.equal(r.status,1);assert.equal(r.stdout,'');assert.equal(r.stderr.includes('invalid value'),false);}
});
