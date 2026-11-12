const {SPACE_COLLECTIONS,validCursor,validTime}=require('./repository');
const {detach}=require('../media/records');
const RETENTION=30*86400000;
function eligible(space,id,time) {
  return space && space.id===id && space.state==='closed' && Array.isArray(space.members) && space.members.length===0
    && validTime(space.closedAt) && validTime(space.closedAt+RETENTION) && space.closedAt+RETENTION<=time
    && validTime(space.purgeAfter) && space.purgeAfter>=space.closedAt+RETENTION && space.purgeAfter<=time
    && Number.isSafeInteger(space.revision) && space.revision>=1;
}
function createCleanupService({repo,now=Date.now}) {
  const skipped=()=>({removed:0,purged:0,skipped:1});
  async function cleanSpace(id,time) {
    const snapshot=await repo.runTransaction(tx=>tx.get('spaces',id));
    if(!eligible(snapshot,id,time))return skipped();
    for(const collection of SPACE_COLLECTIONS) {
      const ids=await repo.listSpaceRows(collection,id);
      if(!ids.length)continue;
      return repo.runTransaction(async tx=>{
        const space=await tx.get('spaces',id);
        if(!eligible(space,id,time) || space.revision!==snapshot.revision)return skipped();
        let removed=0,changed=0;
        for(const rowId of ids) {
          const row=await tx.get(collection,rowId);
          if(!row)continue;
          if(row.spaceId!==id || (collection==='diary_entries' && !['text','sticker','photo'].includes(row.kind)))throw Error('CLEANUP_UNSUPPORTED_ROW');
          if(collection==='diary_entries'&&row.kind==='photo')await detach(tx,row,time);
          if(collection==='media_files'&&row.binding==='unbound'){await tx.set(collection,rowId,{...row,binding:'detached',detachedAt:time});changed++;continue;}
          if(collection==='media_files'&&row.binding==='detached')continue;
          if(collection==='media_files'&&row.binding!=='deleted')throw Error('CLEANUP_MEDIA_PENDING');
          if(collection==='media_usage'&&(!Number.isSafeInteger(row.bytes??0)||(row.bytes??0)!==0))throw Error('CLEANUP_MEDIA_PENDING');
          // Hash document IDs remain reserved: old invite retries must never recreate them.
          if(collection==='invites')await tx.set(collection,rowId,{revokedAt:time,tombstone:true});
          else await tx.remove(collection,rowId);
          removed++;
        }
        if(!removed&&!changed)return skipped();
        await tx.set('spaces',id,{...space,revision:space.revision+1});
        return {removed,purged:0,skipped:0};
      });
    }
    return repo.runTransaction(async tx=>{
      const space=await tx.get('spaces',id);
      if(!eligible(space,id,time) || space.revision!==snapshot.revision)return skipped();
      await tx.remove('spaces',id);
      return {removed:0,purged:1,skipped:0};
    });
  }
  return {
    async runBatch({after=null}={}) {
      const time=now();
      if(!validTime(time) || !validCursor(after))throw Error('CLEANUP_INVALID_INPUT');
      let spaces;
      try {spaces=await repo.listClosedSpaces(time,after);} catch(error) {throw Error('CLEANUP_SCAN_FAILED');}
      const result={scanned:spaces.length,removed:0,purged:0,skipped:0,failed:0,nextCursor:spaces.length===5?{...spaces[spaces.length-1]}:null};
      for(const space of spaces) {
        try {
          const batch=await cleanSpace(space.id,time);
          result.removed+=batch.removed;result.purged+=batch.purged;result.skipped+=batch.skipped;
        } catch(error) {result.failed++;}
      }
      return result;
    }
  };
}
module.exports={createCleanupService};
