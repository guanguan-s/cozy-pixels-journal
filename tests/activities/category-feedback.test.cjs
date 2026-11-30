const test=require('node:test'),assert=require('node:assert/strict');
const {harness,space,deferred}=require('../anniversary/harness.cjs');
const old={id:'food',spaceId:'s',name:'美食',count:1,order:0,version:1};
const card={id:'card',spaceId:'s',version:1,title:'小店',note:'',categoryId:'food',cover:'food',addressText:'',referenceUrl:''};
const added={...old,id:'movie',name:'电影',count:0,order:1};
const tick=()=>new Promise(r=>setImmediate(r));
function setup(reply=()=>undefined){
 const h=harness(),toasts=[];h.wx.showToast=o=>toasts.push(o);h.wx.stopPullDownRefresh=()=>{};
 h.wx.cloud.callFunction=async o=>{h.calls.push(o);let data=await reply(o.data);if(data===undefined)data=o.data.action==='session.get'?{user:space('s').members[0],currentSpace:space('s')}:o.data.action==='category.list'?{items:[old],nextCursor:null}:o.data.action==='collection.list'?{items:[card],nextCursor:null}:{item:added};return {result:{ok:true,data,requestId:o.data.requestId}}};
 return {...h,toasts};
}
test('category creation exposes its own progress while preserving the loaded page and blocks duplicate writes',async()=>{
 const gate=deferred(),h=setup(d=>d.action==='category.save'?gate.promise:undefined),p=h.page('activities');await p.onShow();
 const saving=p.mutateCategory('category.save',{name:'电影'},p.data.viewEpoch);await tick();
 assert.equal(p.data.busy,true);assert.equal(p.data.loading,false);assert.equal(p.data.categoryBusyLabel,'正在添加分类');assert.equal(p.data.cards[0].id,'card');assert.equal(h.toasts.length,0);
 await p.mutateCategory('category.save',{name:'电影'},p.data.viewEpoch);assert.equal(h.calls.filter(c=>c.data.action==='category.save').length,1);
 gate.resolve({item:added});await saving;assert.equal(p.data.busy,false);
});
test('confirmed category creation selects the new category and explicitly reports success without reloading',async()=>{
 const h=setup(),p=h.page('activities');await p.onShow();const before=h.calls.length;
 await p.mutateCategory('category.save',{name:'电影'},p.data.viewEpoch);
 assert.equal(p.data.selected,'movie');assert.equal(p.data.categoryName,'电影');assert.equal(p.data.categories.length,2);assert.equal(p.data.categoryRetry,'');
 assert.equal(h.toasts.at(-1).title,'分类已添加');assert.equal(h.toasts.at(-1).icon,'success');assert.equal(h.calls.length,before+1);
});
test('category rename and delete report their own results without selecting a different category',async()=>{
 const h=setup(d=>d.action==='category.list'?{items:[{...old,count:0}],nextCursor:null}:d.action==='collection.list'?{items:[],nextCursor:null}:d.action==='category.save'?{item:{...old,count:0,name:'吃喝',version:2}}:d.action==='category.delete'?{deleted:true}:undefined),p=h.page('activities');await p.onShow();p.setData({selected:'food'});
 await p.mutateCategory('category.save',{id:'food',expectedVersion:1,name:'吃喝'},p.data.viewEpoch);assert.equal(p.data.categoryBusyLabel,'正在保存分类');assert.equal(p.data.selected,'food');assert.equal(p.data.categoryName,'吃喝');assert.equal(h.toasts.at(-1).title,'分类已改名');
 await p.mutateCategory('category.delete',{id:'food',expectedVersion:2},p.data.viewEpoch);assert.equal(p.data.categoryBusyLabel,'正在删除分类');assert.equal(h.toasts.at(-1).title,'分类已删除');assert.equal(p.data.selected,'');
});
test('failed category creation never claims success and an exact retry confirms one new category',async()=>{
 let fail=true;const h=setup(d=>{if(d.action==='category.save'){if(fail)throw Error('offline');return {item:added}}}),p=h.page('activities');await p.onShow();
 await p.mutateCategory('category.save',{name:'电影'},p.data.viewEpoch);assert.equal(h.toasts.length,0);assert.equal(p.data.selected,'');assert.ok(p.data.error);assert.ok(p.data.categoryRetry);assert.equal(p.data.busy,false);
 fail=false;await p.onRetryCategory();const calls=h.calls.filter(c=>c.data.action==='category.save');assert.equal(calls[0].data.requestId,calls[1].data.requestId);assert.equal(p.data.categories.filter(c=>c.id==='movie').length,1);assert.equal(p.data.selected,'movie');assert.equal(h.toasts.length,1);
});
test('late category success cannot toast or change the selection after the page is hidden',async()=>{
 const gate=deferred(),h=setup(d=>d.action==='category.save'?gate.promise:undefined),p=h.page('activities');await p.onShow();const saving=p.mutateCategory('category.save',{name:'电影'},p.data.viewEpoch);await tick();p.onHide();gate.resolve({item:added});await saving;assert.equal(h.toasts.length,0);assert.equal(p.data.selected,'');assert.ok(p.data.categoryRetry);
});
test('preview category creation also selects the new category and reports a successful result',()=>{
 const h=harness('preview'),toasts=[];h.wx.showToast=o=>toasts.push(o);h.app.globalData.previewStore=require('../../miniprogram/preview/store').createPreviewStore('2026-11-24','preview');const p=h.page('activities');p.onShow();p.onCategorySave();h.modals[0].success({confirm:true,content:'电影'});
 assert.equal(p.data.categoryName,'电影');assert.equal(toasts.at(-1).title,'分类已添加');
});
