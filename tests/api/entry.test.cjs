const test=require('node:test'),assert=require('node:assert/strict');
const {createHandler}=require('../../cloudfunctions/api/handler');
const {createRepository}=require('../../cloudfunctions/api/lib/repository');
const {createModerateText}=require('../../cloudfunctions/api/lib/moderation');
test('entry disables business by default, trusts WX context and rejects unknown route/fields',async()=>{
 let calls=0;const service={getSession:async()=>{calls++;return {user:{id:'opaque'},currentSpace:null};},create:async()=>{throw new Error('secret token openid');}};
 const context={OPENID:'trusted',APPID:'app'};
 const make=env=>createHandler({cloud:{getWXContext:()=>context},service,env});
 const request={action:'session.get',payload:{},requestId:'r1'};
 assert.equal((await make({ALLOWED_APP_ID:'app'})(request)).error.code,'BUSINESS_DISABLED');
 const main=make({BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'});
 assert.equal((await main(request)).ok,true); assert.equal(calls,1);
 for(const req of [{...request,userId:'evil'},{...request,payload:{openid:'evil'}},{...request,action:'__proto__'}]) assert.equal((await main(req)).error.code,'INVALID_INPUT');
 context.APPID='foreign';assert.equal((await main(request)).error.code,'UNAUTHENTICATED');context.APPID='app';
 const r=await main({action:'space.create',payload:{name:'hi',coverKey:'couple'},requestId:'r'});assert.equal(r.error.code,'INTERNAL');assert.equal(JSON.stringify(r).includes('secret'),false);
 const badId=await main({...request,requestId:'secret/token'});assert.equal(badId.requestId,'');
});
test('SDK adapter uses object/null get, wrapped data writes and strips readonly _id; infrastructure errors propagate',async()=>{
 const writes=[];let failure=false;
 const source={collection:c=>({doc:id=>({get:async()=>{if(failure)throw new Error('network');return {data:id==='missing'?null:{_id:id,value:3}};},set:async o=>writes.push(o),update:async o=>writes.push(o),remove:async()=>{}})})};
 const repo=createRepository({...source,runTransaction:async fn=>fn(source)});
 const value=await repo.runTransaction(async tx=>{assert.equal(await tx.get('users','missing'),null);const doc=await tx.get('users','x');await tx.set('users','x',doc);await tx.update('users','x',{_id:'x',value:4});return 8;});
 assert.equal(value,8);assert.deepEqual(writes,[{data:{value:3}},{data:{value:4}}]);failure=true;await assert.rejects(repo.runTransaction(tx=>tx.get('users','missing')),/network/);
});
test('moderation requires explicit success+pass, malformed and risky responses fail closed',async()=>{
 for(const response of [null,{}, {errCode:0,result:{suggest:'review'}},{errCode:0,result:{suggest:'pass'}},{errCode:1,result:{suggest:'pass'},traceId:'trace'}]) {
 const moderate=createModerateText({openapi:{security:{msgSecCheck:async()=>response}}});await assert.rejects(moderate({userId:'trusted'},'hello'));
 }
 let seen;const moderate=createModerateText({openapi:{security:{msgSecCheck:async i=>{seen=i;return {errCode:0,result:{suggest:'pass'},traceId:'trace'};}}}});
 assert.equal(await moderate({userId:'trusted'},'hello'),true);assert.deepEqual(seen,{openid:'trusted',content:'hello',version:2,scene:1});
});

test('platform userInfo and tcbContext metadata do not reject session or override trusted identity',async()=>{
 const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
 const {createFakeRepository}=require('../helpers/fake-repository.cjs');
 const repo=createFakeRepository();
 const service=createSpaceService({repo,tokenKey:'test-only-secret-key-with-thirty-two-bytes',moderateText:async()=>true});
 const main=createHandler({cloud:{getWXContext:()=>({OPENID:'trusted',APPID:'app'})},service,env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'}});
 const request={action:'session.get',payload:{},requestId:'metadata',userInfo:{openId:'untrusted',appId:'foreign'},tcbContext:{OPENID:'untrusted',APPID:'foreign'}};
 const result=await main(request);
 assert.equal(result.ok,true);
 assert.equal(result.data.currentSpace,null);
 assert.ok(repo.rows.has('users/trusted'));
 assert.equal(repo.rows.has('users/untrusted'),false);
 assert.equal((await main({...request,userId:'untrusted'})).error.code,'INVALID_INPUT');
 assert.equal((await main({...request,payload:{userInfo:{openId:'untrusted'}}})).error.code,'INVALID_INPUT');
 const foreign=createHandler({cloud:{getWXContext:()=>({OPENID:'trusted',APPID:'foreign'})},service,env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'}});
 assert.equal((await foreign(request)).error.code,'UNAUTHENTICATED');
});

test('invalid input diagnostics distinguish envelope payload and service without exposing values',async()=>{
 const secret='private-value-must-not-appear';
 const service={getSession:async()=>{const e=new Error(secret);e.code='INVALID_INPUT';throw e;}};
 const main=createHandler({cloud:{getWXContext:()=>({OPENID:secret,APPID:'app'})},service,env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'}});
 const request={action:'session.get',payload:{},requestId:'diagnostic'};
 const extra=await main({...request,platformExtra:secret});
 assert.equal(extra.error.diagnostic.stage,'envelope');
 assert.equal(extra.error.diagnostic.revision,'entry-v2');
 assert.deepEqual(extra.error.diagnostic.unexpectedKeys,['platformExtra']);
 const payload=await main({...request,payload:{bad:secret}});
 assert.equal(payload.error.diagnostic.stage,'payload');
 const backend=await main(request);
 assert.equal(backend.error.diagnostic.stage,'service');
 assert.equal(JSON.stringify([extra,payload,backend]).includes(secret),false);
 const many=Object.fromEntries(Array.from({length:12},(_,i)=>['x'.repeat(50)+i,secret]));
 assert.equal((await main({...request,...many})).error.diagnostic.unexpectedKeys.length,8);
 assert.ok((await main({...request,...many})).error.diagnostic.unexpectedKeys.every(k=>k.length<=32));
});
