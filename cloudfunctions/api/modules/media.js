const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {validDate}=require('../domain/date');
const {requestId:validRequestId}=require('../lib/validate');
const {inspectJpeg}=require('../media/image');
const {digest,dayId,member,owned,detach,publicPhoto,setStatus,canRetryReview,retryVersion}=require('../media/records');
const mediaActions=['prepare','upload','commit','status','read','cancel','retry'].map(action=>`media.${action}`);
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
function validateMedia(action,input){
 const schema={retry:[['spaceId','mediaId','entryId','expectedVersion','expectedRetryVersion'],[]],prepare:[['spaceId','date','bytes','sha256'],['entryId','expectedVersion']],upload:[['spaceId','mediaId','imageBase64'],[]],commit:[['spaceId','mediaId'],[]],status:[['spaceId','mediaId'],[]],read:[['spaceId','mediaId'],[]],cancel:[['spaceId','mediaId'],[]]}[action];
 if(!schema||!input||typeof input!=='object'||Array.isArray(input)||schema[0].some(k=>!Object.hasOwn(input,k))||Object.keys(input).some(k=>!schema.flat().includes(k)))fail('INVALID_INPUT');
 for(const key of ['spaceId','mediaId','entryId'])if(Object.hasOwn(input,key)&&!validId(input[key]))fail('INVALID_INPUT');
 if(action==='prepare'&&(!validDate(input.date)||!Number.isSafeInteger(input.bytes)||input.bytes<1||input.bytes>524288||typeof input.sha256!=='string'||!/^[a-f0-9]{64}$/.test(input.sha256)||Object.hasOwn(input,'entryId')!==Object.hasOwn(input,'expectedVersion')||(input.entryId&&(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1))))fail('INVALID_INPUT');
 if(action==='retry'&&(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1||typeof input.expectedRetryVersion!=='string'||!/^[a-f0-9]{64}$/.test(input.expectedRetryVersion)))fail('INVALID_INPUT');
 if(action==='upload'&&(typeof input.imageBase64!=='string'||input.imageBase64.length>699052))fail('INVALID_INPUT');
}
const state=row=>({mediaId:row.id,uploadState:row.uploadState,binding:row.binding,photoStatus:row.photoStatus});
function createMediaService({repo,storage,policy={},now=Date.now}){
 function available(){if(policy.enabled!==true||!['spaceBytes','environmentBytes','dailyAttempts'].every(k=>Number.isSafeInteger(policy[k])&&policy[k]>0))fail('PHOTOS_DISABLED');}
 async function current(tx,ctx,input){await member(tx,ctx,input.spaceId);const media=await tx.get('media_files',input.mediaId),entry=media&&await tx.get('diary_entries',media.entryId);if(!media||media.spaceId!==input.spaceId||media.binding!=='bound'||!entry||entry.spaceId!==input.spaceId||entry.kind!=='photo'||entry.mediaId!==media.id)fail('FORBIDDEN');if(entry.photoStatus!=='approved'||media.photoStatus!=='approved')fail('PHOTO_NOT_READY');return media;}
 return {async execute(full,ctx,input,requestId){
  const action=full.slice(6);validateMedia(action,input);if(!validRequestId(requestId))fail('INVALID_INPUT');available();
  if(['upload','commit','cancel'].includes(action))await repo.runTransaction(async tx=>{
   await owned(tx,ctx,input);
   const id=`media_${digest([ctx.userId,action,requestId])}`,hash=digest(Object.keys(input).sort().map(k=>[k,input[k]])),old=await tx.get('operations',id);
   if(old){if(old.spaceId!==input.spaceId||old.payloadHash!==hash)fail('CONFLICT');return;}
   // Keep this request fence until space cleanup; an unknown upload must not lose its identity to TTL.
   await tx.set('operations',id,{spaceId:input.spaceId,payloadHash:hash,mediaId:input.mediaId,createdAt:now()});
  });
  if(action==='prepare')return repo.runTransaction(async tx=>{
   const {space}=await member(tx,ctx,input.spaceId),id=digest([ctx.userId,requestId]),hash=digest(Object.keys(input).sort().map(k=>[k,input[k]])),old=await tx.get('media_files',id);
   if(old){if(old.payloadHash!==hash||old.spaceId!==input.spaceId||old.ownerId!==ctx.userId)fail('CONFLICT');return state(old);}
   if(input.entryId){const entry=await tx.get('diary_entries',input.entryId);if(!entry||entry.spaceId!==input.spaceId||entry.date!==input.date||entry.ownerId!==ctx.userId)fail('FORBIDDEN');if(entry.kind!=='photo'||entry.version!==input.expectedVersion)fail('CONFLICT');}
   const time=now(),date=new Date(time+8*3600000).toISOString().slice(0,10),spaceKey=`space_${digest(input.spaceId)}`,dailyKey=`day_${digest([input.spaceId,date])}`;
   const environment=await tx.get('media_usage','environment')||{bytes:0},spaceUsage=await tx.get('media_usage',spaceKey)||{spaceId:input.spaceId,bytes:0},daily=await tx.get('media_usage',dailyKey)||{spaceId:input.spaceId,date,attempts:0};
   if(![environment.bytes,spaceUsage.bytes,daily.attempts].every(v=>Number.isSafeInteger(v)&&v>=0))fail('CONFLICT');
   if(environment.bytes+input.bytes>policy.environmentBytes||spaceUsage.bytes+input.bytes>policy.spaceBytes||daily.attempts>=policy.dailyAttempts)fail('PHOTO_LIMIT');
   const row={id,spaceId:input.spaceId,ownerId:ctx.userId,date:input.date,bytes:input.bytes,sha256:input.sha256,payloadHash:hash,cloudPath:`diary-media/${id}.jpg`,fileID:'',uploadState:'reserved',binding:'unbound',photoStatus:'pending',entryId:'',replaceId:input.entryId||'',expectedVersion:input.expectedVersion||0,spaceUsageKey:spaceKey,createdAt:time};
   await tx.set('media_files',id,row);await tx.set('media_usage','environment',{...environment,bytes:environment.bytes+input.bytes});await tx.set('media_usage',spaceKey,{...spaceUsage,bytes:spaceUsage.bytes+input.bytes});await tx.set('media_usage',dailyKey,{...daily,attempts:daily.attempts+1});
   await tx.set('spaces',space.id,{...space,revision:space.revision+1});return state(row);
  });
  if(action==='retry')return repo.runTransaction(async tx=>{
   const media=await owned(tx,ctx,input),row=await tx.get('diary_entries',input.entryId);
   if(!row||row.ownerId!==ctx.userId||row.spaceId!==input.spaceId||row.kind!=='photo'||row.mediaId!==media.id||media.entryId!==row.id||media.binding!=='bound'||row.version!==input.expectedVersion)fail('CONFLICT');
   const id=`media_${digest([ctx.userId,action,requestId])}`,hash=digest(Object.keys(input).sort().map(k=>[k,input[k]])),old=await tx.get('operations',id);
   if(old){if(old.spaceId!==input.spaceId||old.payloadHash!==hash)fail('CONFLICT');return old.result;}
   if(!canRetryReview(row,ctx,media)||retryVersion(media)!==input.expectedRetryVersion)fail('CONFLICT');
   if(!await setStatus(tx,media,'pending',now()))fail('CONFLICT');
   const queued={...media,reviewState:'queued',photoStatus:'pending'};
   await tx.set('media_files',media.id,queued);
   const result={item:publicPhoto({...row,photoStatus:'pending'},ctx,queued)};
   await tx.set('operations',id,{spaceId:input.spaceId,mediaId:media.id,payloadHash:hash,result,createdAt:now()});return result;
  });
  if(action==='status')return repo.runTransaction(async tx=>state(await owned(tx,ctx,input)));
  if(action==='cancel')return repo.runTransaction(async tx=>{const row=await owned(tx,ctx,input);if(row.binding==='bound')fail('CONFLICT');if(row.binding!=='deleted')await tx.set('media_files',row.id,{...row,binding:'detached',detachedAt:now()});return {cancelled:true};});
  if(action==='upload'){
   // Authenticate before parsing bytes, and persist intent before any external write.
   const initial=await repo.runTransaction(tx=>owned(tx,ctx,input));
   const image=inspectJpeg(input.imageBase64);if(image.bytes!==initial.bytes||image.sha256!==initial.sha256)fail('INVALID_INPUT');
   const token=crypto.randomBytes(16).toString('hex');
   const claim=await repo.runTransaction(async tx=>{const row=await owned(tx,ctx,input);if(row.binding==='deleted'||row.binding==='detached')fail('CONFLICT');if(row.uploadState==='uploaded')return null;if(row.uploadState!=='reserved')fail('PHOTO_UNCERTAIN');await tx.set('media_files',row.id,{...row,uploadState:'uploading',uploadToken:token});return row;});
   if(!claim)return state(await repo.runTransaction(tx=>owned(tx,ctx,input)));
   let fileID;
   try{fileID=await storage.upload(claim.cloudPath,image.buffer);const bytes=await storage.read(fileID);if(!Buffer.isBuffer(bytes)||!bytes.equals(image.buffer))throw Error('CONTENT_MISMATCH');}
   catch(_){await repo.runTransaction(async tx=>{const row=await tx.get('media_files',claim.id);if(row?.uploadToken===token&&row.uploadState==='uploading')await tx.set('media_files',row.id,{...row,fileID:fileID||'',uploadState:'unknown'});});fail('PHOTO_UNCERTAIN');}
   // Record the known object even if the user left while storage was in flight.
   await repo.runTransaction(async tx=>{const row=await tx.get('media_files',claim.id);if(!row||row.uploadToken!==token||row.uploadState!=='uploading')fail('CONFLICT');await tx.set('media_files',row.id,{...row,fileID,uploadState:'uploaded'});});
   return repo.runTransaction(async tx=>state(await owned(tx,ctx,input)));
  }
  if(action==='commit')return repo.runTransaction(async tx=>{
   const {space,user}=await member(tx,ctx,input.spaceId),media=await owned(tx,ctx,input),time=now();
   if(media.binding==='bound'){const row=await tx.get('diary_entries',media.entryId);if(!row||row.mediaId!==media.id)fail('CONFLICT');return {item:publicPhoto(row,ctx,media)};}
   if(media.binding!=='unbound'||media.uploadState!=='uploaded'||!media.fileID)fail('CONFLICT');
   const id=dayId(input.spaceId,media.date),day=await tx.get('diaries',id)||{id,spaceId:space.id,date:media.date,firstId:'',lastId:'',entryCount:0,authors:{},revision:0,createdBy:ctx.userId,createdAt:time};
   day.displayableCount=day.displayableCount??day.entryCount;let row;
   if(media.replaceId){
    row=await tx.get('diary_entries',media.replaceId);if(!row||row.ownerId!==ctx.userId||row.spaceId!==space.id||row.date!==media.date)fail('FORBIDDEN');if(row.kind!=='photo'||row.version!==media.expectedVersion)fail('CONFLICT');
    await detach(tx,row,time);if(row.photoStatus==='approved')day.displayableCount--;row={...row,mediaId:media.id,photoStatus:'pending',version:row.version+1,updatedAt:time};
   }else{
    row={id:crypto.randomBytes(16).toString('hex'),spaceId:space.id,date:media.date,ownerId:ctx.userId,authorPublicId:user.publicId,authorName:user.displayName,authorAvatarKey:['cat','dog'].includes(user.avatarKey)?user.avatarKey:'cat',kind:'photo',mediaId:media.id,photoStatus:'pending',prevId:day.lastId,nextId:'',version:1,createdAt:time,updatedAt:time};
    if(day.lastId){const prior=await tx.get('diary_entries',day.lastId);if(!prior||prior.spaceId!==space.id||prior.date!==media.date||prior.nextId)fail('CONFLICT');await tx.set('diary_entries',prior.id,{...prior,nextId:row.id});}else day.firstId=row.id;
    day.lastId=row.id;day.entryCount++;const author=day.authors[user.publicId]||{name:user.displayName,count:0};day.authors[user.publicId]={...author,count:author.count+1};
   }
   await tx.set('diary_entries',row.id,row);await tx.set('diaries',id,{...day,revision:day.revision+1,updatedAt:time});await tx.set('spaces',space.id,{...space,revision:space.revision+1});await tx.set('media_files',media.id,{...media,binding:'bound',entryId:row.id,photoStatus:'pending',reviewState:'queued'});return {item:publicPhoto(row,ctx,media)};
  });
  if(action==='read'){
   const row=await repo.runTransaction(tx=>current(tx,ctx,input)),bytes=await storage.read(row.fileID);
   if(!Buffer.isBuffer(bytes)||bytes.length!==row.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==row.sha256)fail('PHOTO_NOT_READY');
   await repo.runTransaction(async tx=>{const latest=await current(tx,ctx,input);if(latest.fileID!==row.fileID||latest.sha256!==row.sha256)fail('FORBIDDEN');});
   return {mediaId:row.id,imageBase64:bytes.toString('base64')};
  }
  fail('INVALID_INPUT');
 }};
}
module.exports={createMediaService,validateMedia,mediaActions};
