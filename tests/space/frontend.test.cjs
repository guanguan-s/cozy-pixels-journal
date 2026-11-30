const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const root = path.resolve(__dirname, '../../miniprogram');
const space = id => ({ id, name: '小窝', coverKey: 'cat', version: 1, members: [{ id: 'u', displayName: '成员', avatarKey: 'cat' }], canInvite: true });
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
function harness(mode='cloud', enabled=true) {
  const app={globalData:{previewStore:{sample:'preview'},activityDrafts:{p:'活动'},diaryDrafts:{p:'日记'},eventDrafts:{p:'安排'}}};
  const cache = new Map(); const calls=[]; const modals=[]; let definition; let random=0;
  const wx = { cloud: { init() {}, callFunction: async options => { calls.push(options); return { result: {ok:true, data:{user:{id:'u',displayName:'成员',avatarKey:'cat'}, currentSpace:null},requestId:options.data.requestId} }; } },
    getRandomValues: options => options.success({randomValues:Uint8Array.from({length:16},()=>++random % 256).buffer}), hideShareMenu(){}, showShareMenu(){}, showToast(){}, navigateTo(){}, switchTab(){}, redirectTo(){}, showModal: options => modals.push(options) };
  function load(file) {
    const filename=path.resolve(root,file+(fs.existsSync(path.resolve(root,file+'.ts'))?'.ts':'.js')); if(cache.has(filename)) return cache.get(filename).exports;
    assert.ok(fs.existsSync(filename), `missing implementation: ${file}`);
    const module={exports:{}}; cache.set(filename,module);
    let source=stripTypeScriptTypes(fs.readFileSync(filename,'utf8'), {mode:'transform'});
    const names=[...source.matchAll(/export (?:async )?(?:function|class|const|let) (\w+)/g)].map(x=>x[1]);
    source=source.replace(/import \{([^}]+)\} from ['\"]([^'\"]+)['\"];?/g, (_,names,specifier)=>`const {${names}} = require('${specifier}');`).replace(/export (?=(?:async )?(?:function|class|const|let))/g,'') + `\nObject.assign(exports,{${names.join(',')}});`;
    vm.runInNewContext(`(function(require,module,exports){${source}\n})`,{wx,Page: d=>{definition=d;},getApp:()=>app,console,Uint8Array,ArrayBuffer})(specifier=>{
      if(specifier.endsWith('/config/runtime')) return {runtime:{mode,cloudEnvId:'exact-env'}};
      if(specifier.endsWith('/config/business')) return {business:{businessEnabled:enabled}};
      return load(path.relative(root,path.resolve(path.dirname(filename),specifier)));
    },module,module.exports); return module.exports;
  }
  function page(name) { load(`pages/${name}/index`); const p={...definition,data:JSON.parse(JSON.stringify(definition.data)),setData(values){Object.assign(this.data,values);}}; return p; }
  return {wx,load,page,calls,modals,app};
}
test('both gates prevent SDK calls including RNG',async()=>{
  for(const [mode,enabled] of [['preview',true],['cloud',false],['preview',false]]) {
    const h=harness(mode,enabled); h.wx.getRandomValues=()=>assert.fail('RNG in preview');
    await assert.rejects(h.load('services/api').callApi('session.get',{}),e=>e.code==='UNAVAILABLE'); assert.equal(h.calls.length,0);
  }
});
test('API pins environment and rejects mismatched requestId / malformed action data / raw errors',async()=>{
 const h=harness(); const api=h.load('services/api');
 await api.callApi('session.get',{},'request-1'); assert.equal(h.calls[0].config.env,'exact-env');
 for(const result of [{ok:true,data:{},requestId:'request-1'},{ok:true,data:{left:true},requestId:'other'},{ok:false,error:{code:'SECRET',message:'OPENID secret'},requestId:'request-1'}]) {
 h.wx.cloud.callFunction=async()=>({result}); await assert.rejects(api.callApi('space.leave',{spaceId:'a'},'request-1'), e=>!e.message.includes('secret'));
 }
});
test('latest session response and context epoch discard old response',async()=>{
 const h=harness(); const s=h.load('services/session'); const a=deferred(); const b=deferred(); let i=0;
 h.wx.cloud.callFunction=o=> (++i===1?a:b).promise.then(data=>({result:{ok:true,data,requestId:o.data.requestId}}));
 const first=s.refreshSession(); const second=s.refreshSession(); b.resolve({user:{id:'u',displayName:'',avatarKey:''},currentSpace:space('new')}); await second;
 a.resolve({user:{id:'u',displayName:'',avatarKey:''},currentSpace:space('old')}); await first; assert.equal(s.getSession().currentSpace.id,'new');
});
test('leave failure confirms new space and clears only old space cache; preview remains untouched',async()=>{
 const h=harness(); const s=h.load('services/session'); const preview=JSON.stringify(h.app.globalData); s.applySpace(space('old')); s.spaceCache.old={draft:'old'}; s.spaceCache.new={draft:'new'};
 h.wx.cloud.callFunction=async o=> {if(o.data.action==='space.leave') throw Error('timeout'); return {result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:''},currentSpace:space('new')},requestId:o.data.requestId}};};
 assert.equal(await s.leaveSpace('old','leave-key'),'left'); assert.equal(s.getSession().currentSpace.id,'new'); assert.equal(s.spaceCache.old,undefined); assert.ok(s.spaceCache.new); assert.equal(JSON.stringify(h.app.globalData),preview);
});
test('unknown leave retains state and same target session allows retry',async()=>{
 const h=harness(); const s=h.load('services/session'); s.applySpace(space('old'));
 h.wx.cloud.callFunction=async()=>{throw Error('timeout');}; assert.equal(await s.leaveSpace('old','same-key'),'unknown'); assert.equal(s.getSession().currentSpace.id,'old');
 h.wx.cloud.callFunction=async o=>{if(o.data.action==='space.leave') throw Error(); return {result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:''},currentSpace:space('old')},requestId:o.data.requestId}};}; assert.equal(await s.leaveSpace('old','same-key'),'retryable');
});
test('late successful leave cannot clear a switched current space',async()=>{
 const h=harness();const s=h.load('services/session');s.applySpace(space('old'));const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{left:true},requestId:o.data.requestId}}));
 const pending=s.leaveSpace('old','key'); await new Promise(r=>setImmediate(r)); s.applySpace(space('new'));d.resolve(); await pending;assert.equal(s.getSession().currentSpace.id,'new');
});
test('onboarding double submit and network retry preserve requestId and form, refusing changed uncertain payload',async()=>{
 const h=harness();const p=h.page('onboarding');p.data.name='原名';const d=deferred();h.wx.cloud.callFunction=()=>d.promise;
 const first=p.onCreate();await p.onCreate();await new Promise(r=>setImmediate(r));d.reject(Error('network'));await first;assert.equal(p.data.name,'原名');const id=p.data.pendingRequestId;assert.ok(id);
 p.data.name='改名';await p.onCreate();assert.equal(p.data.pendingRequestId,id);assert.match(p.data.error,/原|确认|重试/);
});
test('invite load never accepts; explicit confirmation and failure retain token/key',async()=>{
 const h=harness();const p=h.page('invite');p.onLoad({token:'invite-token'});assert.equal(h.calls.length,0);assert.equal(p.data.token,'invite-token');
 await p.onAccept();assert.equal(h.modals.length,1);assert.equal(h.calls.length,0);
 h.wx.cloud.callFunction=async()=>{throw Error('secret');}; await h.modals[0].success({confirm:true});assert.equal(p.data.token,'invite-token');assert.ok(p.data.pendingRequestId);
 const key=p.data.pendingRequestId;await p.onAccept();await h.modals[1].success({confirm:true});assert.equal(p.data.pendingRequestId,key);
});
test('preview pages do no business calls and invitation is unshareable until token generated',async()=>{
 const h=harness('preview',false);for(const name of ['onboarding','invite','space-settings']) {const p=h.page(name);if(p.onLoad)p.onLoad({token:'token'});if(p.onShow)await p.onShow();if(p.onCreate)await p.onCreate();if(p.onInvite)await p.onInvite();if(p.onAccept)await p.onAccept();assert.equal(h.calls.length,0);}
 const p=h.page('space-settings');assert.equal(p.onShareAppMessage(),undefined);
});
test('SDK initializes only exact environment and missing SDK cannot fall back',async()=>{
 const h=harness(); const environments=[]; h.wx.cloud.init=o=>environments.push(o.env); const api=h.load('services/api');await api.callApi('session.get',{});assert.deepEqual(environments,['exact-env']);
 h.wx.cloud=undefined; await assert.rejects(api.callApi('session.get',{}),e=>e.code==='UNAVAILABLE');
});
test('space response does not infer current user from the first member',()=>{
 const h=harness();const s=h.load('services/session');s.applySpace(space('a'));assert.equal(s.getSession().user,null);
});
test('settings refresh, update failure retains fields and version; invite share is generic and reused after refresh',async()=>{
 const h=harness();const p=h.page('space-settings');let actionCalls=[];
 h.wx.cloud.callFunction=async o=>{actionCalls.push(o.data);let data;
 if(o.data.action==='session.get')data={user:{id:'u',displayName:'成员',avatarKey:'cat'},currentSpace:space('a')};
 if(o.data.action==='space.invite')data={token:'abc/secret',expiresAt:Date.now()+86400000};
 if(o.data.action==='space.update')throw Error('server secret');return {result:{ok:true,data,requestId:o.data.requestId}};};
 await p.onShow();assert.equal(p.data.valid,true);assert.ok(p.onShareAppMessage().path.includes('token='));
 p.onNameInput({detail:{value:'修改文字'}});await p.onSave();assert.equal(p.data.name,'修改文字');assert.equal(p.data.dirty,true);assert.equal(p.data.space.version,1);
 const key=p.data.pendingRequestId;await p.onSave();assert.equal(actionCalls.filter(x=>x.action==='space.update')[1].requestId,key);
 await p.onInvite();assert.equal(p.onShareAppMessage().path,'/pages/invite/index?token=abc%2Fsecret');assert.equal(p.onShareAppMessage().title.includes('小窝'),false);assert.equal(p.onShareAppMessage().imageUrl,'/assets/pixel/cat.png');
 await p.onShow();assert.ok(p.onShareAppMessage().path.includes('token='));assert.equal(p.data.name,'修改文字');
});
test('settings leave requires confirmation and unknown result keeps retry requestId and fields',async()=>{
 const h=harness();const p=h.page('space-settings');h.load('services/session').applySpace(space('a'));p.setData({space:space('a'),valid:true,name:'保留'});
 h.wx.cloud.callFunction=async()=>{throw Error('timeout');};p.onLeave();assert.equal(h.calls.length,0);assert.equal(h.modals.length,1);
 await h.modals[0].success({confirm:true});assert.match(p.data.leaveStatus,/暂时无法确认/);assert.equal(p.data.name,'保留');const key=p.data.pendingRequestId;assert.ok(key);
 p.onLeave();await h.modals[1].success({confirm:true});assert.equal(p.data.pendingRequestId,key);
});
test('successful accept disables further confirmation and keeps real session user unguessed',async()=>{
 const h=harness();const p=h.page('invite');p.onLoad({token:'token'});
 h.wx.cloud.callFunction=async o=>({result:{ok:true,data:{space:space('joined')},requestId:o.data.requestId}});
 await p.onAccept();await h.modals[0].success({confirm:true});assert.equal(p.data.joined,true);assert.equal(p.data.token,'');await p.onAccept();assert.equal(h.modals.length,1);
});
test('settings hidden during session fetch cannot restore valid actions',async()=>{
 const h=harness();const p=h.page('space-settings');const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:space('a')},requestId:o.data.requestId}}));
 const refresh=p.onShow();p.onHide();d.resolve();await refresh;assert.equal(p.data.valid,false);
});
test('session refresh dropping old membership removes only its cached drafts',async()=>{
 const h=harness();const s=h.load('services/session');s.applySpace(space('old'));s.spaceCache.old={drafts:{d:'private'}};s.spaceCache.new={drafts:{d:'new'}};
 await s.refreshSession();assert.equal(s.spaceCache.old,undefined);assert.equal(s.spaceCache.new.drafts.d,'new');
});
test('session request started before a context switch cannot restore the old space',async()=>{
 const h=harness();const s=h.load('services/session');s.applySpace(space('old'));const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:space('old')},requestId:o.data.requestId}}));
 const pending=s.refreshSession();await new Promise(r=>setImmediate(r));s.applySpace(space('new'));d.resolve();await pending;assert.equal(s.getSession().currentSpace.id,'new');
});
test('create retry uses identical payload and requestId, then successful submit applies only current epoch',async()=>{
 const h=harness();const p=h.page('onboarding');p.data.name='原名';const calls=[];let failed=true;
 h.wx.cloud.callFunction=async o=>{calls.push(o.data);if(failed)throw Error();return {result:{ok:true,data:{space:space('created')},requestId:o.data.requestId}};};
 await p.onCreate();failed=false;await p.onCreate();assert.equal(calls.length,2);assert.equal(calls[0].requestId,calls[1].requestId);assert.equal(JSON.stringify(calls[0].payload),JSON.stringify(calls[1].payload));assert.equal(p.data.joined,true);
});
test('late accept cannot overwrite a newer current space',async()=>{
 const h=harness();const p=h.page('invite');p.onLoad({token:'token'});const s=h.load('services/session');const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{space:space('old')},requestId:o.data.requestId}}));
 await p.onAccept();const pending=h.modals[0].success({confirm:true});await new Promise(r=>setImmediate(r));s.applySpace(space('new'));d.resolve();await pending;assert.equal(s.getSession().currentSpace.id,'new');assert.equal(p.data.joined,false);
});
test('late leave page response does not erase a newly rendered space or draft',async()=>{
 const h=harness();const p=h.page('space-settings');const s=h.load('services/session');s.applySpace(space('old'));p.setData({space:space('old'),valid:true});const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{left:true},requestId:o.data.requestId}}));
 const pending=p.leaveConfirmed('old');await new Promise(r=>setImmediate(r));s.applySpace(space('new'));p.setData({space:space('new'),name:'新空间草稿',dirty:true,valid:true});d.resolve();await pending;
 assert.equal(p.data.space.id,'new');assert.equal(p.data.name,'新空间草稿');assert.equal(p.data.valid,true);
});
test('unknown mutations in an old space neither block nor clear retries in the new space',async()=>{
 const h=harness();const api=h.load('services/api');
 for(const action of ['space.leave','space.update','space.invite']) {
   const old=await api.mutationId(action,{spaceId:'old'});
   const current=await api.mutationId(action,{spaceId:'new'});
   assert.notEqual(old,current);
   api.completeMutation(action,old);
   assert.equal(await api.mutationId(action,{spaceId:'new'}),current);
 }
});
test('unloaded onboarding result may update session but cannot redirect or mutate page',async()=>{
 const h=harness();const p=h.page('onboarding');const d=deferred();let redirects=0;h.wx.redirectTo=()=>redirects++;p.data.name='new';h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{space:space('created')},requestId:o.data.requestId}}));
 const pending=p.onCreate();await new Promise(r=>setImmediate(r));if(p.onHide)p.onHide();if(p.onUnload)p.onUnload();const snapshot=JSON.stringify(p.data);d.resolve();await pending;
 assert.equal(redirects,0);assert.equal(JSON.stringify(p.data),snapshot);assert.equal(h.load('services/session').getSession().currentSpace.id,'created');
});
test('invite confirmation callback after unload cannot submit or mutate page',async()=>{
 const h=harness();const p=h.page('invite');p.onLoad({token:'token'});let accepts=0;h.wx.cloud.callFunction=async()=>{accepts++;throw Error();};await p.onAccept();if(p.onUnload)p.onUnload();const snapshot=JSON.stringify(p.data);await h.modals[0].success({confirm:true});
 assert.equal(accepts,0);assert.equal(JSON.stringify(p.data),snapshot);
});
test('uncertain update retries frozen expectedVersion after fresh session version changes',async()=>{
 const h=harness();const p=h.page('space-settings');const s=h.load('services/session');s.applySpace(space('a'));p.setData({space:space('a'),valid:true,name:'changed',dirty:true});const updates=[];
 h.wx.cloud.callFunction=async o=>{if(o.data.action==='space.update'){updates.push(o.data);if(updates.length===1)throw Error('lost response');return {result:{ok:true,data:{space:{...space('a'),version:2,name:'changed'}},requestId:o.data.requestId}};}return {result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:{...space('a'),version:2,name:'changed'}},requestId:o.data.requestId}};};
 await p.onSave();await p.onShow();await p.onSave();assert.equal(updates.length,2);assert.equal(updates[1].payload.expectedVersion,1);assert.equal(updates[0].requestId,updates[1].requestId);assert.equal(p.data.dirty,false);
});
test('hidden settings update response does not mutate or navigate the hidden page',async()=>{
 const h=harness();const p=h.page('space-settings');h.load('services/session').applySpace(space('a'));p.setData({space:space('a'),valid:true,name:'changed',dirty:true});const d=deferred();h.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{space:{...space('a'),name:'changed',version:2}},requestId:o.data.requestId}}));
 const pending=p.onSave();await new Promise(r=>setImmediate(r));p.onHide();const snapshot=JSON.stringify(p.data);d.resolve();await pending;assert.equal(JSON.stringify(p.data),snapshot);
});
test('INTERNAL and unknown server errors retain uncertain create/update/invite request keys',async()=>{
 for(const code of ['INTERNAL','NEW_INFRA_ERROR']) for(const kind of ['create','update','invite']) {
   const h=harness();const p=h.page(kind==='create'?'onboarding':'space-settings');p.data.name='intent';if(kind!=='create'){h.load('services/session').applySpace(space('a'));p.setData({space:space('a'),valid:true});}
   const calls=[];h.wx.cloud.callFunction=async o=>{calls.push(o.data);return {result:{ok:false,error:{code,message:'raw secret'},requestId:o.data.requestId}};};
   const submit=()=>kind==='create'?p.onCreate():kind==='update'?p.onSave():p.onInvite();await submit();await submit();
   assert.equal(calls.length,2);assert.equal(calls[0].requestId,calls[1].requestId);assert.equal(p.data.error.includes('raw secret'),false);
 }
});
test('settings invitation and leave callbacks are inert after unload and hide/show generation changes',async()=>{
 const h=harness();const p=h.page('space-settings');const s=h.load('services/session');s.applySpace(space('a'));p.setData({space:space('a'),valid:true});p.onLeave();p.onUnload();const snapshot=JSON.stringify(p.data);await h.modals[0].success({confirm:true});assert.equal(h.calls.length,0);assert.equal(JSON.stringify(p.data),snapshot);
 const h2=harness();const p2=h2.page('space-settings');h2.load('services/session').applySpace(space('a'));p2.setData({space:space('a'),valid:true});const d=deferred();h2.wx.cloud.callFunction=o=>d.promise.then(()=>({result:{ok:true,data:{token:'token',expiresAt:Date.now()+1000},requestId:o.data.requestId}}));const pending=p2.onInvite();await new Promise(r=>setImmediate(r));p2.onHide();const hidden=JSON.stringify(p2.data);d.resolve();await pending;assert.equal(JSON.stringify(p2.data),hidden);
});
test('newer authoritative same-space snapshot cannot be regressed by late mutation or refresh',async()=>{
 const h=harness();const s=h.load('services/session');s.applySpace(space('a'));const epoch=s.contextEpoch();
 h.wx.cloud.callFunction=async o=>({result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:{...space('a'),version:3,name:'newest',canInvite:false}},requestId:o.data.requestId}});
 await s.refreshSession();assert.equal(s.applySpace({...space('a'),version:2,name:'stale'},epoch),false);assert.equal(s.getSession().currentSpace.version,3);assert.equal(s.getSession().currentSpace.canInvite,false);
 h.wx.cloud.callFunction=async o=>({result:{ok:true,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:{...space('a'),version:2}},requestId:o.data.requestId}});await s.refreshSession();assert.equal(s.getSession().currentSpace.version,3);
});

