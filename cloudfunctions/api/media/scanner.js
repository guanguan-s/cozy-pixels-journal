const {validId,validatePage}=require('./repository');
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
function createMediaScanner({repo,worker,now=Date.now}){
 return {async runBatch(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('MEDIA_SCAN_INVALID_INPUT');
  const {after=null}=input,time=now();
  if((after!==null&&!validId(after))||!validTime(time))throw Error('MEDIA_SCAN_INVALID_INPUT');
  let rows;
  try{rows=validatePage(await repo.listMedia(after),after);}catch(_){throw Error('MEDIA_SCAN_FAILED');}
  const result={scanned:rows.length,submitted:0,expired:0,collected:0,skipped:0,failed:0,nextCursor:rows.length===20?rows[19].id:null};
  for(const row of rows){
   let action,key;
   if(row.binding==='bound'&&row.uploadState==='uploaded'){
    if(row.reviewState==='queued'){action='submit';key='submitted';}
    else if(['submitting','accepted'].includes(row.reviewState)&&row.photoStatus!=='error'&&validTime(row.submittedAt)&&time-row.submittedAt>=35*60000){action='expire';key='expired';}
   }else if(row.binding==='detached'&&['reserved','uploaded'].includes(row.uploadState)&&(row.collectUntil===undefined||(validTime(row.collectUntil)&&row.collectUntil<=time))){action='collect';key='collected';}
   if(!action){result.skipped++;continue;}
   try{const outcome=await worker[action](row.id);if(outcome?.[key]===true)result[key]++;else result.skipped++;}catch(_){result.failed++;}
  }
  return result;
 }};
}
module.exports={createMediaScanner};
