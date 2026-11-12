const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const dates = require('../../miniprogram/utils/date.js');
function setup() {
  const app = {globalData:{previewStore:createPreviewStore('2026-10-30','preview'),eventDrafts:{},pendingCalendarDate:null}};
  const returns=[]; const links=[]; const modals=[]; let definition;
  const path = `${__dirname}/../../miniprogram/pages/event-edit/index.ts`;
  assert.ok(existsSync(path), 'calendar event editor must exist');
  const source=stripTypeScriptTypes(readFileSync(path,'utf8')).replace(/^import .*?;\s*$/gm,'');
  runInNewContext(source,{...dates,runtime:{mode:'preview'},Page:value=>{definition=value;},getApp:()=>app,wx:{
    navigateBack:options=>returns.push(options),navigateTo:options=>links.push(options),switchTab:options=>links.push(options),showModal:options=>modals.push(options),
    hideShareMenu(){},showShareMenu(){},showToast(){},enableAlertBeforeUnload(){},disableAlertBeforeUnload(){},setNavigationBarTitle(){},
  }});
  const open=(query={date:'2026-11-03'})=>{
    const page={data:JSON.parse(JSON.stringify(definition.data)),setData(values){for(const [key,value] of Object.entries(values)){const keys=key.split('.');let target=this.data;while(keys.length>1) target=target[keys.shift()];target[keys[0]]=value;}}};
    for(const [key,value]of Object.entries(definition))if(typeof value==='function')page[key]=value.bind(page);
    page.onLoad(query);return page;
  };
  return {app,open,returns,links,modals};
}
const input=(page,field,value)=>page.onInput({currentTarget:{dataset:{field}},detail:{value}});
test('event editor creates once, retry after navigation failure edits same event and clears its draft',()=>{
  const h=setup();const page=h.open();input(page,'title','一起看展');page.onSave();page.onSave();
  assert.equal(h.app.globalData.previewStore.getDay('2026-11-03').events.length,1);assert.equal(h.returns.length,1);
  h.returns[0].fail();input(page,'note','带上相机');page.onSave();
  const events=h.app.globalData.previewStore.getDay('2026-11-03').events;
  assert.equal(events.length,1);assert.equal(events[0].note,'带上相机');
  assert.equal(h.app.globalData.pendingCalendarDate,'2026-11-03');
  assert.equal(Object.keys(h.app.globalData.eventDrafts).length,0);
});
test('editing a scheduled event can move date and retains collection source without changing collection',()=>{
  const h=setup();const event=h.app.globalData.previewStore.activities.scheduleCollection('hotpot','2026-11-03');
  const page=h.open({id:event.id});input(page,'title','换一天一起吃');page.onDate({detail:{value:'2027-01-01'}});page.onSave();
  assert.equal(h.app.globalData.previewStore.getDay('2026-11-03').events.length,0);
  assert.equal(h.app.globalData.previewStore.getDay('2027-01-01').events[0].collectionId,'hotpot');
  assert.equal(h.app.globalData.previewStore.activities.getCollection('hotpot').title,'小巷里的热气腾腾');
  page.onOpenSource();assert.equal(h.links[0].url,'/pages/activity-detail/index?id=hotpot');
});
test('invalid save retains input across reopen, successful save clears draft and stale id never becomes new',()=>{
  const h=setup();const page=h.open();input(page,'note','标题还没写');page.onSave();
  assert.equal(page.data.saving,false);assert.ok(page.data.error);assert.equal(page.data.form.note,'标题还没写');
  const reopened=h.open();assert.equal(reopened.data.form.note,'标题还没写');input(reopened,'title','周末散步');reopened.onSave();
  assert.equal(h.app.globalData.eventDrafts.new,undefined);
  const missing=h.open({id:'deleted'});missing.onSave();assert.equal(missing.data.missing,true);
  assert.equal(h.app.globalData.previewStore.getDay('2026-11-03').events.length,1);
});
test('deleting event clears only its own draft; deleted collection source does not block event editing',()=>{
  const h=setup();const event=h.app.globalData.previewStore.activities.scheduleCollection('hotpot','2026-11-03');
  h.app.globalData.previewStore.activities.deleteCollection('hotpot');
  const page=h.open({id:event.id});assert.equal(page.data.sourceRemoved,true);
  input(page,'note','只有活动的草稿');h.app.globalData.eventDrafts.new={date:'2026-11-04',title:'另一份草稿',note:''};
  page.onDelete();h.modals[0].success({confirm:true});
  assert.equal(h.app.globalData.previewStore.activities.getEvent(event.id),null);
  assert.equal(h.app.globalData.eventDrafts[event.id],undefined);assert.equal(h.app.globalData.eventDrafts.new.title,'另一份草稿');
  h.returns[0].fail();page.onSave();assert.equal(page.data.missing,true);
  assert.equal(h.app.globalData.previewStore.getDay('2026-11-03').events.length,0);
});
