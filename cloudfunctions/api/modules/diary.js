const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {requestId:validRequestId}=require('../lib/validate');
const {validateDiary}=require('../lib/diary-validate');
const {detach,publicPhoto}=require('../media/records');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const summary=day=>({id:day.id,spaceId:day.spaceId,date:day.date,entryCount:day.entryCount,contributors:Object.values(day.authors).filter(a=>a.count>0).map(a=>a.name).join(' · '),summary:day.entryCount?`记下了${day.entryCount}段共同日常。`:''});
const publicEntry=(row,ctx)=>row.kind==='photo'?publicPhoto(row,ctx):({id:row.id,spaceId:row.spaceId,date:row.date,authorId:row.authorPublicId,authorName:row.authorName,authorAvatarKey:row.authorAvatarKey,kind:row.kind,...(row.kind==='text'?{text:row.text}:{stickerKey:row.stickerKey}),version:row.version,canEdit:row.ownerId===ctx.userId});
function cursor(raw,keys){
  if(!raw)return null;
  try{const value=JSON.parse(Buffer.from(raw,'base64url').toString());if(encode(value)!==raw||Object.keys(value).sort().join(',')!==keys.sort().join(','))fail('INVALID_INPUT');return value;}catch(_){fail('INVALID_INPUT');}
}
function createDiaryService({repo,now=Date.now,moderateText}){
  async function member(tx,ctx,id){
    if(!ctx||typeof ctx.userId!=='string'||!ctx.userId)fail('UNAUTHENTICATED');
    const user=await tx.get('users',ctx.userId),space=await tx.get('spaces',id);
    if(!user||user.currentSpaceId!==id||!space||space.state!=='open'||!space.members.includes(ctx.userId))fail('FORBIDDEN');
    return {user,space};
  }
  async function entry(tx,id,spaceId,date,code='FORBIDDEN'){
    const row=await tx.get('diary_entries',id);if(!row)fail('CONFLICT');if(row.spaceId!==spaceId||row.date!==date)fail(code);return row;
  }
  async function replay(tx,ctx,opId,hash,input){
    const op=await tx.get('operations',opId);if(!op)return null;
    if(op.spaceId!==input.spaceId||op.payloadHash!==hash)fail('CONFLICT');if(op.errorCode)fail(op.errorCode);
    const row=await tx.get('diary_entries',op.entryId);
    if(op.deleted){if(row)fail('CONFLICT');return {deleted:true};}
    if(!row||row.spaceId!==input.spaceId||row.date!==input.date||row.ownerId!==ctx.userId)fail('CONFLICT');
    return {item:publicEntry(row,ctx)};
  }
  async function mutate(action,ctx,input,requestId){
    if(!validRequestId(requestId))fail('INVALID_INPUT');
    const hash=digest(Object.keys(input).sort().map(k=>[k,input[k]]));let opId;
    const cached=await repo.runTransaction(async tx=>{await member(tx,ctx,input.spaceId);opId=`diary_${digest([ctx.userId,action,requestId])}`;return replay(tx,ctx,opId,hash,input);});if(cached)return cached;
    if(action!=='delete'&&input.kind==='text'){
      let errorCode;try{if(await moderateText(ctx,input.text)!==true)errorCode='CONTENT_REJECTED';}catch(error){errorCode=error?.code==='CONTENT_REJECTED'?'CONTENT_REJECTED':'MODERATION_UNAVAILABLE';}
      if(errorCode){const outcome=await repo.runTransaction(async tx=>{await member(tx,ctx,input.spaceId);const done=await replay(tx,ctx,opId,hash,input);if(done)return done;const time=now();await tx.set('operations',opId,{spaceId:input.spaceId,payloadHash:hash,errorCode,createdAt:time,expiresAt:time+7*86400000});return null;});if(outcome)return outcome;fail(errorCode);}
    }
    return repo.runTransaction(async tx=>{
      const {user,space}=await member(tx,ctx,input.spaceId),time=now();const done=await replay(tx,ctx,opId,hash,input);if(done)return done;
      const dayId=digest([space.id,input.date]);
      const day=await tx.get('diaries',dayId)||{id:dayId,spaceId:space.id,date:input.date,firstId:'',lastId:'',entryCount:0,authors:{},revision:0,createdBy:ctx.userId,createdAt:time};
      let row,result;
      if(action==='add'){
        const anchor=input.beforeEntryId?await entry(tx,input.beforeEntryId,space.id,input.date,'CONFLICT'):null;
        const previous=anchor?.prevId||(!anchor?day.lastId:'');
        row={id:crypto.randomBytes(16).toString('hex'),spaceId:space.id,date:input.date,ownerId:ctx.userId,authorPublicId:user.publicId,authorName:user.displayName,authorAvatarKey:['cat','dog'].includes(user.avatarKey)?user.avatarKey:'cat',kind:input.kind,...(input.kind==='text'?{text:input.text}:{stickerKey:input.stickerKey}),prevId:previous,nextId:anchor?.id||'',version:1,createdAt:time,updatedAt:time};
        if(previous){const neighbor=await entry(tx,previous,space.id,input.date,'CONFLICT');if(neighbor.nextId!==(anchor?.id||''))fail('CONFLICT');await tx.set('diary_entries',previous,{...neighbor,nextId:row.id});}else day.firstId=row.id;
        if(anchor)await tx.set('diary_entries',anchor.id,{...anchor,prevId:row.id});else day.lastId=row.id;
        if(day.displayableCount!==undefined)day.displayableCount++;
        day.entryCount++;const author=day.authors[user.publicId]||{name:user.displayName,count:0};day.authors[user.publicId]={...author,count:author.count+1};
      }else{
        row=await entry(tx,input.id,space.id,input.date);
        if(row.ownerId!==ctx.userId)fail('FORBIDDEN');if(row.version!==input.expectedVersion)fail('CONFLICT');
        if(action==='delete'){
          if(row.kind==='photo')await detach(tx,row,time);
          if(day.displayableCount!==undefined&&(row.kind!=='photo'||row.photoStatus==='approved'))day.displayableCount--;
          if(row.prevId){const neighbor=await entry(tx,row.prevId,space.id,input.date,'CONFLICT');if(neighbor.nextId!==row.id)fail('CONFLICT');await tx.set('diary_entries',neighbor.id,{...neighbor,nextId:row.nextId});}else day.firstId=row.nextId;
          if(row.nextId){const neighbor=await entry(tx,row.nextId,space.id,input.date,'CONFLICT');if(neighbor.prevId!==row.id)fail('CONFLICT');await tx.set('diary_entries',neighbor.id,{...neighbor,prevId:row.prevId});}else day.lastId=row.prevId;
          day.entryCount--;const author=day.authors[row.authorPublicId];if(!author||author.count<1)fail('INTERNAL');day.authors[row.authorPublicId]={...author,count:author.count-1};
          await tx.remove('diary_entries',row.id);result={deleted:true};
        }else{
          if(input.kind!==row.kind)fail('INVALID_INPUT');row={...row,...(row.kind==='text'?{text:input.text}:{stickerKey:input.stickerKey}),version:row.version+1,updatedAt:time};
        }
      }
      if(!result){await tx.set('diary_entries',row.id,row);result={item:publicEntry(row,ctx)};}
      await tx.set('diaries',dayId,{...day,revision:day.revision+1,updatedAt:time});
      await tx.set('spaces',space.id,{...space,revision:space.revision+1,updatedAt:time});
      await tx.set('operations',opId,{spaceId:space.id,payloadHash:hash,entryId:row.id,deleted:action==='delete',createdAt:time,expiresAt:time+7*86400000});return result;
    });
  }
  return {async execute(full,ctx,input,requestId){
    const action=full.slice(6);validateDiary(action,input);
    if(action==='list'){
      const after=cursor(input.cursor,['spaceId','date','revision','nextId','previousId']);
      if(after&&(after.spaceId!==input.spaceId||after.date!==input.date||!Number.isSafeInteger(after.revision)||after.revision<1||typeof after.nextId!=='string'||typeof after.previousId!=='string'||!/^[a-f0-9]{32}$/.test(after.nextId)||!/^[a-f0-9]{32}$/.test(after.previousId)))fail('INVALID_INPUT');
      const snapshot=await repo.runTransaction(async tx=>{
        await member(tx,ctx,input.spaceId);const day=await tx.get('diaries',digest([input.spaceId,input.date]));
        if(!day){if(after)fail('CONFLICT');return {items:[],nextCursor:null,entryCount:0,revision:0};}
        if(after&&after.revision!==day.revision)fail('CONFLICT');
        let id=after?.nextId||day.firstId,previous=after?.previousId||'';const items=[],seen=new Set();
        if(after){const prior=await entry(tx,previous,input.spaceId,input.date,'CONFLICT');if(prior.nextId!==id)fail('CONFLICT');}
        while(id&&items.length<20){if(seen.has(id))fail('CONFLICT');seen.add(id);const row=await entry(tx,id,input.spaceId,input.date,'CONFLICT');if(row.prevId!==previous)fail('CONFLICT');items.push(row.kind==='photo'?publicPhoto(row,ctx,await tx.get('media_files',row.mediaId)):publicEntry(row,ctx));previous=id;id=row.nextId;}
        return {items,nextCursor:id?encode({spaceId:input.spaceId,date:input.date,revision:day.revision,nextId:id,previousId:previous}):null,entryCount:day.entryCount,revision:day.revision};
      });
      await repo.runTransaction(async tx=>{await member(tx,ctx,input.spaceId);const day=await tx.get('diaries',digest([input.spaceId,input.date]));if((day?.revision||0)!==snapshot.revision)fail('CONFLICT');});
      const {revision,...result}=snapshot;return result;
    }
    if(action==='month'){
      const after=cursor(input.cursor,['spaceId','month','revision','date','id']);
      if(after&&(after.spaceId!==input.spaceId||after.month!==input.month||!Number.isSafeInteger(after.revision)||after.revision<1||!require('../domain/date').validDate(after.date)||!after.date.startsWith(input.month+'-')||typeof after.id!=='string'||!/^[a-f0-9]{64}$/.test(after.id)))fail('INVALID_INPUT');
      const {space}=await repo.runTransaction(tx=>member(tx,ctx,input.spaceId));if(after&&after.revision!==space.revision)fail('CONFLICT');
      const rows=await repo.listActivity('diary',input.spaceId,after?{date:after.date,id:after.id}:null,21,input.month);
      await repo.runTransaction(async tx=>{if((await member(tx,ctx,input.spaceId)).space.revision!==space.revision)fail('CONFLICT');});
      const items=rows.slice(0,20).map(summary),last=items.at(-1);return {items,nextCursor:rows.length>20?encode({spaceId:input.spaceId,month:input.month,revision:space.revision,date:last.date,id:last.id}):null};
    }
    return mutate(action,ctx,input,requestId);
  }};
}
module.exports={createDiaryService};
