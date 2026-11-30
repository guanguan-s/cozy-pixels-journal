const {fail}=require('../lib/errors');
const {setStatus}=require('./records');
async function applyMediaReview(tx,input,time){
  if(!input||typeof input.mediaId!=='string'||typeof input.attempt!=='string'||typeof input.traceId!=='string'||!input.traceId||input.traceId.length>128||!Number.isSafeInteger(input.errcode)||!['pass','review','risky',''].includes(input.suggest))fail('INVALID_INPUT');

   const media=await tx.get('media_files',input.mediaId);
   if(!media||media.binding!=='bound'||media.attempt!==input.attempt||!['submitting','accepted'].includes(media.reviewState))return {applied:false};
   if(!media.traceId){const early=media.early||[];if(early.some(row=>row.traceId===input.traceId)||early.length>=3)return {applied:false};await tx.set('media_files',media.id,{...media,early:[...early,{traceId:input.traceId,errcode:input.errcode,suggest:input.suggest}]});return {applied:false};}
   if(media.traceId!==input.traceId)return {applied:false};
   const status=input.errcode!==0||!input.suggest?'error':input.suggest==='pass'?'approved':'rejected';
   if(!await setStatus(tx,media,status,time))return {applied:false};
   await tx.set('media_files',media.id,{...media,photoStatus:status,reviewState:'finished',early:[]});return {applied:true};

}
module.exports={applyMediaReview};
