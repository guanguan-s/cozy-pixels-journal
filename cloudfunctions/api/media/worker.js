const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {setStatus}=require('./records');
function createMediaWorker({repo,storage,moderate,now=Date.now}){
 async function apply(input){
  if(!input||typeof input.mediaId!=='string'||typeof input.attempt!=='string'||typeof input.traceId!=='string'||!input.traceId||input.traceId.length>128||!Number.isSafeInteger(input.errcode)||!['pass','review','risky',''].includes(input.suggest))fail('INVALID_INPUT');
  return repo.runTransaction(async tx=>{
   const media=await tx.get('media_files',input.mediaId);
   if(!media||media.binding!=='bound'||media.attempt!==input.attempt||!['submitting','accepted'].includes(media.reviewState))return {applied:false};
   if(!media.traceId){const early=media.early||[];if(early.some(row=>row.traceId===input.traceId)||early.length>=3)return {applied:false};await tx.set('media_files',media.id,{...media,early:[...early,{traceId:input.traceId,errcode:input.errcode,suggest:input.suggest}]});return {applied:false};}
   if(media.traceId!==input.traceId)return {applied:false};
   const status=input.errcode!==0||!input.suggest?'error':input.suggest==='pass'?'approved':'rejected';
   if(!await setStatus(tx,media,status,now()))return {applied:false};
   await tx.set('media_files',media.id,{...media,photoStatus:status,reviewState:'finished',early:[]});return {applied:true};
  });
 }
 return {
  // Internal only. No cloud entrypoint invokes these workers or trusts client result fields.
  result:apply,
  async retry(mediaId){
   return repo.runTransaction(async tx=>{const row=await tx.get('media_files',mediaId);if(!row||row.binding!=='bound'||row.reviewState!=='failed')return {queued:false};await tx.set('media_files',mediaId,{...row,reviewState:'queued'});return {queued:true};});
  },
  async expire(mediaId){
   return repo.runTransaction(async tx=>{const row=await tx.get('media_files',mediaId);if(!row||row.binding!=='bound'||row.photoStatus==='error'||!['submitting','accepted'].includes(row.reviewState)||!Number.isSafeInteger(row.submittedAt)||now()<row.submittedAt+35*60000)return {expired:false};await setStatus(tx,row,'error',now());await tx.set('media_files',mediaId,{...row,photoStatus:'error',...(row.reviewState==='submitting'?{reviewState:'unknown'}:{})});return {expired:true};});
  },
  async submit(mediaId){
   const attempt=crypto.randomBytes(16).toString('hex');
   const claimed=await repo.runTransaction(async tx=>{
    const media=await tx.get('media_files',mediaId),space=media&&await tx.get('spaces',media.spaceId);
    if(!media||media.binding!=='bound'||media.reviewState!=='queued'||!space||space.state!=='open')return null;
    if(!await setStatus(tx,media,'checking',now()))return null;
    const row={...media,attempt,reviewState:'submitting',submittedAt:now(),photoStatus:'checking',traceId:'',early:[]};await tx.set('media_files',media.id,row);return row;
   });
   if(!claimed)return {submitted:false};
   let traceId;
   try{const result=await moderate(claimed);if(typeof result?.traceId!=='string'||!result.traceId||result.traceId.length>128)throw Error('UNCONFIRMED');traceId=result.traceId;}
   catch(error){const uncertain=error?.code!=='MEDIA_NOT_SUBMITTED';await repo.runTransaction(async tx=>{const row=await tx.get('media_files',mediaId);if(row?.attempt===attempt&&row.reviewState==='submitting'){await setStatus(tx,row,'error',now());await tx.set('media_files',mediaId,{...row,reviewState:uncertain?'unknown':'failed',photoStatus:'error'});}});return {submitted:false,uncertain};}
   const early=await repo.runTransaction(async tx=>{const row=await tx.get('media_files',mediaId);if(!row||row.attempt!==attempt||row.binding!=='bound'||row.reviewState!=='submitting')return [];await tx.set('media_files',mediaId,{...row,traceId,reviewState:'accepted'});return row.early||[];});
   for(const result of early)if(result.traceId===traceId)await apply({mediaId,attempt,...result});
   return {submitted:true,attempt,traceId};
  },
  async collect(mediaId){
   const token=crypto.randomBytes(16).toString('hex'),time=now();
   const claimed=await repo.runTransaction(async tx=>{
    const row=await tx.get('media_files',mediaId);
    if(!row||row.binding==='deleted')return null;
    if(row.binding!=='detached'||!['reserved','uploaded'].includes(row.uploadState))return null;
    const entry=row.entryId?await tx.get('diary_entries',row.entryId):null;
    if(entry?.mediaId===row.id||row.collectUntil>time)return null;
    await tx.set('media_files',mediaId,{...row,collectToken:token,collectUntil:time+60000});return row;
   });
   if(!claimed)return {collected:false};
   try{if(claimed.fileID){await storage.remove(claimed.fileID);if(!await storage.absent(claimed.fileID))throw Error('UNCONFIRMED');}else if(claimed.uploadState!=='reserved')throw Error('UNKNOWN_OBJECT');}
   catch(_){await repo.runTransaction(async tx=>{const row=await tx.get('media_files',mediaId);if(row?.collectToken===token)await tx.set('media_files',mediaId,{...row,collectUntil:0,collectionFailed:true});});return {collected:false};}
   return repo.runTransaction(async tx=>{
    const row=await tx.get('media_files',mediaId);if(!row||row.binding!=='detached'||row.collectToken!==token)return {collected:false};
    const entry=row.entryId?await tx.get('diary_entries',row.entryId):null;if(entry?.mediaId===row.id)return {collected:false};
    const environment=await tx.get('media_usage','environment'),space=await tx.get('media_usage',row.spaceUsageKey);
    if(!environment||!space||!Number.isSafeInteger(environment.bytes)||!Number.isSafeInteger(space.bytes)||environment.bytes<row.bytes||space.bytes<row.bytes)fail('CONFLICT');
    await tx.set('media_usage','environment',{...environment,bytes:environment.bytes-row.bytes});await tx.set('media_usage',row.spaceUsageKey,{...space,bytes:space.bytes-row.bytes});await tx.set('media_files',mediaId,{...row,binding:'deleted',fileID:'',deletedAt:now(),collectUntil:0});return {collected:true};
   });
  }
 };
}
module.exports={createMediaWorker};
