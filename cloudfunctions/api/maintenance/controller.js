const {randomBytes}=require('node:crypto');
const {validId}=require('../media/repository');
const {validTime}=require('./repository');
const LEASE_MS=60000;
const COUNTERS={cleanup:['scanned','removed','purged','skipped','failed'],media:['scanned','submitted','expired','collected','skipped','failed']};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const validToken=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\s/]/.test(value);
function validCursor(name,value) {
  if(value===null)return true;
  if(name==='media')return validId(value);
  return object(value)&&Object.keys(value).length===2&&validId(value.id)&&validTime(value.purgeAfter);
}
function validState(name,state) {
  return object(state)&&Object.keys(state).every(key=>['cursor','leaseToken','leaseUntil','_id'].includes(key))
    &&(!Object.hasOwn(state,'_id')||state._id===name)&&validCursor(name,state.cursor)&&validTime(state.leaseUntil)
    &&(state.leaseToken===null?state.leaseUntil===0:validToken(state.leaseToken)&&state.leaseUntil>0);
}
function createMaintenanceController({repo,jobs,now=Date.now,token=()=>randomBytes(24).toString('hex')}) {
  const failure=error=>({status:'failed',error});
  const released=cursor=>({cursor,leaseToken:null,leaseUntil:0});
  async function release(name,leaseToken) {
    await repo.runTransaction(async tx=>{
      const state=await tx.get('maintenance_jobs',name);
      if(!validState(name,state))throw Error('Invalid state');
      if(state.leaseToken===leaseToken)await tx.set('maintenance_jobs',name,released(state.cursor));
    });
  }
  return {async runBatch(input) {
    if(!object(input)||Object.keys(input).length!==1||!Object.hasOwn(input,'name')||!['cleanup','media'].includes(input.name))return failure('MAINTENANCE_INVALID_INPUT');
    const name=input.name;
    let time;
    try {time=now();}catch(_){return failure('MAINTENANCE_INVALID_INPUT');}
    if(!validTime(time)||!validTime(time+LEASE_MS))return failure('MAINTENANCE_INVALID_INPUT');
    let leaseToken,claim;
    try {
      leaseToken=token();
      if(!validToken(leaseToken)||typeof jobs?.[name]?.runBatch!=='function')throw Error('Invalid dependencies');
      claim=await repo.runTransaction(async tx=>{
        const found=await tx.get('maintenance_jobs',name);
        const state=found===null?released(null):found;
        if(!validState(name,state))throw Error('Invalid state');
        if(state.leaseToken!==null&&state.leaseUntil>time)return null;
        await tx.set('maintenance_jobs',name,{cursor:state.cursor,leaseToken,leaseUntil:time+LEASE_MS});
        return {cursor:state.cursor};
      });
    } catch(_) {return failure('MAINTENANCE_STATE_FAILED');}
    if(claim===null)return {status:'skipped'};
    let result,counts;
    try {
      result=await jobs[name].runBatch({after:claim.cursor});
      if(!object(result)||!validCursor(name,result.nextCursor))throw Error('Invalid batch');
      counts={};
      for(const key of COUNTERS[name]) {
        if(!Number.isSafeInteger(result[key])||result[key]<0)throw Error('Invalid count');
        counts[key]=result[key];
      }
    } catch(_) {
      try {await release(name,leaseToken);}catch(_){return failure('MAINTENANCE_STATE_FAILED');}
      return failure('MAINTENANCE_BATCH_FAILED');
    }
    try {
      const committed=await repo.runTransaction(async tx=>{
        const state=await tx.get('maintenance_jobs',name),time=now();
        if(!validState(name,state)||!validTime(time))throw Error('Invalid state');
        if(state.leaseToken!==leaseToken||state.leaseUntil<=time)return false;
        await tx.set('maintenance_jobs',name,released(result.nextCursor));
        return true;
      });
      return committed?{status:'completed',...counts}:failure('MAINTENANCE_LEASE_LOST');
    } catch(_) {return failure('MAINTENANCE_STATE_FAILED');}
  }};
}
module.exports={createMaintenanceController};
