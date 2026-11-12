const validId=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\s/]/.test(value);
function validatePage(rows,after,key='id'){
 if(!Array.isArray(rows)||rows.length>20)throw Error('MEDIA_SCAN_FAILED');
 let previous=after;
 for(const row of rows){if(!row||!validId(row[key])||(previous!==null&&row[key]<=previous))throw Error('MEDIA_SCAN_FAILED');previous=row[key];}
 return rows;
}
function createMediaScanRepository(db){
 return {async listMedia(after=null){
  if(after!==null&&!validId(after))throw Error('MEDIA_SCAN_INVALID_INPUT');
  try{
   let query=db.collection('media_files');
   if(after!==null)query=query.where({_id:db.command.gt(after)});
   const result=await query.orderBy('_id','asc').limit(20).get();
   return validatePage(result?.data,after,'_id').map(row=>({id:row._id,binding:row.binding,uploadState:row.uploadState,reviewState:row.reviewState,photoStatus:row.photoStatus,submittedAt:row.submittedAt,collectUntil:row.collectUntil}));
  }catch(_){throw Error('MEDIA_SCAN_FAILED');}
 }};
}
module.exports={createMediaScanRepository,validId,validatePage};
