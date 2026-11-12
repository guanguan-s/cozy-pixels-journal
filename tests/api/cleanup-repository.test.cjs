const test=require('node:test'),assert=require('node:assert/strict');
const {createCleanupRepository}=require('../../cloudfunctions/api/maintenance/repository');
function harness() {
  const calls=[];
  let response={data:[]},error;
  const query={where(v){calls.push(['where',v]);return this;},orderBy(...v){calls.push(['orderBy',...v]);return this;},limit(v){calls.push(['limit',v]);return this;},async get(){if(error)throw error;return response;}};
  const command={lte:v=>({lte:v}),gt:v=>({gt:v}),and:v=>({and:v}),or:v=>({or:v})};
  const db={command,collection(c){calls.push(['collection',c]);return query;}};
  return {repo:createCleanupRepository(db),calls,respond:v=>{response=v;},break:()=>{error=Error('private sdk detail');}};
}
test('cleanup candidates use a bounded closed-space seek, never an unfiltered scan',async()=>{
  const h=harness();h.respond({data:[{_id:'space-b',purgeAfter:200,name:'private'}]});
  assert.deepEqual(await h.repo.listClosedSpaces(300,{purgeAfter:200,id:'space-a'}),[{id:'space-b',purgeAfter:200}]);
  assert.deepEqual(h.calls,[['collection','spaces'],['where',{and:[{state:'closed',purgeAfter:{lte:300}},{or:[{purgeAfter:{gt:200}},{purgeAfter:200,_id:{gt:'space-a'}}]}]}],['orderBy','purgeAfter','asc'],['orderBy','_id','asc'],['limit',5]]);
});
test('space row lookup fixes collection scope, spaceId, document ordering and twenty-row cap',async()=>{
  const h=harness();h.respond({data:[{_id:'real-id',id:'untrusted-body-id',spaceId:'s',text:'private'}]});
  assert.deepEqual(await h.repo.listSpaceRows('diary_entries','s'),['real-id']);
  assert.deepEqual(h.calls,[['collection','diary_entries'],['where',{spaceId:'s'}],['orderBy','_id','asc'],['limit',20]]);
  for(const c of ['users','spaces','readiness_probes','__proto__'])await assert.rejects(h.repo.listSpaceRows(c,'s'));
  assert.equal(h.calls.length,4);
});
test('invalid cursors, timestamps and query results fail without broadening cleanup queries',async()=>{
  const h=harness();
  for(const now of [NaN,-1,1.5,Infinity])await assert.rejects(h.repo.listClosedSpaces(now,null));
  for(const cursor of [{},{purgeAfter:2,id:''},{purgeAfter:2,id:'s/x'},{purgeAfter:-1,id:'s'}])await assert.rejects(h.repo.listClosedSpaces(300,cursor));
  await assert.rejects(h.repo.listSpaceRows('events',''));
  assert.equal(h.calls.length,0);
  for(const response of [null,{}, {data:null},{data:Array.from({length:6},(_,i)=>({_id:`s${i}`,purgeAfter:1}))},{data:[{_id:'s'}]},{data:[{_id:'s',purgeAfter:500}]}]) {
    h.respond(response);await assert.rejects(h.repo.listClosedSpaces(300,null));
  }
  for(const response of [{data:Array.from({length:21},(_,i)=>({_id:`r${i}`}))},{data:[{_id:'bad/id'}]},{data:[{}]},{data:[{_id:'same'},{_id:'same'}]}]){
    h.respond(response);await assert.rejects(h.repo.listSpaceRows('events','s'));
  }
  h.break();await assert.rejects(h.repo.listClosedSpaces(300,null),/private sdk detail/);await assert.rejects(h.repo.listSpaceRows('events','s'),/private sdk detail/);
});
