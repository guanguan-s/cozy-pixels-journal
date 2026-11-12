const test=require('node:test');
const assert=require('node:assert/strict');
const {createFakeRepository}=require('../helpers/fake-repository.cjs');
const {createMaintenanceController}=require('../../cloudfunctions/api/maintenance/controller');
const page=(nextCursor=null,failed=0)=>({scanned:20,submitted:20-failed,expired:0,collected:0,skipped:0,failed,nextCursor});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function setup(runBatch=async()=>page(),repo=createFakeRepository()) {
 let time=1000,serial=0;
 const jobs={media:{runBatch},cleanup:{runBatch:async()=>({scanned:5,removed:1,purged:0,skipped:3,failed:1,nextCursor:{id:'s5',purgeAfter:900}})}};
 const options={repo,jobs,now:()=>time,token:()=>`lease-${++serial}`};
 return {repo,options,controller:createMaintenanceController(options),setTime:t=>time=t};
}
test('persists successful page despite item failures and restarts the next round at null',async()=>{
 const seen=[],answers=[page('m20',1),page(),page()];
 const s=setup(async({after})=>{seen.push(after);return answers.shift();});
 for(let i=0;i<3;i++)assert.equal((await s.controller.runBatch({name:'media'})).status,'completed');
 assert.deepEqual(seen,[null,'m20',null]);
 assert.deepEqual(s.repo.rows.get('maintenance_jobs/media'),{cursor:null,leaseToken:null,leaseUntil:0});
});
test('cleanup cursor is stored and passed to the existing batch unchanged',async()=>{
 const s=setup();await s.controller.runBatch({name:'cleanup'});
 let after;s.options.jobs.cleanup.runBatch=async input=>{after=input.after;return {scanned:0,removed:0,purged:0,skipped:0,failed:0,nextCursor:null};};
 await s.controller.runBatch({name:'cleanup'});assert.deepEqual(after,{id:'s5',purgeAfter:900});
});
test('two independent controllers claim only one live lease',async()=>{
 const gate=deferred();let runs=0;
 const s=setup(async()=>{runs++;await gate.promise;return page('m20');});
 const other=createMaintenanceController(s.options);
 const a=s.controller.runBatch({name:'media'}),b=other.runBatch({name:'media'});
 await new Promise(r=>setImmediate(r));assert.equal(runs,1);
 gate.resolve();const outcomes=await Promise.all([a,b]);
 assert.deepEqual(outcomes.map(x=>x.status).sort(),['completed','skipped']);
 assert.ok(s.repo.conflicts>0);
});
test('expired lease takeover fences old completion and preserves new progress',{timeout:1000},async()=>{
 const gate=deferred(),started=deferred();let runs=0;
 const s=setup(async()=>{if(++runs===1){started.resolve();await gate.promise;return page('old');}return page('new');});
 const old=s.controller.runBatch({name:'media'});await started.promise;
 s.setTime(61000);assert.equal((await createMaintenanceController(s.options).runBatch({name:'media'})).status,'completed');
 gate.resolve();assert.equal((await old).status,'failed');
 assert.equal(s.repo.rows.get('maintenance_jobs/media').cursor,'new');
});
test('page failure keeps cursor and releases lease without exposing raw errors',async()=>{
 const s=setup(async()=>{throw Error('secret signed URL');});
 s.repo.rows.set('maintenance_jobs/media',{cursor:'m20',leaseToken:null,leaseUntil:0});
 const result=await s.controller.runBatch({name:'media'});
 assert.deepEqual(result,{status:'failed',error:'MAINTENANCE_BATCH_FAILED'});
 assert.deepEqual(s.repo.rows.get('maintenance_jobs/media'),{cursor:'m20',leaseToken:null,leaseUntil:0});
});
test('lost commit response recovers from durable cursor on the next invocation',async()=>{
 const repo=createFakeRepository(),transaction=repo.runTransaction;let calls=0;
 repo.runTransaction=async fn=>{const result=await transaction(fn);if(++calls===2)throw Error('lost response');return result;};
 const seen=[],s=setup(async({after})=>{seen.push(after);return page(after===null?'m20':null);},repo);
 assert.equal((await s.controller.runBatch({name:'media'})).status,'failed');
 assert.equal(repo.rows.get('maintenance_jobs/media').cursor,'m20');
 assert.equal((await s.controller.runBatch({name:'media'})).status,'completed');assert.deepEqual(seen,[null,'m20']);
});
test('database claim failure never pretends to scan an empty page',async()=>{
 let runs=0;const s=setup(async()=>{runs++;return page();});s.repo.runTransaction=async()=>{throw Error('credentials');};
 assert.deepEqual(await s.controller.runBatch({name:'media'}),{status:'failed',error:'MAINTENANCE_STATE_FAILED'});assert.equal(runs,0);
});
test('strict input and invalid clocks fail before writing or running',async()=>{
 let runs=0;const s=setup(async()=>{runs++;return page();});
 for(const input of [undefined,null,[],{},'media',{name:'other'},{name:'media',after:'m20'},{name:'constructor'}])assert.equal((await s.controller.runBatch(input)).error,'MAINTENANCE_INVALID_INPUT');
 for(const t of [-1,1.5,NaN,Number.MAX_SAFE_INTEGER]){s.setTime(t);assert.equal((await s.controller.runBatch({name:'media'})).error,'MAINTENANCE_INVALID_INPUT');}
 assert.equal(runs,0);assert.equal(s.repo.rows.size,0);
});
test('corrupt durable state fails closed without overwriting it',async()=>{
 let runs=0;const s=setup(async()=>{runs++;return page();});
 const states=[{}, {cursor:123,leaseToken:null,leaseUntil:0},{cursor:null,leaseToken:null,leaseUntil:1000},{cursor:null,leaseToken:'x',leaseUntil:1.5},{cursor:null,leaseToken:'',leaseUntil:2000},{cursor:null,leaseToken:'x',leaseUntil:-1}];
 for(const state of states){s.repo.rows.set('maintenance_jobs/media',state);assert.equal((await s.controller.runBatch({name:'media'})).error,'MAINTENANCE_STATE_FAILED');assert.deepEqual(s.repo.rows.get('maintenance_jobs/media'),state);}
 assert.equal(runs,0);
});
test('malformed job results preserve cursor, release lease, and hide unexpected fields',async()=>{
 for(const bad of [page({id:'x'}),page('bad/id'),{...page(),scanned:-1},{...page(),nextCursor:undefined}]){
  const s=setup(async()=>bad);assert.equal((await s.controller.runBatch({name:'media'})).error,'MAINTENANCE_BATCH_FAILED');
  assert.deepEqual(s.repo.rows.get('maintenance_jobs/media'),{cursor:null,leaseToken:null,leaseUntil:0});
 }
 const s=setup(async()=>({...page(),secret:'hidden'}));assert.equal(JSON.stringify(await s.controller.runBatch({name:'media'})).includes('hidden'),false);
});

test('unexpected durable state fields fail closed while SDK document metadata is accepted',async()=>{
 const s=setup();
 s.repo.rows.set('maintenance_jobs/media',{cursor:null,leaseToken:null,leaseUntil:0,unexpected:true});
 assert.equal((await s.controller.runBatch({name:'media'})).error,'MAINTENANCE_STATE_FAILED');
 s.repo.rows.set('maintenance_jobs/media',{_id:'media',cursor:null,leaseToken:null,leaseUntil:0});
 assert.equal((await s.controller.runBatch({name:'media'})).status,'completed');
});
test('clock and token provider failures return fixed errors without running a job',async()=>{
 const s=setup();
 const clock=createMaintenanceController({...s.options,now:()=>{throw Error('internal-clock-detail');}});
 assert.deepEqual(await clock.runBatch({name:'media'}),{status:'failed',error:'MAINTENANCE_INVALID_INPUT'});
 const token=createMaintenanceController({...s.options,token:()=>{throw Error('internal-token-detail');}});
 assert.deepEqual(await token.runBatch({name:'media'}),{status:'failed',error:'MAINTENANCE_STATE_FAILED'});
 assert.equal(s.repo.rows.size,0);
});
