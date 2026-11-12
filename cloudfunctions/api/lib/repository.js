// wx-server-sdk 4.0.2: database({throwOnNotFound:false}); get -> {data: object|null}.
// Its active @cloudbase/database transaction/index.js preserves callback results
// and retries transaction conflicts only. Do not swallow infrastructure failures.
function createRepository(db) {
  function adapter(source) {
    const doc = (collection, id) => source.collection(collection).doc(id);
    const writable = data => { const { _id, ...value } = data; return value; };
    return {
      async get(collection,id) { const result = await doc(collection,id).get(); return result.data; },
      async set(collection,id,data) { await doc(collection,id).set({data:writable(data)}); },
      async update(collection,id,patch) { await doc(collection,id).update({data:writable(patch)}); },
      async remove(collection,id) { await doc(collection,id).remove(); }
    };
  }
  return {
    runTransaction: fn => db.runTransaction(tx => fn(adapter(tx))),
    async listActivity(kind,spaceId,after,limit,month) {
      const collection={category:'categories',collection:'collections',event:'events',todo:'todos',diary:'diaries'}[kind];
      if(!collection || !Number.isSafeInteger(limit) || limit<1 || limit>21) throw new Error('Invalid activity query');
      const conditions=[{spaceId}];
      if(after && kind!=='event' && kind!=='todo' && kind!=='diary')conditions.push({_id:db.command.gt(after)});
      if((kind==='event'||kind==='todo'||kind==='diary')) {
        if(typeof month!=='string' || !require('../domain/date').validDate(`${month}-01`)) throw new Error('Invalid event month');
        conditions.push({date:db.command.gte(`${month}-01`).and(db.command.lte(`${month}-31`))});
        if(after)conditions.push(db.command.or([{date:db.command.gt(after.date)},{date:after.date,_id:db.command.gt(after.id)}]));
      }
      let query=db.collection(collection).where(conditions.length===1?conditions[0]:db.command.and(conditions));
      if((kind==='event'||kind==='todo'||kind==='diary'))query=query.orderBy('date','asc');
      const result=await query.orderBy('_id','asc').limit(limit).get();
      if(!result || !Array.isArray(result.data) || result.data.length>limit)throw new Error('Invalid activity query result');
      return result.data.map(row=>({...row,id:row._id}));
    },
    async listAnniversaries(spaceId,after,limit) {
      if (!Number.isSafeInteger(limit) || limit<1 || limit>21) throw new Error('Invalid anniversary query limit');
      const command=db.command;
      const condition=after ? command.and([{spaceId},command.or([{order:command.gt(after.order)},{order:after.order,_id:command.gt(after.id)}])]) : {spaceId};
      const result=await db.collection('anniversaries').where(condition).orderBy('order','asc').orderBy('_id','asc').limit(limit).get();
      if (!result || !Array.isArray(result.data) || result.data.length>limit) throw new Error('Invalid anniversary query result');
      return result.data;
    }
  };
}
module.exports = { createRepository };
