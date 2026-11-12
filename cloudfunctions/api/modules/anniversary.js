const crypto=require('crypto');
const {fail}=require('../lib/errors');
const {validateAnniversary,requestId:validRequestId}=require('../lib/validate');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const publicItem=row=>Object.fromEntries(['id','spaceId','name','date','note','cover','tone','order','version'].map(k=>[k,row[k]]));
function createAnniversaryService({repo,now=Date.now,moderateText}) {
  async function member(tx,ctx,spaceId) {
    if (!ctx || typeof ctx.userId!=='string' || !ctx.userId) fail('UNAUTHENTICATED');
    const user=await tx.get('users',ctx.userId),space=await tx.get('spaces',spaceId);
    if (!user || user.currentSpaceId!==spaceId || !space || space.state!=='open' || !space.members.includes(ctx.userId)) fail('FORBIDDEN');
    return space;
  }
  function cursor(value,spaceId) {
    if (value===undefined) return null;
    try {
      const decoded=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
      if (Buffer.from(JSON.stringify(decoded)).toString('base64url')!==value || Object.keys(decoded).sort().join(',')!=='id,order,revision,spaceId' || decoded.spaceId!==spaceId || !Number.isSafeInteger(decoded.revision) || decoded.revision<1 || !Number.isSafeInteger(decoded.order) || decoded.order<0 || typeof decoded.id!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(decoded.id)) fail('INVALID_INPUT');
      return decoded;
    } catch (_) { fail('INVALID_INPUT'); }
  }
  async function replay(tx,action,input,opId,payloadHash) {
    const op=await tx.get('operations',opId);
    if(!op) return null;
    if(op.payloadHash!==payloadHash || op.spaceId!==input.spaceId) fail('CONFLICT');
    const row=await tx.get('anniversaries',op.itemId);
    if(action==='delete') { if(row) fail('CONFLICT'); return {deleted:true}; }
    if(!row || row.spaceId!==input.spaceId) fail('CONFLICT');
    // Resolve a lost response to the current identity, including partner edits.
    return {item:publicItem(row)};
  }
  async function mutate(action,ctx,input,requestId) {
    validateAnniversary(action,input);
    if (!validRequestId(requestId)) fail('INVALID_INPUT');
    const payloadHash=digest(Object.keys(input).sort().map(k=>[k,input[k]]));
    let opId;
    // Authorize before reading replay state or sending text to moderation.
    const cached=await repo.runTransaction(async tx=>{
      await member(tx,ctx,input.spaceId);
      opId=`anniversary_${digest([ctx.userId,action,requestId])}`;
      return replay(tx,action,input,opId,payloadHash);
    });
    if(cached) return cached;
    if (action==='save') {
      let accepted;
      try { accepted=await moderateText(ctx,`${input.name}\n${input.note}`); }
      catch(error) { fail(error && error.code==='CONTENT_REJECTED'?'CONTENT_REJECTED':'MODERATION_UNAVAILABLE'); }
      if (accepted!==true) fail('CONTENT_REJECTED');
    }
    return repo.runTransaction(async tx=>{
      const space=await member(tx,ctx,input.spaceId),time=now();
      const cached=await replay(tx,action,input,opId,payloadHash);
      if(cached) return cached;
      const id=input.id || crypto.randomBytes(16).toString('hex');
      const existing=input.id ? await tx.get('anniversaries',id) : null;
      if(input.id && (!existing || existing.spaceId!==space.id)) fail('FORBIDDEN');
      if(existing && existing.version!==input.expectedVersion) fail('CONFLICT');
      let result,version;
      if(action==='delete') {
        version=existing.version;
        await tx.remove('anniversaries',id); result={deleted:true};
      } else {
        version=existing ? existing.version+1 : 1;
        const row={id,spaceId:space.id,...Object.fromEntries(['name','date','note','cover','tone','order'].map(k=>[k,input[k]])),version,createdAt:existing?existing.createdAt:time,updatedAt:time};
        await tx.set('anniversaries',id,row); result={item:publicItem(row)};
      }
      // Same conflict point as membership changes, including space.leave.
      await tx.set('spaces',space.id,{...space,revision:space.revision+1,updatedAt:time});
      await tx.set('operations',opId,{spaceId:space.id,payloadHash,itemId:id,version,createdAt:time,expiresAt:time+7*86400000});
      return result;
    });
  }
  return {
    async list(ctx,input) {
      validateAnniversary('list',input);
      const after=cursor(input.cursor,input.spaceId);
      const initial=await repo.runTransaction(tx=>member(tx,ctx,input.spaceId));
      if(after && after.revision!==initial.revision) fail('CONFLICT');
      const rows=await repo.listAnniversaries(input.spaceId,after?{order:after.order,id:after.id}:null,21);
      await repo.runTransaction(async tx=>{
        const current=await member(tx,ctx,input.spaceId);
        if(current.revision!==initial.revision) fail('CONFLICT');
      });
      const items=rows.slice(0,20).map(publicItem),last=items.at(-1);
      return {items,nextCursor:rows.length>20?Buffer.from(JSON.stringify({spaceId:input.spaceId,revision:initial.revision,order:last.order,id:last.id})).toString('base64url'):null};
    },
    save:(ctx,input,id)=>mutate('save',ctx,input,id),
    delete:(ctx,input,id)=>mutate('delete',ctx,input,id)
  };
}
module.exports={createAnniversaryService};
