const test=require('node:test'),assert=require('node:assert/strict');
const {harness}=require('../anniversary/harness.cjs');
const {createFakeRepository}=require('../helpers/fake-repository.cjs');
const {createSpaceService}=require('../../cloudfunctions/api/modules/space');
const {createActivityService}=require('../../cloudfunctions/api/modules/activities');
const {createHandler}=require('../../cloudfunctions/api/handler');
test('collection form persists through real handler and response validation, then is listed after returning',async()=>{
 const repo=createFakeRepository();const service=createSpaceService({repo,tokenKey:'x'.repeat(32),moderateText:async()=>true});
 const ctx={userId:'a'};await service.create(ctx,{name:'测试空间',coverKey:'cat'},'create');
 const handler=createHandler({cloud:{getWXContext:()=>({OPENID:'a',APPID:'app'})},service,activityService:createActivityService({repo,moderateText:async()=>true}),env:{BUSINESS_ENABLED:'true',ALLOWED_APP_ID:'app'}});
 const h=harness();let returns=0;h.wx.navigateBack=()=>returns++;h.wx.setNavigationBarTitle=()=>{};h.wx.enableAlertBeforeUnload=()=>{};h.wx.disableAlertBeforeUnload=()=>{};
 h.wx.cloud.callFunction=async o=>({result:await handler(o.data)});
 const p=h.page('activity-edit');await p.onLoad({});p.onInput({currentTarget:{dataset:{field:'title'}},detail:{value:'一起看展'}});await p.onSave();
 assert.equal(p.data.error,'');assert.equal(returns,1);assert.ok(p.data.form.id);
 const list=await h.load('services/activities').listCollections(p.data.cloudSpaceId);assert.equal(list.length,1);assert.equal(list[0].title,'一起看展');
 assert.equal([...repo.rows.keys()].filter(k=>k.startsWith('collections/')).length,1);
});