test('single invite action prepares on entry and reuses invitation after cancelled share and reopening',async()=>{
 const h=harness(); const p=h.page('space-settings'); let invites=0;
 h.wx.cloud.callFunction=async o=>({result:{ok:true,requestId:o.data.requestId,data:o.data.action==='session.get'?{user:{id:'u',displayName:'成员',avatarKey:'cat'},currentSpace:space('a')}:{token:'invite-'+(++invites),expiresAt:Date.now()+86400000}}});
 await p.onShow(); const first=p.onShareAppMessage(); assert.equal(first.path,'/pages/invite/index?token=invite-1');
 await p.onInvite(); assert.equal(p.onShareAppMessage().path,first.path); assert.equal(invites,1);
 p.onHide(); await p.onShow(); assert.equal(p.onShareAppMessage().path,first.path);assert.equal(invites,1);
 const reopened=h.page('space-settings'); await reopened.onShow();assert.equal(reopened.onShareAppMessage().path,first.path);assert.equal(invites,1);
 h.load('services/session').clearSpace('a');assert.equal(p.onShareAppMessage(),undefined);
});
test('expired invitation is renewed and failed preparation cannot share an invitation',async()=>{
 const h=harness();const p=h.page('space-settings');let invites=0;let fail=false;
 h.wx.cloud.callFunction=async o=>{if(o.data.action==='session.get')return {result:{ok:true,requestId:o.data.requestId,data:{user:{id:'u',displayName:'',avatarKey:'cat'},currentSpace:space('a')}}};invites++;if(fail)throw Error('offline');return {result:{ok:true,requestId:o.data.requestId,data:{token:'invite-'+invites,expiresAt:Date.now()+86400000}}};};
 await p.onShow();p.data.expiresAt=0;h.load('services/session').spaceCache.a.invitation.expiresAt=0;
 await p.onInvite();assert.equal(p.onShareAppMessage().path,'/pages/invite/index?token=invite-2');
 p.data.expiresAt=0;h.load('services/session').spaceCache.a.invitation.expiresAt=0;fail=true;
 await p.onInvite();assert.equal(p.data.token,'');assert.equal((await p.onShareAppMessage().promise).path,'/pages/invite/index');assert.ok(p.data.error);
});

