const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
function createFakeRepository() {
  const rows = new Map(), versions = new Map(), listCalls=[];
  let conflicts = 0;
  return {
    rows, listCalls,
    async listActivity(kind,spaceId,after,limit,month) {
      const table={category:'categories',collection:'collections',event:'events',todo:'todos',diary:'diaries'}[kind];
      listCalls.push({kind,spaceId,after,limit,month});
      return copy([...rows].filter(([key,value])=>key.startsWith(`${table}/`) && value.spaceId===spaceId).map(([key,value])=>({...value,id:key.slice(table.length+1)})).filter(value=>(!after||((kind==='event'||kind==='todo'||kind==='diary')?(value.date>after.date||(value.date===after.date&&value.id>after.id)):value.id>after))&&(!month||value.date.startsWith(month+'-'))).sort((a,b)=>((kind==='event'||kind==='todo'||kind==='diary')&&a.date!==b.date)?(a.date<b.date?-1:1):(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,limit));
    },
    async listAnniversaries(spaceId,after,limit) {
      listCalls.push({spaceId,after,limit});
      return copy([...rows].filter(([k,v])=>k.startsWith('anniversaries/') && v.spaceId===spaceId).map(([,v])=>v).filter(v=>!after || v.order>after.order || (v.order===after.order && v.id>after.id)).sort((a,b)=>a.order-b.order || (a.id<b.id?-1:a.id>b.id?1:0)).slice(0,limit));
    },
    get conflicts() { return conflicts; },
    async runTransaction(fn) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const reads = new Map(), writes = new Map();
        const key = (c, id) => `${c}/${id}`;
        const tx = {
          async get(c, id) { const k = key(c,id); if (!reads.has(k)) reads.set(k, versions.get(k)||0); return copy(writes.has(k) ? writes.get(k) : rows.get(k)) || null; },
          async set(c,id,data) { const k=key(c,id); if (!reads.has(k)) reads.set(k,versions.get(k)||0); writes.set(k,copy(data)); },
          async update(c,id,patch) { await tx.set(c,id,{...await tx.get(c,id),...patch}); },
          async remove(c,id) { await tx.get(c,id); writes.set(key(c,id),null); }
        };
        const result = await fn(tx);
        if ([...reads].some(([k,v]) => (versions.get(k)||0)!==v)) { conflicts++; continue; }
        for (const [k,v] of writes) { if(v===null) rows.delete(k); else rows.set(k,copy(v)); versions.set(k,(versions.get(k)||0)+1); }
        return result;
      }
      throw new Error('test transaction contention exhausted');
    }
  };
}
module.exports = { createFakeRepository };
