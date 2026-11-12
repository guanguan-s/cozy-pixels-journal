const test=require('node:test');
const assert=require('node:assert/strict');
const {createFakeRepository}=require('../helpers/fake-repository.cjs');
const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
const {createActivityService}=require('../../cloudfunctions/api/modules/activities');
const {createHandler}=require('../../cloudfunctions/api/handler');
const fails=(promise,code)=>assert.rejects(promise,e=>e.code===code);
async function setup(moderateText=async()=>true) {
  const repo=createFakeRepository(),ctx={userId:'a'};
  const space=createSpaceService({repo,tokenKey:'x'.repeat(32),moderateText:async()=>true});
  const id=(await space.create(ctx,{name:'家',coverKey:'cat'},'create')).space.id;
  const api=createActivityService({repo,moderateText});
  const input={spaceId:id,title:'看展',note:'一起',addressText:'展馆',referenceUrl:'https://example.com',cover:'cat',categoryId:`${id}_0`};
  return {repo,ctx,space,id,api,input};
}
test('collection CRUD keeps category counts, versions and authorization',async()=>{
  const h=await setup();let item=(await h.api.execute('collection.save',h.ctx,h.input,'save')).item;
  assert.equal(item.version,1);assert.equal((await h.api.execute('category.list',h.ctx,{spaceId:h.id})).items[0].count,1);
  await fails(h.api.execute('collection.save',h.ctx,{...h.input,id:item.id,expectedVersion:2},'bad'),'CONFLICT');
  item=(await h.api.execute('collection.save',h.ctx,{...h.input,id:item.id,expectedVersion:1,categoryId:`${h.id}_1`},'move')).item;
  const cats=(await h.api.execute('category.list',h.ctx,{spaceId:h.id})).items;assert.equal(cats[0].count,0);assert.equal(cats[1].count,1);
  await fails(h.api.execute('category.delete',h.ctx,{spaceId:h.id,id:cats[1].id,expectedVersion:cats[1].version},'deleteCat'),'CATEGORY_NOT_EMPTY');
  await h.api.execute('collection.delete',h.ctx,{spaceId:h.id,id:item.id,expectedVersion:2},'delete');
  assert.equal((await h.api.execute('category.list',h.ctx,{spaceId:h.id})).items[1].count,0);
  await fails(h.api.execute('collection.get',{userId:'outsider'},{spaceId:h.id,id:item.id}),'FORBIDDEN');
});
test('categories support rename, duplicate protection and concurrent empty delete versus create',async()=>{
  const h=await setup(),cat=(await h.api.execute('category.save',h.ctx,{spaceId:h.id,name:'电影'},'new')).item;
  await fails(h.api.execute('category.save',h.ctx,{spaceId:h.id,name:'美食'},'dup'),'DUPLICATE_CATEGORY');
  await h.api.execute('category.save',h.ctx,{spaceId:h.id,id:cat.id,expectedVersion:1,name:'运动'},'rename');
  const results=await Promise.allSettled([
    h.api.execute('category.delete',h.ctx,{spaceId:h.id,id:cat.id,expectedVersion:2},'delete'),
    h.api.execute('collection.save',h.ctx,{...h.input,categoryId:cat.id},'add')
  ]);
  assert.ok(results.some(r=>r.status==='rejected'));
  const row=h.repo.rows.get(`categories/${cat.id}`),cards=[...h.repo.rows.values()].filter(r=>r.categoryId===cat.id);
  assert.ok(row || cards.length===0);if(row)assert.equal(row.count,cards.length);
});
test('scheduled snapshots survive source deletion and support independent cross-month edits',async()=>{
  const h=await setup(),card=(await h.api.execute('collection.save',h.ctx,h.input,'card')).item;
  const input={spaceId:h.id,id:card.id,expectedVersion:1,date:'2026-12-31'};
  const first=(await h.api.execute('collection.schedule',h.ctx,input,'first')).item;
  const second=(await h.api.execute('collection.schedule',h.ctx,{...input,date:'2027-01-02'},'second')).item;
  await h.api.execute('collection.delete',h.ctx,{spaceId:h.id,id:card.id,expectedVersion:1},'delete');
  const changed=(await h.api.execute('event.save',h.ctx,{spaceId:h.id,id:first.id,expectedVersion:1,date:'2027-01-01',title:'日出',note:''},'move')).item;
  assert.equal(changed.collectionId,card.id);assert.equal(changed.category,'美食');assert.equal(changed.icon,'cat');
  assert.equal((await h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-12'})).items.length,0);
  const jan=(await h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2027-01'})).items;assert.equal(jan.length,2);assert.ok(jan.some(x=>x.id===second.id));
  await h.api.execute('event.delete',h.ctx,{spaceId:h.id,id:first.id,expectedVersion:2},'del');
  assert.equal((await h.api.execute('event.get',h.ctx,{spaceId:h.id,id:first.id})).item,null);
  await fails(h.api.execute('event.save',h.ctx,{spaceId:h.id,id:first.id,expectedVersion:2,date:'2027-01-01',title:'复活',note:''},'resurrect'),'FORBIDDEN');
});
test('lost response retries resolve current record before later moderation failures, never duplicate',async()=>{
  let unavailable=false,calls=0;const h=await setup(async()=>{calls++;if(unavailable)throw Error('offline');return true;});
  const original=(await h.api.execute('collection.save',h.ctx,h.input,'lost')).item;
  const changed=(await h.api.execute('collection.save',h.ctx,{...h.input,id:original.id,expectedVersion:1,title:'后来修改'},'edit')).item;
  unavailable=true;const before=calls;
  assert.deepEqual(await h.api.execute('collection.save',h.ctx,h.input,'lost'),{item:changed});assert.equal(calls,before);
  await fails(h.api.execute('collection.save',h.ctx,{...h.input,title:'不同'},'lost'),'CONFLICT');
  const schedule={spaceId:h.id,id:original.id,expectedVersion:2,date:'2026-11-05'};
  const [a,b]=await Promise.all([h.api.execute('collection.schedule',h.ctx,schedule,'schedule'),h.api.execute('collection.schedule',h.ctx,schedule,'schedule')]);assert.equal(a.item.id,b.item.id);
  await h.space.leave(h.ctx,{spaceId:h.id},'leave');await fails(h.api.execute('collection.schedule',h.ctx,schedule,'schedule'),'FORBIDDEN');
});
test('text rejection, malformed inputs and foreign IDs cannot cause partial writes',async()=>{
  const h=await setup(async()=>false);
  await fails(h.api.execute('collection.save',h.ctx,h.input,'reject'),'CONTENT_REJECTED');
  const good=createActivityService({repo:h.repo,moderateText:async()=>true});
  for(const patch of [{title:'💛'.repeat(41)},{note:'字'.repeat(501)},{cover:'evil'},{referenceUrl:'javascript:alert(1)'},{categoryId:'missing'},{owner:'forged'}]) await assert.rejects(good.execute('collection.save',h.ctx,{...h.input,...patch},'bad'));
  for(const date of ['2026-02-30','0000-01-01','2026-1-01']) await fails(good.execute('event.save',h.ctx,{spaceId:h.id,title:'日常',note:'',date},'badDate'),'INVALID_INPUT');
  assert.equal([...h.repo.rows.keys()].filter(k=>k.startsWith('collections/')||k.startsWith('events/')).length,0);
  const card=(await good.execute('collection.save',h.ctx,h.input,'ok')).item;
  const other=(await h.space.create({userId:'b'},{name:'另一个',coverKey:'cat'},'other')).space.id;
  await fails(good.execute('collection.delete',{userId:'b'},{spaceId:other,id:card.id,expectedVersion:1},'foreign'),'FORBIDDEN');
});
test('21/41 items page completely with strict revision and month-bound cursors',async()=>{
  const h=await setup();for(let i=0;i<41;i++)await h.api.execute('event.save',h.ctx,{spaceId:h.id,date:'2026-11-05',title:`活动${i}`,note:''},`e${i}`);
  const all=[];let cursor;do{const page=await h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-11',...(cursor?{cursor}:{})});assert.ok(page.items.length<=20);all.push(...page.items);cursor=page.nextCursor;}while(cursor);
  assert.equal(all.length,41);assert.equal(new Set(all.map(x=>x.id)).size,41);
  const first=await h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-11'});
  await fails(h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-12',cursor:first.nextCursor}),'INVALID_INPUT');
  await h.api.execute('category.save',h.ctx,{spaceId:h.id,name:'新'},'change');
  await fails(h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-11',cursor:first.nextCursor}),'CONFLICT');
});
test('entry dispatch uses trusted identity and validates activities envelopes',async()=>{
  const h=await setup(),main=createHandler({cloud:{getWXContext:()=>({OPENID:'a',APPID:'app'})},service:h.space,activityService:h.api,env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'}});
  assert.equal((await main({action:'collection.save',payload:h.input,requestId:'save',tcbContext:{OPENID:'evil'}})).ok,true);
  assert.equal((await main({action:'event.list',payload:{spaceId:h.id,month:'2026-11',collection:'users'},requestId:'bad'})).error.code,'INVALID_INPUT');
});
test('category names remain unique for prototype and database field punctuation',async()=>{const h=await setup();for(const name of ['__proto__','a.b','$money']){const item=(await h.api.execute('category.save',h.ctx,{spaceId:h.id,name},`first${name.length}`)).item;assert.equal(item.name,name);await fails(h.api.execute('category.save',h.ctx,{spaceId:h.id,name},`second${name.length}`),'DUPLICATE_CATEGORY');}});
test('event pages use date then id seek order rather than random id order',async()=>{const h=await setup();for(let i=0;i<41;i++)await h.repo.runTransaction(tx=>tx.set('events',`id${String(99-i).padStart(2,'0')}`,{id:`id${String(99-i).padStart(2,'0')}`,spaceId:h.id,version:1,title:'安排',note:'',collectionId:'',category:'日常',icon:'cat',date:i<21?'2026-11-01':'2026-11-30'}));let cursor;const all=[];do{const page=await h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-11',...(cursor?{cursor}:{})});all.push(...page.items);cursor=page.nextCursor;}while(cursor);assert.equal(all.length,41);assert.equal(all[0].date,'2026-11-01');assert.equal(all[20].date,'2026-11-01');assert.equal(all[21].date,'2026-11-30');for(let i=1;i<all.length;i++)assert.ok(all[i-1].date<all[i].date||(all[i-1].date===all[i].date&&all[i-1].id<all[i].id));});
test('a definitive moderation failure fences a still-running retry of the same request',async()=>{for(const mode of ['unavailable','reject']){let release,started,call=0;const waiting=new Promise(r=>release=r),entered=new Promise(r=>started=r);const h=await setup(async()=>{if(++call===1){started();await waiting;return true;}if(mode==='unavailable')throw Error('offline');return false;});const first=h.api.execute('collection.save',h.ctx,h.input,'same');await entered;const code=mode==='unavailable'?'MODERATION_UNAVAILABLE':'CONTENT_REJECTED';await fails(h.api.execute('collection.save',h.ctx,h.input,'same'),code);release();await fails(first,code);assert.equal([...h.repo.rows.keys()].filter(k=>k.startsWith('collections/')).length,0);await fails(h.api.execute('collection.save',h.ctx,h.input,'same'),code);const good=createActivityService({repo:h.repo,moderateText:async()=>true});await good.execute('collection.save',h.ctx,h.input,'new');assert.equal([...h.repo.rows.keys()].filter(k=>k.startsWith('collections/')).length,1);}});
test('writes reauthorize after moderation and conflict with a committed leave',async()=>{let release,entered;const paused=new Promise(r=>entered=r),wait=new Promise(r=>release=r);const h=await setup(async()=>{entered();await wait;return true;});const saving=h.api.execute('collection.save',h.ctx,h.input,'late');await paused;await h.space.leave(h.ctx,{spaceId:h.id},'leave');release();await fails(saving,'FORBIDDEN');assert.equal([...h.repo.rows.keys()].some(k=>k.startsWith('collections/')),false);});
test('delete replay never re-deletes a newer item and lists reject concurrent revisions',async()=>{const h=await setup(),item=(await h.api.execute('event.save',h.ctx,{spaceId:h.id,date:'2026-11-05',title:'活动',note:''},'create')).item;const payload={spaceId:h.id,id:item.id,expectedVersion:1};await h.api.execute('event.delete',h.ctx,payload,'delete');assert.deepEqual(await h.api.execute('event.delete',h.ctx,payload,'delete'),{deleted:true});const original=h.repo.listActivity;h.repo.listActivity=async(...args)=>{const rows=await original(...args);await h.api.execute('event.save',h.ctx,{spaceId:h.id,date:'2026-11-06',title:'新',note:''},'during');return rows;};await fails(h.api.execute('event.list',h.ctx,{spaceId:h.id,month:'2026-11'}),'CONFLICT');});
test('production activity repository fixes collection, date/id seek and bounded limit',async()=>{const {createRepository}=require('../../cloudfunctions/api/lib/repository');let calls=[],broken=false;const op=(name,value)=>({[name]:value,and(other){return {and:[{[name]:value},other]};}});const command={gt:value=>op('gt',value),gte:value=>op('gte',value),lte:value=>op('lte',value),and:values=>({and:values}),or:values=>({or:values})};const query={where(value){calls.push(['where',value]);return this;},orderBy(...value){calls.push(['orderBy',...value]);return this;},limit(value){calls.push(['limit',value]);return this;},async get(){if(broken)throw Error('offline');return {data:[{_id:'id',spaceId:'s',date:'2026-11-05'}]};}};const repo=createRepository({command,collection(name){calls.push(['collection',name]);return query;}});assert.equal((await repo.listActivity('event','s',{date:'2026-11-05',id:'before'},21,'2026-11'))[0].id,'id');assert.equal(calls[0][1],'events');assert.deepEqual(calls.filter(x=>x[0]==='orderBy'),[['orderBy','date','asc'],['orderBy','_id','asc']]);assert.equal(calls.at(-1)[1],21);assert.equal(calls[1][1].and[2].or[1]._id.gt,'before');await assert.rejects(repo.listActivity('users','s',null,21));await assert.rejects(repo.listActivity('event','s',null,22,'2026-11'));broken=true;await assert.rejects(repo.listActivity('collection','s',null,21),/offline/);});
