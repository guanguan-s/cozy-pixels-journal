const crypto=require('crypto');
const {fail}=require('../lib/errors');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const dayId=(spaceId,date)=>digest([spaceId,date]);
const retryVersion=media=>digest([media.id,media.attempt]);
const canRetryReview=(row,ctx,media)=>!!(row.ownerId===ctx.userId&&media&&media.ownerId===ctx.userId&&media.spaceId===row.spaceId&&media.entryId===row.id&&media.binding==='bound'&&media.id===row.mediaId&&media.uploadState==='uploaded'&&media.photoStatus==='error'&&row.photoStatus==='error'&&media.reviewState==='failed'&&typeof media.attempt==='string'&&/^[a-f0-9]{32}$/.test(media.attempt));
const publicPhoto=(row,ctx,media)=>({id:row.id,spaceId:row.spaceId,date:row.date,authorId:row.authorPublicId,authorName:row.authorName,authorAvatarKey:row.authorAvatarKey,kind:'photo',mediaId:row.mediaId,photoStatus:row.photoStatus,version:row.version,canEdit:row.ownerId===ctx.userId,canRetryReview:canRetryReview(row,ctx,media),retryVersion:canRetryReview(row,ctx,media)?retryVersion(media):''});
async function member(tx,ctx,id){
 if(!ctx||typeof ctx.userId!=='string'||!ctx.userId)fail('UNAUTHENTICATED');
 const user=await tx.get('users',ctx.userId),space=await tx.get('spaces',id);
 if(!user||user.currentSpaceId!==id||!space||space.state!=='open'||!Array.isArray(space.members)||!space.members.includes(ctx.userId))fail('FORBIDDEN');
 return {user,space};
}
async function owned(tx,ctx,input){
 await member(tx,ctx,input.spaceId);const row=await tx.get('media_files',input.mediaId);
 if(!row||row.spaceId!==input.spaceId||row.ownerId!==ctx.userId)fail('FORBIDDEN');return row;
}
async function detach(tx,row,time){
 const media=await tx.get('media_files',row.mediaId);
 if(!media||media.spaceId!==row.spaceId||media.entryId!==row.id||media.binding!=='bound')fail('CONFLICT');
 await tx.set('media_files',media.id,{...media,binding:'detached',detachedAt:time});
}
async function setStatus(tx,media,status,time){
 const row=await tx.get('diary_entries',media.entryId),space=await tx.get('spaces',media.spaceId);
 if(media.binding!=='bound'||!row||row.mediaId!==media.id||row.spaceId!==media.spaceId||!space||space.state!=='open')return false;
 const day=await tx.get('diaries',dayId(media.spaceId,row.date));if(!day||!Number.isSafeInteger(day.displayableCount))fail('CONFLICT');
 const delta=Number(status==='approved')-Number(row.photoStatus==='approved');
 if(day.displayableCount+delta<0||day.displayableCount+delta>day.entryCount)fail('CONFLICT');
 await tx.set('diary_entries',row.id,{...row,photoStatus:status});
 await tx.set('diaries',day.id,{...day,displayableCount:day.displayableCount+delta,revision:day.revision+1,updatedAt:time});
 await tx.set('spaces',space.id,{...space,revision:space.revision+1});return true;
}
module.exports={canRetryReview,retryVersion,digest,dayId,publicPhoto,member,owned,detach,setStatus};
