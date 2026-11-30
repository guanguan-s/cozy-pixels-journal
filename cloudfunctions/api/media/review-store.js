const crypto=require('node:crypto');
const {fail}=require('../lib/errors');
const {applyMediaReview}=require('./review-result');
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const key=trace=>crypto.createHash('sha256').update(trace).digest('hex');
function validate(input,association=false){
 const keys=association?['traceId','mediaId','attempt','spaceId']:['traceId','errcode','suggest'];
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k))||!validId(input.traceId))fail('INVALID_INPUT');
 if(association){if(!validId(input.mediaId)||!validId(input.spaceId)||typeof input.attempt!=='string'||!/^[a-f0-9]{32}$/.test(input.attempt))fail('INVALID_INPUT');}
 else if(!Number.isSafeInteger(input.errcode)||Math.abs(input.errcode)>=1000000000||(input.errcode===0?!['pass','review','risky'].includes(input.suggest):input.suggest!==''))fail('INVALID_INPUT');
}
function createMediaReviewStore({repo,now=Date.now}){
 function initial(time){return {kind:'media-review',createdAt:time,expiresAt:new Date(time+7*86400000)};}
 function check(row){if(row&&row.kind!=='media-review')fail('CONFLICT');}
 async function apply(tx,row,traceId,time){
  if(!row.mediaId||!row.verdict)return {matched:!!row.mediaId,applied:false};
  const result=await applyMediaReview(tx,{traceId,mediaId:row.mediaId,attempt:row.attempt,...row.verdict},time);
  return {matched:true,applied:result.applied};
 }
 return {
  async associate(tx,input){
   validate(input,true);const time=now(),id=key(input.traceId),old=await tx.get('media_reviews',id);check(old);
   if(old?.mediaId&&(old.mediaId!==input.mediaId||old.attempt!==input.attempt||old.spaceId!==input.spaceId))fail('CONFLICT');
   const row={...(old||initial(time)),mediaId:input.mediaId,attempt:input.attempt,spaceId:input.spaceId};
   if(!old?.mediaId)await tx.set('media_reviews',id,row);
   return apply(tx,row,input.traceId,time);
  },
  async receive(input){
   validate(input);return repo.runTransaction(async tx=>{
    const time=now(),id=key(input.traceId),old=await tx.get('media_reviews',id);check(old);
    if(old?.verdict&&(old.verdict.errcode!==input.errcode||old.verdict.suggest!==input.suggest))fail('CONFLICT');
    const row=old?.verdict?old:{...(old||initial(time)),receivedAt:time,verdict:{errcode:input.errcode,suggest:input.suggest}};
    if(!old?.verdict)await tx.set('media_reviews',id,row);
    return apply(tx,row,input.traceId,time);
   });
  },
 };
}
module.exports={createMediaReviewStore};
