const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {requestId:validRequestId}=require('../lib/validate');
const {validateActivity}=require('../lib/activity-validate');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tables={category:'categories',collection:'collections',event:'events',todo:'todos'};
const fields={todo:['text','date','completed'],category:['name','order'],collection:['title','categoryId','note','addressText','referenceUrl','cover'],event:['title','note','date','collectionId','category','icon','addressText','referenceUrl']};
const publicItem=(kind,row)=>({id:row.id||row._id,spaceId:row.spaceId,version:row.version,...Object.fromEntries(fields[kind].filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),...(kind==='category'?{count:row.count||0}:{})});
function createActivityService({repo,now=Date.now,moderateText}) {
  async function member(tx,ctx,id) {
    if(!ctx||typeof ctx.userId!=='string'||!ctx.userId)fail('UNAUTHENTICATED');
    const user=await tx.get('users',ctx.userId),space=await tx.get('spaces',id);
    if(!user||user.currentSpaceId!==id||!space||space.state!=='open'||!space.members.includes(ctx.userId))fail('FORBIDDEN');
    return space;
  }
  async function row(tx,kind,id,spaceId) {
    const value=await tx.get(tables[kind],id);
    if(!value||value.spaceId!==spaceId)fail('FORBIDDEN');
    return {...value,id};
  }
  async function eventDetails(tx, value, spaceId) {
    if (typeof value.addressText === 'string' && typeof value.referenceUrl === 'string') return value;
    const source = value.collectionId ? await tx.get('collections', value.collectionId) : null;
    if (source && source.spaceId !== spaceId) fail('FORBIDDEN');
    return { ...value, addressText: value.addressText ?? source?.addressText ?? '', referenceUrl: value.referenceUrl ?? source?.referenceUrl ?? '' };
  }
  async function replay(tx,opId,hash,spaceId) {
    const op=await tx.get('operations',opId);if(!op)return null;
    if(op.spaceId!==spaceId||op.payloadHash!==hash)fail('CONFLICT');
    if(op.errorCode)fail(op.errorCode);
    const value=await tx.get(tables[op.kind],op.itemId);
    if(op.deleted){if(value)fail('CONFLICT');return {deleted:true};}
    if(!value||value.spaceId!==spaceId)fail('CONFLICT');
    return {item:publicItem(op.kind,{...value,id:op.itemId})};
  }
  async function list(kind,ctx,input) {
    let after=null;
    if(input.cursor) {
      try {
        after=JSON.parse(Buffer.from(input.cursor,'base64url').toString());
        if(Buffer.from(JSON.stringify(after)).toString('base64url')!==input.cursor || Object.keys(after).sort().join(',')!==((kind==='event'||kind==='todo')?'date,id,kind,month,revision,spaceId':'id,kind,month,revision,spaceId') || after.kind!==kind||after.spaceId!==input.spaceId||after.month!==(input.month||'')||!Number.isSafeInteger(after.revision)||after.revision<1||typeof after.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(after.id))fail('INVALID_INPUT');
      } catch(_){fail('INVALID_INPUT');}
    }
    const space=await repo.runTransaction(tx=>member(tx,ctx,input.spaceId));
    if(after && (kind==='event'||kind==='todo') && (!require('../domain/date').validDate(after.date) || !after.date.startsWith(input.month+'-')))fail('INVALID_INPUT');
    if(after&&after.revision!==space.revision)fail('CONFLICT');
    const rows=await repo.listActivity(kind,input.spaceId,after?((kind==='event'||kind==='todo')?{date:after.date,id:after.id}:after.id):null,21,input.month);
    await repo.runTransaction(async tx=>{if((await member(tx,ctx,input.spaceId)).revision!==space.revision)fail('CONFLICT');});
    const items=rows.slice(0,20).map(r=>publicItem(kind,r));
    return {items,nextCursor:rows.length>20?Buffer.from(JSON.stringify({kind,spaceId:space.id,revision:space.revision,month:input.month||'',id:items.at(-1).id,...((kind==='event'||kind==='todo')?{date:items.at(-1).date}:{})})).toString('base64url'):null};
  }
  async function mutate(action,ctx,input,requestId) {
    if(!validRequestId(requestId))fail('INVALID_INPUT');
    const [source,verb]=action.split('.'),kind=verb==='schedule'?'event':source;
    const hash=digest(Object.keys(input).sort().map(k=>[k,input[k]]));let opId;
    const cached=await repo.runTransaction(async tx=>{await member(tx,ctx,input.spaceId);opId=`activity_${digest([ctx.userId,action,requestId])}`;return replay(tx,opId,hash,input.spaceId);});
    if(cached)return cached;
    if(verb==='save') {
      let accepted,errorCode;
      try{accepted=await moderateText(ctx,['name','title','note','addressText','referenceUrl','text'].filter(k=>Object.hasOwn(input,k)).map(k=>input[k]).join('\n'));if(accepted!==true)errorCode='CONTENT_REJECTED';}
      catch(error){errorCode=error?.code==='CONTENT_REJECTED'?'CONTENT_REJECTED':'MODERATION_UNAVAILABLE';}
      if(errorCode) {
        // A definitive rejection must also stop an earlier same-request invocation
        // still waiting on moderation. Whichever outcome commits first is replayed.
        const outcome=await repo.runTransaction(async tx=>{
          await member(tx,ctx,input.spaceId);
          const cached=await replay(tx,opId,hash,input.spaceId);if(cached)return cached;
          const time=now();
          await tx.set('operations',opId,{spaceId:input.spaceId,payloadHash:hash,errorCode,createdAt:time,expiresAt:time+7*86400000});
          return null;
        });
        if(outcome)return outcome;
        fail(errorCode);
      }
    }
    return repo.runTransaction(async tx=>{
      const space=await member(tx,ctx,input.spaceId),time=now();
      const cached=await replay(tx,opId,hash,input.spaceId);if(cached)return cached;
      const existing=input.id?await row(tx,source,input.id,space.id):null;
      if(source==='todo' && existing && existing.date!==input.date)fail('INVALID_INPUT');
      if(existing&&existing.version!==input.expectedVersion)fail('CONFLICT');
      const id=verb==='schedule'||!input.id?crypto.randomBytes(16).toString('hex'):input.id;
      let value;
      if(source==='todo' && verb!=='delete') {
        value={id,spaceId:space.id,date:input.date,text:verb==='complete'?existing.text:input.text,completed:input.completed};
      } else if(source==='category') {
        // Spaces created before cloud collections only contain these two categories.
        const names={...(space.categoryNames||{[digest('美食')]:`${space.id}_0`,[digest('旅游')]:`${space.id}_1`})};
        const nameKey=verb==='save'?digest(input.name):'';
        if(verb==='delete') {
          if(existing.count)fail('CATEGORY_NOT_EMPTY');
          delete names[digest(existing.name)];
        } else {
          if(Object.hasOwn(names,nameKey)&&names[nameKey]!==id)fail('DUPLICATE_CATEGORY');
          if(existing)delete names[digest(existing.name)];names[nameKey]=id;
          value={id,spaceId:space.id,name:input.name,order:existing?existing.order:time,count:existing?.count||0};
        }
        space.categoryNames=names;
      } else if(source==='collection'&&verb==='schedule') {
        const category=await row(tx,'category',existing.categoryId,space.id);
        value={id,spaceId:space.id,title:existing.title,note:existing.note,date:input.date,collectionId:existing.id,category:category.name,icon:existing.cover,addressText:existing.addressText||'',referenceUrl:existing.referenceUrl||''};
      } else if(source==='collection') {
        const nextCategory=verb==='save'?await row(tx,'category',input.categoryId,space.id):null;
        const oldCategory=existing?await row(tx,'category',existing.categoryId,space.id):null;
        if(oldCategory&&(!nextCategory||oldCategory.id!==nextCategory.id)) {
          if(!Number.isSafeInteger(oldCategory.count)||oldCategory.count<1)fail('INTERNAL');
          await tx.set('categories',oldCategory.id,{...oldCategory,count:oldCategory.count-1,updatedAt:time});
        }
        if(nextCategory&&(!oldCategory||oldCategory.id!==nextCategory.id))await tx.set('categories',nextCategory.id,{...nextCategory,count:(nextCategory.count||0)+1,updatedAt:time});
        if(verb==='save')value={id,spaceId:space.id,...Object.fromEntries(fields.collection.map(k=>[k,input[k]]))};
      } else if(verb==='save') {
        const details=existing?await eventDetails(tx,existing,space.id):{addressText:'',referenceUrl:''};
        value={id,spaceId:space.id,date:input.date,title:input.title,note:input.note,addressText:details.addressText,referenceUrl:details.referenceUrl,...(existing?{collectionId:existing.collectionId||'',category:existing.category,icon:existing.icon}:{collectionId:'',category:'日常',icon:'couple'})};
      }
      let result;
      if(verb==='delete'){await tx.remove(tables[kind],id);result={deleted:true};}
      else {
        value={...value,version:verb==='schedule'?1:(existing?.version||0)+1,createdAt:verb==='schedule'?time:(existing?.createdAt||time),updatedAt:time};
        await tx.set(tables[kind],id,value);result={item:publicItem(kind,value)};
      }
      await tx.set('spaces',space.id,{...space,revision:space.revision+1,updatedAt:time});
      await tx.set('operations',opId,{spaceId:space.id,payloadHash:hash,kind,itemId:id,deleted:verb==='delete',createdAt:time,expiresAt:time+7*86400000});
      return result;
    });
  }
  return {async execute(action,ctx,input,requestId) {
    validateActivity(action,input);const [kind,verb]=action.split('.');
    if(verb==='list')return list(kind,ctx,input);
    if(verb==='get')return repo.runTransaction(async tx=>{await member(tx,ctx,input.spaceId);const value=await tx.get(tables[kind],input.id);if(value&&value.spaceId!==input.spaceId)fail('FORBIDDEN');return {item:value?publicItem(kind,{...(kind==='event'?await eventDetails(tx,value,input.spaceId):value),id:input.id}):null};});
    return mutate(action,ctx,input,requestId);
  }};
}
module.exports={createActivityService};
