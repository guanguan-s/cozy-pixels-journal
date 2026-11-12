const test=require('node:test'),assert=require('node:assert/strict');
const {createCleanupService}=require('../../cloudfunctions/api/maintenance/cleanup');
const {createCleanupFakeRepository}=require('../helpers/cleanup-repository.cjs');
const day=86400000,closedAt=1000,due=2592001000;
function harness() {
  const repo=createCleanupFakeRepository();let time=due;
  return {repo,service:createCleanupService({repo,now:()=>time}),time:t=>{time=t;},space:(id,patch={})=>repo.seed('spaces',id,{id,state:'closed',members:[],closedAt,purgeAfter:due,revision:2,version:1,...patch})};
}
test('cleanup waits thirty full days, then removes only the eligible empty space',async()=>{
  const h=harness();await h.space('old');h.time(due-1);
  assert.deepEqual(await h.service.runBatch(),{scanned:0,removed:0,purged:0,skipped:0,failed:0,nextCursor:null});
  assert.ok(h.repo.rows.has('spaces/old'));h.time(due);
  assert.equal((await h.service.runBatch()).purged,1);assert.equal(h.repo.rows.has('spaces/old'),false);
});
test('invalid retention, timestamps and surviving members never authorize deletion',async()=>{
  const cases=[{purgeAfter:due-1},{closedAt:null},{closedAt:-1},{closedAt:1000.5},{closedAt:2000},{members:['remaining']},{members:null},{revision:NaN}];
  for(const patch of cases){const h=harness();await h.space('bad',patch);const before=JSON.stringify([...h.repo.rows]);const r=await h.service.runBatch();assert.equal(r.purged,0);assert.equal(r.removed,0);assert.equal(JSON.stringify([...h.repo.rows]),before);}
  const h=harness();await h.space('open',{state:'open'});assert.equal((await h.service.runBatch()).scanned,0);assert.ok(h.repo.rows.has('spaces/open'));
});
test('cleanup erases all implemented space content but keeps accounts, other spaces and invite denial hashes',async()=>{
  const h=harness();await h.space('old');await h.space('new',{state:'open',members:['a']});
  await h.repo.seed('users','a',{currentSpaceId:'new',displayName:'a'});
  const fixtures={diary_entries:{kind:'text',ownerId:'a',text:'private'},diaries:{createdBy:'a'},events:{title:'private'},todos:{text:'private'},collections:{name:'private'},categories:{name:'private'},anniversaries:{name:'private'},operations:{payloadHash:'private',result:{text:'private'}},invites:{tokenHash:'invite-old',consumedBy:'a',createdAt:10}};
  for(const [table,row] of Object.entries(fixtures)){
    await h.repo.seed(table,'old-row',{spaceId:'old',...row});await h.repo.seed(table,'new-row',{spaceId:'new',...row});
  }
  const untouched=[...h.repo.rows].filter(([key,row])=>row.spaceId==='new'||key==='users/a'||key==='spaces/new');
  let removed=0,purged=0;
  for(let i=0;i<10;i++){const r=await h.service.runBatch();removed+=r.removed;purged+=r.purged;}
  assert.equal(removed,9);assert.equal(purged,1);assert.equal(h.repo.rows.has('spaces/old'),false);
  assert.deepEqual(h.repo.rows.get('invites/old-row'),{revokedAt:due,tombstone:true});
  for(const [key,row] of untouched)assert.deepEqual(h.repo.rows.get(key),row);
  assert.equal([...h.repo.rows].some(([,row])=>row.spaceId==='old'),false);
});
test('large collections progress through bounded batches and repeated runs are harmless',async()=>{
  const h=harness();await h.space('old');
  for(let i=0;i<41;i++)await h.repo.seed('events',`e${String(i).padStart(2,'0')}`,{spaceId:'old',title:'private'});
  for(const want of [20,20,1]){const r=await h.service.runBatch();assert.equal(r.removed,want);assert.equal(r.purged,0);assert.ok(h.repo.rows.has('spaces/old'));}
  assert.equal((await h.service.runBatch()).purged,1);assert.equal((await h.service.runBatch()).purged,0);
});
test('candidate cursor completes a five-space sweep without starving the sixth',async()=>{
  const h=harness();for(let i=0;i<6;i++)await h.space(`s${i}`);
  const first=await h.service.runBatch();assert.equal(first.purged,5);assert.deepEqual(first.nextCursor,{id:'s4',purgeAfter:due});
  const last=await h.service.runBatch({after:first.nextCursor});assert.equal(last.purged,1);assert.equal(last.nextCursor,null);
});
test('a failed transaction rolls back the entire batch and the next sweep retries it',async()=>{
  const h=harness();await h.space('a');await h.space('b');
  await h.repo.seed('events','one',{spaceId:'a'});await h.repo.seed('events','two',{spaceId:'a'});
  const repo={...h.repo,runTransaction:fn=>h.repo.runTransaction(tx=>fn({...tx,remove:async(c,id)=>{if(id==='two')throw Error('private error');return tx.remove(c,id);}}))};
  const r=await createCleanupService({repo,now:()=>due}).runBatch();
  assert.equal(r.failed,1);assert.equal(r.purged,1);assert.equal(JSON.stringify(r).includes('private'),false);
  assert.ok(h.repo.rows.has('events/one'));assert.ok(h.repo.rows.has('events/two'));assert.equal(h.repo.rows.get('spaces/a').revision,2);
  assert.equal((await h.service.runBatch()).removed,2);assert.equal((await h.service.runBatch()).purged,1);
});
test('interruption before commit keeps data and retry after an uncertain committed response does not repeat deletions',async()=>{
  const h=harness();await h.space('old');await h.repo.seed('todos','todo',{spaceId:'old'});
  const before={...h.repo,runTransaction:fn=>h.repo.runTransaction(async tx=>{const result=await fn(tx);throw Error('interrupted');})};
  assert.equal((await createCleanupService({repo:before,now:()=>due}).runBatch()).failed,1);assert.ok(h.repo.rows.has('todos/todo'));
  const after={...h.repo,runTransaction:async fn=>{const result=await h.repo.runTransaction(fn);if(result.removed)throw Error('response lost');return result;}};
  assert.equal((await createCleanupService({repo:after,now:()=>due}).runBatch()).failed,1);assert.equal(h.repo.rows.has('todos/todo'),false);
  assert.equal((await h.service.runBatch()).purged,1);assert.equal((await h.service.runBatch()).removed,0);
});
test('query failures preserve the space and never become an empty successful cleanup',async()=>{
  const h=harness();await h.space('old');
  const local={...h.repo,listSpaceRows:async()=>{throw Error('private sdk response');}};
  const r=await createCleanupService({repo:local,now:()=>due}).runBatch();assert.equal(r.failed,1);assert.equal(r.purged,0);assert.ok(h.repo.rows.has('spaces/old'));
  const scan={...h.repo,listClosedSpaces:async()=>{throw Error('private sdk response');}};
  await assert.rejects(createCleanupService({repo:scan,now:()=>due}).runBatch(),error=>error.message==='CLEANUP_SCAN_FAILED');
});
test('a row that no longer belongs to the target space aborts the whole batch',async()=>{
  const h=harness();await h.space('old');await h.repo.seed('events','foreign',{spaceId:'other'});
  const repo={...h.repo,listSpaceRows:async c=>c==='events'?['foreign']:[]};
  const r=await createCleanupService({repo,now:()=>due}).runBatch();assert.equal(r.failed,1);assert.ok(h.repo.rows.has('events/foreign'));assert.ok(h.repo.rows.has('spaces/old'));
});
test('unsupported photo rows retain their ownership records and prevent a batch from being partially erased',async()=>{
  const h=harness();await h.space('old');
  await h.repo.seed('diary_entries','a-text',{spaceId:'old',kind:'text',text:'private'});
  await h.repo.seed('diary_entries','b-photo',{spaceId:'old',kind:'photo',fileId:'private'});
  const r=await h.service.runBatch();assert.equal(r.failed,1);assert.equal(r.removed,0);assert.ok(h.repo.rows.has('diary_entries/a-text'));assert.ok(h.repo.rows.has('diary_entries/b-photo'));
});
test('membership and retention are checked again inside the delete transaction',async()=>{
  for(const patch of [{state:'open',members:['a']},{purgeAfter:due+day},{closedAt:due}]){
    const h=harness();await h.space('old');await h.repo.seed('events','e',{spaceId:'old'});let changed=false;
    const repo={...h.repo,listSpaceRows:async(c,id)=>{const rows=await h.repo.listSpaceRows(c,id);if(c==='events'&&!changed){changed=true;await h.repo.runTransaction(async tx=>tx.set('spaces',id,{...await tx.get('spaces',id),...patch}));}return rows;}};
    const r=await createCleanupService({repo,now:()=>due}).runBatch();assert.equal(r.skipped,1);assert.equal(r.removed,0);assert.ok(h.repo.rows.has('events/e'));
  }
});
test('two workers racing the same batch cannot delete another space or resurrect the closed space',async()=>{
  const h=harness();await h.space('old');await h.repo.seed('events','a',{spaceId:'old'});await h.repo.seed('events','b',{spaceId:'old'});await h.repo.seed('events','foreign',{spaceId:'other'});
  const results=await Promise.all([h.service.runBatch(),h.service.runBatch()]);assert.equal(results.reduce((n,r)=>n+r.removed,0),2);
  await Promise.all([h.service.runBatch(),h.service.runBatch()]);assert.equal(h.repo.rows.has('spaces/old'),false);assert.ok(h.repo.rows.has('events/foreign'));
});
test('real invite tokens remain invalid through cleanup and the former member can keep using a new space',async()=>{
  const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
  const crypto=require('crypto');
  const h=harness();let time=1000;
  const service=createSpaceService({repo:h.repo,now:()=>time,tokenKey:'test-only-secret-key-with-thirty-two-bytes',moderateText:async()=>true});
  const ctx={userId:'a',appId:'app'},other={userId:'b',appId:'app'},input={name:'家',coverKey:'couple'};
  const old=(await service.create(ctx,input,'old-create')).space;
  const invite=await service.invite(ctx,{spaceId:old.id},'invite');
  const hash=crypto.createHash('sha256').update(JSON.stringify(invite.token)).digest('hex');
  await service.leave(ctx,{spaceId:old.id},'leave');
  const fresh=(await service.create(ctx,input,'new-create')).space;
  time=due;
  for(let i=0;i<5;i++)await h.service.runBatch();
  assert.equal(h.repo.rows.has(`spaces/${old.id}`),false);
  assert.deepEqual(h.repo.rows.get(`invites/${hash}`),{revokedAt:due,tombstone:true});
  assert.equal((await service.getSession(ctx)).currentSpace.id,fresh.id);
  await assert.rejects(service.accept(other,{token:invite.token},'late-accept'),error=>error.code==='INVITE_INVALID');
  await assert.rejects(service.invite(ctx,{spaceId:old.id},'invite'),error=>error.code==='FORBIDDEN');
  assert.equal((await service.getSession(ctx)).currentSpace.id,fresh.id);
});
test('a writer paused before exit cannot commit old content after closure and cleanup',async()=>{
  const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
  const h=harness();
  const create=repo=>createSpaceService({repo,now:()=>1000,tokenKey:'test-only-secret-key-with-thirty-two-bytes',moderateText:async()=>true});
  const service=create(h.repo),ctx={userId:'a',appId:'app'};
  const space=(await service.create(ctx,{name:'原来的家',coverKey:'couple'},'create')).space;
  let signal,release,once=true;
  const paused=new Promise(r=>{signal=r;}),wait=new Promise(r=>{release=r;});
  const repo={...h.repo,runTransaction:fn=>h.repo.runTransaction(tx=>fn({...tx,get:async(c,id)=>{const row=await tx.get(c,id);if(c==='spaces'&&once){once=false;signal();await wait;}return row;}}))};
  const write=create(repo).update(ctx,{spaceId:space.id,name:'迟到修改',coverKey:'cat',expectedVersion:1},'update');
  await paused;await service.leave(ctx,{spaceId:space.id},'leave');
  for(let i=0;i<4;i++)await h.service.runBatch();
  assert.equal(h.repo.rows.has(`spaces/${space.id}`),false);release();
  await assert.rejects(write,error=>error.code==='FORBIDDEN');assert.equal(h.repo.rows.has(`spaces/${space.id}`),false);
});
test('final space deletion rechecks revision after empty queries and refuses a changed snapshot',async()=>{
  const h=harness();await h.space('old');let once=true;
  const repo={...h.repo,listSpaceRows:async(c,id)=>{
    const found=await h.repo.listSpaceRows(c,id);
    if(c==='invites'&&once){once=false;await h.repo.runTransaction(async tx=>{const space=await tx.get('spaces',id);await tx.set('spaces',id,{...space,revision:space.revision+1});await tx.set('todos','late',{spaceId:id});});}
    return found;
  }};
  const r=await createCleanupService({repo,now:()=>due}).runBatch();assert.equal(r.skipped,1);assert.equal(r.purged,0);assert.ok(h.repo.rows.has('spaces/old'));assert.ok(h.repo.rows.has('todos/late'));
  assert.equal((await h.service.runBatch()).removed,1);assert.equal((await h.service.runBatch()).purged,1);
});
test('invalid internal inputs perform no database queries',async()=>{
  let calls=0;
  const repo={listClosedSpaces:async()=>{calls++;return [];}};
  for(const now of [()=>NaN,()=>-1])await assert.rejects(createCleanupService({repo,now}).runBatch(),/CLEANUP_INVALID_INPUT/);
  await assert.rejects(createCleanupService({repo,now:()=>due}).runBatch({after:{id:'',purgeAfter:1}}),/CLEANUP_INVALID_INPUT/);
  assert.equal(calls,0);
});
