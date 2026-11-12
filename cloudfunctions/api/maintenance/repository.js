const { createRepository } = require('../lib/repository');
const SPACE_COLLECTIONS=Object.freeze(['diary_entries','media_files','media_usage','diaries','events','todos','collections','categories','anniversaries','operations','invites']);
const validId=value=>typeof value==='string' && value.length>0 && value.length<=128 && !/[\s/]/.test(value);
const validTime=value=>Number.isSafeInteger(value) && value>=0;
function validCursor(value) {
  return value===null || (value && typeof value==='object' && !Array.isArray(value) && validId(value.id) && validTime(value.purgeAfter));
}
function rows(result,limit) {
  if(!result || !Array.isArray(result.data) || result.data.length>limit || result.data.some(row=>!row || !validId(row._id)) || new Set(result.data.map(row=>row._id)).size!==result.data.length)throw Error('Invalid cleanup query result');
  return result.data;
}
function createCleanupRepository(db) {
  return {
    runTransaction:createRepository(db).runTransaction,
    async listClosedSpaces(time,after=null) {
      if(!validTime(time) || !validCursor(after))throw Error('Invalid cleanup cursor');
      const command=db.command,conditions=[{state:'closed',purgeAfter:command.lte(time)}];
      if(after)conditions.push(command.or([{purgeAfter:command.gt(after.purgeAfter)},{purgeAfter:after.purgeAfter,_id:command.gt(after.id)}]));
      const result=await db.collection('spaces').where(conditions.length===1?conditions[0]:command.and(conditions)).orderBy('purgeAfter','asc').orderBy('_id','asc').limit(5).get();
      const found=rows(result,5);
      if(found.some(row=>!validTime(row.purgeAfter) || row.purgeAfter>time))throw Error('Invalid cleanup query result');
      return found.map(row=>({id:row._id,purgeAfter:row.purgeAfter}));
    },
    async listSpaceRows(collection,spaceId) {
      if(!SPACE_COLLECTIONS.includes(collection) || !validId(spaceId))throw Error('Invalid cleanup scope');
      const result=await db.collection(collection).where({spaceId}).orderBy('_id','asc').limit(20).get();
      return rows(result,20).map(row=>row._id);
    }
  };
}
module.exports={createCleanupRepository,SPACE_COLLECTIONS,validCursor,validTime};
