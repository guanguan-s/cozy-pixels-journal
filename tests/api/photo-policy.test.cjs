const test=require('node:test'),assert=require('node:assert/strict');
const {photoPolicy,resolvePhotoPolicy}=require('../../cloudfunctions/api/media/policy');
const ready={enabled:true,trustedPipelineReady:true,spaceBytes:1048576,environmentBytes:10485760,dailyAttempts:9};
test('photo release requires both explicit switches and complete positive integer quotas',()=>{
 assert.equal(resolvePhotoPolicy().enabled,false);
 assert.equal(photoPolicy.enabled,false);assert.equal(photoPolicy.trustedPipelineReady,false);
 for(const key of ['enabled','trustedPipelineReady'])for(const value of [undefined,false,'true',1])assert.equal(resolvePhotoPolicy({...ready,[key]:value}).enabled,false);
 for(const key of ['spaceBytes','environmentBytes','dailyAttempts'])for(const value of [undefined,0,-1,1.5,Number.MAX_SAFE_INTEGER+1,'9',Infinity])assert.equal(resolvePhotoPolicy({...ready,[key]:value}).enabled,false);
 assert.deepEqual(resolvePhotoPolicy(ready),{enabled:true,spaceBytes:1048576,environmentBytes:10485760,dailyAttempts:9});
});
test('disabled and malformed configuration fails closed without propagating extra fields',()=>{
 for(const value of [null,undefined,[],true,'true',{}, {...ready,trustedPipelineReady:false,PHOTOS_ENABLED:'true'}])assert.deepEqual(resolvePhotoPolicy(value),{enabled:false});
 const result=resolvePhotoPolicy({...ready,secret:'not-returned'});assert.equal('secret' in result,false);
 result.enabled=false;assert.equal(resolvePhotoPolicy(ready).enabled,true);
});
test('production entry ignores environment photo switches while text and sticker diary remain usable',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
 const {createFakeRepository}=require('../helpers/fake-repository.cjs');
 const repo=createFakeRepository(),filename=require.resolve('../../cloudfunctions/api/index');
 const localRequire=createRequire(filename);let storageCalls=0;
 const cloud={init(){},DYNAMIC_CURRENT_ENV:'test',database:()=>({}),getWXContext:()=>({OPENID:'owner',APPID:'app'}),openapi:{security:{msgSecCheck:async()=>({errCode:0,result:{suggest:'pass'},traceId:'text-trace'})}},uploadFile:async()=>{storageCalls++;throw Error('unexpected upload');}};
 const target={exports:{}};
 vm.runInNewContext(fs.readFileSync(filename,'utf8'),{exports:target.exports,require:name=>name==='wx-server-sdk'?cloud:name==='./lib/repository'?{createRepository:()=>repo}:localRequire(name),process:{env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app',INVITE_TOKEN_KEY:'x'.repeat(32),PHOTOS_ENABLED:'true',PHOTO_PLATFORM_READY:'true'}}},{filename});
 const call=(action,payload,requestId)=>target.exports.main({action,payload,requestId});
 const created=await call('space.create',{name:'文字验收',coverKey:'cat'},'create');assert.equal(created.ok,true);
 const spaceId=created.data.space.id,date='2026-11-10';
 for(const [requestId,payload] of [['text',{kind:'text',text:'照片关闭仍能写日记'}],['sticker',{kind:'sticker',stickerKey:'cat'}]])assert.equal((await call('diary.add',{spaceId,date,...payload},requestId)).ok,true);
 const disabled=await call('media.prepare',{spaceId,date,bytes:1,sha256:'a'.repeat(64)},'photo');assert.equal(disabled.error.code,'PHOTOS_DISABLED');
 assert.equal((await call('diary.list',{spaceId,date},'list')).data.entryCount,2);
 assert.equal(storageCalls,0);assert.equal([...repo.rows.keys()].some(key=>key.startsWith('media_files/')),false);
});
