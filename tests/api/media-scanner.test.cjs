const test=require('node:test'),assert=require('node:assert/strict');
const {createMediaScanner}=require('../../cloudfunctions/api/media/scanner');
const {createMediaWorker}=require('../../cloudfunctions/api/media/worker');
const {createFakeRepository}=require('../helpers/fake-repository.cjs');
const {dayId}=require('../../cloudfunctions/api/media/records');
const queued=id=>({id,binding:'bound',uploadState:'uploaded',reviewState:'queued'});
const scanRepo=rows=>({async listMedia(after){return structuredClone(rows.filter(row=>after===null||row.id>after).sort((a,b)=>a.id<b.id?-1:1).slice(0,20));}});
function harness(rows,now=()=>35*60000){const calls=[],worker={};for(const action of ['submit','expire','collect'])worker[action]=async id=>{calls.push([action,id]);return {[{submit:'submitted',expire:'expired',collect:'collected'}[action]]:true};};return {calls,worker,scanner:createMediaScanner({repo:scanRepo(rows),worker,now})};}
test('41 documents continue at 20/21/40/41 without duplicate processing',async()=>{
 const rows=Array.from({length:41},(_,i)=>queued(`m${String(i).padStart(2,'0')}`)),h=harness(rows);
 const first=await h.scanner.runBatch();assert.deepEqual(first,{scanned:20,submitted:20,expired:0,collected:0,skipped:0,failed:0,nextCursor:'m19'});
 const second=await h.scanner.runBatch({after:first.nextCursor});assert.equal(second.scanned,20);assert.equal(second.nextCursor,'m39');
 const last=await h.scanner.runBatch({after:second.nextCursor});assert.equal(last.scanned,1);assert.equal(last.nextCursor,null);assert.deepEqual(h.calls.map(c=>c[1]),rows.map(r=>r.id));
});
test('full terminal page requires an empty continuation; empty starts finish immediately',async()=>{const h=harness(Array.from({length:20},(_,i)=>queued(`m${String(i).padStart(2,'0')}`)));const first=await h.scanner.runBatch();assert.equal(first.nextCursor,'m19');assert.deepEqual(await h.scanner.runBatch({after:first.nextCursor}),{scanned:0,submitted:0,expired:0,collected:0,skipped:0,failed:0,nextCursor:null});});
test('state routing honors exact time boundaries, invalid times and lease barriers',async()=>{
 const rows=[queued('a'),{id:'b',binding:'bound',uploadState:'uploaded',reviewState:'submitting',submittedAt:0},{id:'c',binding:'bound',uploadState:'uploaded',reviewState:'accepted',submittedAt:1},{id:'d',binding:'detached',uploadState:'reserved'},{id:'e',binding:'detached',uploadState:'uploaded',collectUntil:35*60000},{id:'f',binding:'detached',uploadState:'uploaded',collectUntil:35*60000+1},...[-1,NaN,Infinity,0.5,'0',null].map((collectUntil,i)=>({id:`g${i}`,binding:'detached',uploadState:'uploaded',collectUntil}))];
 const h=harness(rows);const result=await h.scanner.runBatch();assert.deepEqual(h.calls,[['submit','a'],['expire','b'],['collect','d'],['collect','e']]);assert.equal(result.skipped,8);
});
test('unknown upload/review, failed review, unbound, deleted, error and invalid submission times never dispatch',async()=>{
 const rows=[{...queued('a'),reviewState:'unknown'},{...queued('b'),reviewState:'failed'},{...queued('c'),uploadState:'unknown'},{...queued('d'),binding:'unbound'},{id:'e',binding:'detached',uploadState:'uploading'},{id:'f',binding:'detached',uploadState:'unknown'},{...queued('g'),binding:'deleted'},{...queued('h'),reviewState:'accepted',submittedAt:0,photoStatus:'error'},...[-1,NaN,Infinity,0.5,'0',undefined].map((submittedAt,i)=>({...queued(`i${i}`),reviewState:'accepted',submittedAt}))];
 const h=harness(rows);assert.equal((await h.scanner.runBatch()).skipped,14);assert.equal(h.calls.length,0);
});
test('worker rejection counts failed, false counts skipped, and later ids run; next round retries failed ids',async()=>{
 const rows=[queued('a'),queued('b'),queued('c')],h=harness(rows);let fail=true;h.worker.submit=async id=>{h.calls.push(['submit',id]);if(id==='a'&&fail)throw Error('private path');return {submitted:id!=='b'};};
 assert.deepEqual(await h.scanner.runBatch(),{scanned:3,submitted:1,expired:0,collected:0,skipped:1,failed:1,nextCursor:null});fail=false;assert.equal((await h.scanner.runBatch()).submitted,2);assert.deepEqual(h.calls.map(c=>c[1]),['a','b','c','a','b','c']);
});
test('state changes and late inserts behind the cursor are recovered from null next round',async()=>{
 const rows=Array.from({length:21},(_,i)=>({...queued(`m${String(i).padStart(2,'0')}`),reviewState:'failed'})),h=harness(rows);const first=await h.scanner.runBatch();rows[0].reviewState='queued';rows.push(queued('a'));await h.scanner.runBatch({after:first.nextCursor});assert.equal(h.calls.length,0);await h.scanner.runBatch();assert.deepEqual(h.calls,[['submit','a'],['submit','m00']]);
});
test('invalid inputs fail before queries, including invalid clock values',async()=>{
 let queries=0;const repo={async listMedia(){queries++;return [];}};
 for(const input of [null,[],false,{after:''},{after:2},{after:'bad/id'},{after:'a b'},{after:'x'.repeat(129)}])await assert.rejects(createMediaScanner({repo,worker:{}}).runBatch(input),/MEDIA_SCAN_INVALID_INPUT/);
 for(const time of [-1,NaN,Infinity,0.5,'0'])await assert.rejects(createMediaScanner({repo,worker:{},now:()=>time}).runBatch(),/MEDIA_SCAN_INVALID_INPUT/);assert.equal(queries,0);
});
test('bad pages and query errors reject in full before any worker side effect',async()=>{
 const h=harness([]);for(const page of [null,{},[null],[queued('a'),queued('a')],[queued('b'),queued('a')],[queued('a'),{id:'bad/id'}],Array.from({length:21},(_,i)=>queued(`m${i+10}`))]){const scanner=createMediaScanner({repo:{listMedia:async()=>page},worker:h.worker});await assert.rejects(scanner.runBatch(),/MEDIA_SCAN_FAILED/);}
 await assert.rejects(createMediaScanner({repo:{listMedia:async()=>[queued('a')]},worker:h.worker}).runBatch({after:'b'}),/MEDIA_SCAN_FAILED/);
 await assert.rejects(createMediaScanner({repo:{listMedia:async()=>{throw Error('secret');}},worker:h.worker}).runBatch(),e=>e.message==='MEDIA_SCAN_FAILED');assert.equal(h.calls.length,0);
});
function realHarness(media){
 const repo=createFakeRepository(),date='2026-11-09',day=dayId('s',date);let time=35*60000,submissions=0,deletions=0;
 repo.rows.set('spaces/s',{id:'s',state:'open',revision:7});repo.rows.set('diary_entries/e',{id:'e',spaceId:'s',mediaId:'m',photoStatus:'pending',date,version:4});repo.rows.set(`diaries/${day}`,{id:day,entryCount:1,displayableCount:0,revision:3});
 repo.rows.set('media_files/m',{id:'m',spaceId:'s',entryId:'e',spaceUsageKey:'space:s',bytes:10,fileID:'fake-object',...queued('m'),...media});repo.rows.set('media_usage/environment',{bytes:10});repo.rows.set('media_usage/space:s',{bytes:10});
 const worker=createMediaWorker({repo,now:()=>time,moderate:async()=>{submissions++;return {traceId:'test-trace'};},storage:{async remove(){deletions++;},async absent(){return true;}}});
 const scanner=()=>createMediaScanner({repo:{listMedia:async()=>structuredClone([repo.rows.get('media_files/m')])},worker,now:()=>time});
 return {repo,day,worker,scanner,setTime:v=>time=v,submissions:()=>submissions,deletions:()=>deletions};
}
test('two real-worker scanners submit a queued record once via transactional claim',async()=>{const h=realHarness();const out=await Promise.all([h.scanner().runBatch(),h.scanner().runBatch()]);assert.equal(out.reduce((n,r)=>n+r.submitted,0),1);assert.equal(h.submissions(),1);assert.equal(h.repo.rows.get('media_files/m').reviewState,'accepted');assert.ok(h.repo.conflicts>0);});
test('two real-worker scanners delete and refund a detached uploaded record only once',async()=>{const h=realHarness({binding:'detached',entryId:'old'});const out=await Promise.all([h.scanner().runBatch(),h.scanner().runBatch()]);assert.equal(out.reduce((n,r)=>n+r.collected,0),1);await h.scanner().runBatch();assert.equal(h.deletions(),1);assert.equal(h.repo.rows.get('media_usage/environment').bytes,0);assert.equal(h.repo.rows.get('media_usage/space:s').bytes,0);assert.equal(h.repo.rows.get('media_files/m').binding,'deleted');assert.ok(h.repo.conflicts>0);});
test('real-worker timeout changes status once without changing entry version or repeat revisions',async()=>{for(const reviewState of ['accepted','submitting']){const h=realHarness({reviewState,submittedAt:0,photoStatus:'checking'});h.setTime(35*60000-1);assert.equal((await h.scanner().runBatch()).expired,0);h.setTime(35*60000);assert.equal((await h.scanner().runBatch()).expired,1);assert.equal((await h.scanner().runBatch()).expired,0);assert.equal(h.repo.rows.get('diary_entries/e').version,4);assert.equal(h.repo.rows.get('diary_entries/e').photoStatus,'error');assert.equal(h.repo.rows.get(`diaries/${h.day}`).revision,4);assert.equal(h.repo.rows.get('spaces/s').revision,8);assert.equal(h.repo.rows.get('media_files/m').reviewState,reviewState==='accepted'?'accepted':'unknown');}});
test('concurrent real-worker accepted timeouts increase revisions only once despite stale scan snapshots',async()=>{const h=realHarness({reviewState:'accepted',submittedAt:0,photoStatus:'checking'});const out=await Promise.all([h.scanner().runBatch(),h.scanner().runBatch()]);assert.equal(out.reduce((n,r)=>n+r.expired,0),1);assert.equal(h.repo.rows.get(`diaries/${h.day}`).revision,4);assert.equal(h.repo.rows.get('spaces/s').revision,8);assert.equal(h.repo.rows.get('diary_entries/e').version,4);assert.ok(h.repo.conflicts>0);});
test('accepted timeout keeps the same attempt eligible for a trusted matching late result',async()=>{const h=realHarness({reviewState:'accepted',submittedAt:0,photoStatus:'checking',attempt:'attempt',traceId:'trusted-trace'});assert.equal((await h.scanner().runBatch()).expired,1);assert.deepEqual(await h.worker.result({mediaId:'m',attempt:'attempt',traceId:'trusted-trace',errcode:0,suggest:'pass'}),{applied:true});assert.equal(h.repo.rows.get('diary_entries/e').photoStatus,'approved');assert.equal(h.repo.rows.get('diary_entries/e').version,4);assert.equal(h.repo.rows.get(`diaries/${h.day}`).displayableCount,1);});
