const test=require('node:test'),assert=require('node:assert/strict');
const {createFakeRepository}=require('../helpers/fake-repository.cjs');
const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
const {createActivityService}=require('../../cloudfunctions/api/modules/activities');
const {createAnniversaryService}=require('../../cloudfunctions/api/modules/anniversary');
const {createDiaryService}=require('../../cloudfunctions/api/modules/diary');
const {createShareService}=require('../../cloudfunctions/api/modules/share');
const {harness}=require('../anniversary/harness.cjs');
const {createPreviewStore}=require('../../miniprogram/preview/store');
const date='2026-11-24';
async function setup(){
 const repo=createFakeRepository(),ctx={userId:'a'},space=createSpaceService({repo,tokenKey:'x'.repeat(32),moderateText:async()=>true});
 const id=(await space.create(ctx,{name:'小窝',coverKey:'house'},'create')).space.id;
 const activity=createActivityService({repo,moderateText:async()=>true}),diary=createDiaryService({repo,moderateText:async()=>true}),anniversary=createAnniversaryService({repo,moderateText:async()=>true}),share=createShareService({repo});
 const h=harness();let sequence=0;
 h.wx.cloud.callFunction=async o=>{const {action,payload,requestId}=o.data;try{
  let data;if(action==='session.get')data=await space.getSession(ctx);
  else if(action.startsWith('space.'))data=await space[action.split('.')[1]](ctx,payload,requestId);
  else if(action.startsWith('anniversary.'))data=await anniversary[action.split('.')[1]](ctx,payload,requestId);
  else data=await (action.startsWith('diary.')?diary:action.startsWith('share.')?share:activity).execute(action,ctx,payload,requestId);
  return {result:{ok:true,data,requestId}};
 }catch(e){return {result:{ok:false,error:{code:e.code||'INTERNAL'},requestId}}}};
 const call=(action,payload)=>h.load('services/api').callApi(action,payload,`catalog-${++sequence}`);
 return {repo,ctx,space,id,activity,diary,h,call};
}
test('new collection covers survive API readback and scheduling as independent event snapshots',async()=>{
 const h=await setup();for(const cover of ['coffee','ticket','camera','suitcase']){
  const {item}=await h.call('collection.save',{spaceId:h.id,title:'下次约会',note:'',addressText:'',referenceUrl:'',categoryId:`${h.id}_0`,cover});
  assert.equal((await h.call('collection.get',{spaceId:h.id,id:item.id})).item.cover,cover);
  const event=(await h.call('collection.schedule',{spaceId:h.id,id:item.id,expectedVersion:1,date})).item;
  await h.call('collection.delete',{spaceId:h.id,id:item.id,expectedVersion:1});
  assert.equal((await h.call('event.get',{spaceId:h.id,id:event.id})).item.icon,cover);
 }
});
test('new anniversary illustrations persist through create, update, list and client validation',async()=>{
 const h=await setup();let item;for(const cover of ['cake','gift','balloon','bouquet']){
  ({item}=await h.call('anniversary.save',{spaceId:h.id,name:'特别的日子',date,note:'',tone:'pink',order:0,cover,...(item?{id:item.id,expectedVersion:item.version}:{})}));
  assert.equal((await h.call('anniversary.list',{spaceId:h.id})).items[0].cover,cover);
 }
});
test('new diary moods save and read across members with the original author permissions',async()=>{
 const h=await setup(),token=(await h.space.invite(h.ctx,{spaceId:h.id},'invite')).token;await h.space.accept({userId:'b'},{token},'join');
 for(const stickerKey of ['hug','shy','sleepy','teary']){
  const {item}=await h.call('diary.add',{spaceId:h.id,date,kind:'sticker',stickerKey});
  const rows=(await h.diary.execute('diary.list',{userId:'b'},{spaceId:h.id,date})).items;
  const received=rows.find(row=>row.id===item.id);assert.equal(received.stickerKey,stickerKey);assert.equal(received.canEdit,false);
 }
 assert.equal((await h.call('diary.list',{spaceId:h.id,date})).items.length,4);
});
test('new space decorations remain selected in sessions and content share cards',async()=>{
 const h=await setup();await h.h.load('services/session').refreshSession();const event=(await h.call('event.save',{spaceId:h.id,date,title:'约会',note:''})).item;
 for(const coverKey of ['plant','clover','envelope']){
  const current=await h.call('session.get',{});await h.call('space.update',{spaceId:h.id,name:'小窝',coverKey,expectedVersion:current.currentSpace.version});
  await h.h.load('services/session').refreshSession();assert.equal(h.h.load('services/session').getSession().currentSpace.coverKey,coverKey);
  const meta=await h.call('share.prepare',{spaceId:h.id,kind:'event',id:event.id});
  assert.equal(meta.coverKey,coverKey);assert.equal(h.h.load('services/content-share').contentShareCard(meta).imageUrl,`/assets/pixel/${coverKey}.png`);
 }
});
test('preview saves preserve new choices rather than silently replacing them',()=>{
 const store=createPreviewStore(date,'preview');
 for(const cover of ['coffee','ticket','camera','suitcase']){const item=store.activities.saveCollection({title:'约会',note:'',addressText:'',referenceUrl:'',categoryId:'food',cover});assert.equal(store.activities.getCollection(item.id).cover,cover);assert.equal(store.activities.scheduleCollection(item.id,date).icon,cover);}
 for(const cover of ['cake','gift','balloon','bouquet'])assert.equal(store.saveAnniversary({name:'庆祝',date,note:'',cover,tone:'pink'}).cover,cover);
 for(const cover of ['plant','clover','envelope'])assert.equal(store.saveSpace({name:'小窝',cover}).cover,cover);
 for(const stickerKey of ['hug','shy','sleepy','teary'])assert.equal(store.diary.add({date,kind:'sticker',stickerKey}).stickerKey,stickerKey);
});
test('a diary mood selected in the preview editor is saved and displayed with its own artwork',()=>{
 const h=harness('preview');h.app.globalData.previewStore=createPreviewStore(date,'preview');const p=h.page('diary');p.onLoad({date});p.onOpenStickers({currentTarget:{dataset:{}}});p.onChooseSticker({currentTarget:{dataset:{key:'hug'}}});p.onSaveSticker();
 const entry=p.data.entries.find(row=>row.stickerKey==='hug');assert.ok(entry);assert.equal(entry.stickerAsset,'hug');assert.ok(entry.stickerName);
});
test('new asset enums stay confined to their own modules and remote paths are rejected',async()=>{
 const h=await setup();for(const cover of ['hug','plant','https://example.com/sticker.png'])await assert.rejects(h.call('collection.save',{spaceId:h.id,title:'约会',note:'',addressText:'',referenceUrl:'',categoryId:`${h.id}_0`,cover}),e=>e.code==='INVALID_INPUT');
 for(const stickerKey of ['coffee','envelope','https://example.com/sticker.png'])await assert.rejects(h.call('diary.add',{spaceId:h.id,date,kind:'sticker',stickerKey}),e=>e.code==='INVALID_INPUT');
});
