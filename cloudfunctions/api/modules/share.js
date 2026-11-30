const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {validDate}=require('../domain/date');
function validateShare(action,input){
  if(!['share.prepare','share.resolve'].includes(action)||!input||typeof input!=='object'||Array.isArray(input)||!['event','diary'].includes(input.kind))fail('INVALID_INPUT');
  const keys=['spaceId','kind',action==='share.prepare'&&input.kind==='diary'?'date':'id'];
  if(keys.some(key=>!Object.hasOwn(input,key))||Object.keys(input).some(key=>!keys.includes(key)))fail('INVALID_INPUT');
  for(const key of ['spaceId','id'])if(Object.hasOwn(input,key)&&(typeof input[key]!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(input[key])))fail('INVALID_INPUT');
  if(Object.hasOwn(input,'date')&&!validDate(input.date))fail('INVALID_INPUT');
}
function createShareService({repo}){
  async function read(tx,ctx,input){
    if(!ctx||typeof ctx.userId!=='string'||!ctx.userId)fail('UNAUTHENTICATED');
    const user=await tx.get('users',ctx.userId),space=await tx.get('spaces',input.spaceId);
    if(!user||user.currentSpaceId!==input.spaceId||!space||space.state!=='open'||!space.members.includes(ctx.userId))fail('FORBIDDEN');
    const id=input.date?crypto.createHash('sha256').update(JSON.stringify([input.spaceId,input.date])).digest('hex'):input.id;
    const row=await tx.get(input.kind==='event'?'events':'diaries',id);
    if(!row)fail('CONFLICT');if(row.spaceId!==input.spaceId)fail('FORBIDDEN');
    if(!validDate(row.date)||(input.kind==='diary'&&(!Number.isSafeInteger(row.entryCount)||row.entryCount<1)))fail('CONFLICT');
    return {row,space,id};
  }
  return {async execute(action,ctx,input){
    validateShare(action,input);
    const first=await repo.runTransaction(tx=>read(tx,ctx,input));
    const current=await repo.runTransaction(tx=>read(tx,ctx,input));
    if((input.kind==='event'?first.row.version:first.row.revision)!==(input.kind==='event'?current.row.version:current.row.revision))fail('CONFLICT');
    if(action==='share.resolve')return {spaceId:input.spaceId,kind:input.kind,targetId:current.id,date:current.row.date};
    return {spaceId:input.spaceId,kind:input.kind,targetId:current.id,canShare:input.kind==='event'||current.row.createdBy===ctx.userId&&(current.row.displayableCount??current.row.entryCount)>0,coverKey:['cat','couple','picnic','diary','house','flower','moon','stars','plant','clover','envelope'].includes(current.space.coverKey)?current.space.coverKey:'cat'};
  }};
}
module.exports={createShareService,validateShare};
