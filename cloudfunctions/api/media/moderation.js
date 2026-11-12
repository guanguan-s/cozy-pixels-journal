function failure(code){throw Object.assign(Error(code),{code});}
function createMediaModeration(cloud){
 return async media=>{
  let item;
  try{
   if(!media||typeof media.ownerId!=='string'||!media.ownerId||typeof media.fileID!=='string'||!/^cloud:\/\/[^/]+\/.+/.test(media.fileID))throw Error('INVALID_RECORD');
   const urls=await cloud.getTempFileURL({fileList:[{fileID:media.fileID,maxAge:3600}]});
   item=urls?.fileList?.[0];
   if(!item||urls.fileList.length!==1||item.fileID!==media.fileID||item.status!==0||typeof item.tempFileURL!=='string'||!/^https:\/\//.test(item.tempFileURL))throw Error('INVALID_URL');
  }catch(_){failure('MEDIA_NOT_SUBMITTED');}
  // Server-only URL, never stored in database, response or logs. This is API
  // acceptance only; a trusted result adapter must be validated before release.
  try{
   const result=await cloud.openapi.security.mediaCheckAsync({openid:media.ownerId,mediaUrl:item.tempFileURL,version:2,mediaType:2,scene:4});
   if(!result||result.errCode!==0||typeof result.traceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(result.traceId))throw Error('UNKNOWN');
   return {traceId:result.traceId};
  }catch(_){failure('MEDIA_SUBMISSION_UNKNOWN');}
 };
}
module.exports={createMediaModeration};
