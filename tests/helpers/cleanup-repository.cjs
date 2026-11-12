const {createFakeRepository}=require('./fake-repository.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
function createCleanupFakeRepository() {
  const repo=createFakeRepository();
  return Object.assign(repo,{
    async listClosedSpaces(time,after) {
      return [...repo.rows].filter(([key,row])=>key.startsWith('spaces/') && row.state==='closed' && typeof row.purgeAfter==='number' && row.purgeAfter<=time)
        .map(([key,row])=>({id:key.slice(7),purgeAfter:row.purgeAfter}))
        .filter(row=>!after || row.purgeAfter>after.purgeAfter || (row.purgeAfter===after.purgeAfter && row.id>after.id))
        .sort((a,b)=>a.purgeAfter-b.purgeAfter || (a.id<b.id?-1:a.id>b.id?1:0)).slice(0,5);
    },
    async listSpaceRows(collection,spaceId) {
      return [...repo.rows].filter(([key,row])=>key.startsWith(`${collection}/`) && row.spaceId===spaceId).map(([key])=>key.slice(collection.length+1)).sort().slice(0,20);
    },
    async seed(collection,id,value) {await repo.runTransaction(tx=>tx.set(collection,id,copy(value)));}
  });
}
module.exports={createCleanupFakeRepository};
