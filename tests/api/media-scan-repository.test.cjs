const test=require('node:test'),assert=require('node:assert/strict');
const {createMediaScanRepository}=require('../../cloudfunctions/api/media/repository');
function harness(){
 const calls=[];let response={data:[]},error;
 const query={where(v){calls.push(['where',v]);return this;},orderBy(...v){calls.push(['orderBy',...v]);return this;},limit(v){calls.push(['limit',v]);return this;},async get(){if(error)throw error;return response;}};
 return {calls,repo:createMediaScanRepository({command:{gt:v=>({gt:v})},collection(v){calls.push(['collection',v]);return query;}}),respond:v=>response=v,break:()=>error=Error('secret SDK detail')};
}
test('bounded document seek uses document identity and returns only internal scheduling fields',async()=>{
 const h=harness();h.respond({data:[{_id:'m02',id:'forged',binding:'bound',uploadState:'uploaded',reviewState:'queued',photoStatus:'pending',submittedAt:0,collectUntil:0,fileID:'secret',cloudPath:'private',ownerId:'author',traceId:'trace'}]});
 assert.deepEqual(await h.repo.listMedia('m01'),[{id:'m02',binding:'bound',uploadState:'uploaded',reviewState:'queued',photoStatus:'pending',submittedAt:0,collectUntil:0}]);
 assert.deepEqual(h.calls,[['collection','media_files'],['where',{_id:{gt:'m01'}}],['orderBy','_id','asc'],['limit',20]]);
});
test('null starts the full collection seek and an empty page remains empty',async()=>{const h=harness();assert.deepEqual(await h.repo.listMedia(),[]);assert.deepEqual(h.calls,[['collection','media_files'],['orderBy','_id','asc'],['limit',20]]);});
test('invalid cursors reject before querying',async()=>{const h=harness();for(const after of ['',false,0,{},[],'a/b','a b','x'.repeat(129)])await assert.rejects(h.repo.listMedia(after),/MEDIA_SCAN_INVALID_INPUT/);assert.equal(h.calls.length,0);});
test('malformed, unordered, duplicate and cursor-regressing SDK pages reject in full',async()=>{
 const h=harness();for(const response of [null,{}, {data:null},{data:[null]},{data:[{}]},{data:[{_id:'bad/id'}]},{data:[{_id:'m03'},{_id:'m02'}]},{data:[{_id:'m02'},{_id:'m02'}]},{data:[{_id:'m01'}]},{data:Array.from({length:21},(_,i)=>({_id:`m${i+10}`}))}]){h.respond(response);await assert.rejects(h.repo.listMedia('m01'),/MEDIA_SCAN_FAILED/);}
 h.break();await assert.rejects(h.repo.listMedia(),e=>e.message==='MEDIA_SCAN_FAILED'&&!JSON.stringify(e).includes('secret'));
});