test('share renews an expired invitation and falls back to a tokenless entry on preparation failure',async()=>{
 const h=harness();const p=h.page('space-settings');h.load('services/session').applySpace(space('a'));p.setData({space:space('a'),valid:true,token:'expired',expiresAt:0});
 h.wx.cloud.callFunction=async o=>({result:{ok:true,requestId:o.data.requestId,data:{token:'renewed',expiresAt:Date.now()+86400000}}});
 const share=p.onShareAppMessage();assert.equal(share.path,'/pages/invite/index');assert.equal((await share.promise).path,'/pages/invite/index?token=renewed');
 p.setData({token:'expired',expiresAt:0});h.load('services/session').spaceCache.a.invitation.expiresAt=0;
 h.wx.cloud.callFunction=async()=>{throw Error('offline');};
 const failed=p.onShareAppMessage();assert.equal((await failed.promise).path,'/pages/invite/index');assert.ok(p.data.error);
});

 test('first invite share prepares a missing token within the same native share action',async()=>{
 const h=harness();const p=h.page('space-settings');h.load('services/session').applySpace(space('a'));p.setData({space:space('a'),valid:true});
 h.wx.cloud.callFunction=async o=>({result:{ok:true,requestId:o.data.requestId,data:{token:'prepared',expiresAt:Date.now()+86400000}}});
 const card=p.onShareAppMessage();assert.ok(card);assert.equal(card.path,'/pages/invite/index');assert.equal((await card.promise).path,'/pages/invite/index?token=prepared');
 });
