const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const make = () => createPreviewStore('2026-10-30', 'preview');

test('manual calendar event moves across months and deletes without leaving old marks', () => {
  const store = make();
  const item = store.activities.saveEvent({date:'2026-12-31', title:' 看烟花 ', note:'一起跨年'});
  assert.equal(item.title, '看烟花');
  assert.equal(store.getMonthMarks('2026-12')['2026-12-31'].eventCount, 1);
  store.activities.saveEvent({id:item.id, date:'2027-01-01', title:'看新年日出', note:'带相机'});
  assert.equal(store.getDay('2026-12-31').events.length, 0);
  assert.equal(store.getMonthMarks('2026-12')['2026-12-31']?.eventCount || 0, 0);
  assert.equal(store.getDay('2027-01-01').events[0].id, item.id);
  assert.equal(store.getMonthMarks('2027-01')['2027-01-01'].eventCount, 1);
  store.activities.deleteEvent(item.id);
  assert.equal(store.getDay('2027-01-01').events.length, 0);
  assert.equal(store.getMonthMarks('2027-01')['2027-01-01']?.eventCount || 0, 0);
});

test('seed events share the editable repository while todos and diary stay intact', () => {
  const store = make(); const id = store.getDay('2026-10-30').events[0].id;
  store.activities.saveEvent({id,date:'2026-11-03',title:'换一天去吃火锅',note:''});
  assert.equal(store.getDay('2026-10-30').events.length, 0);
  assert.equal(store.getDay('2026-10-30').todos.length, 2);
  assert.equal(store.getDay('2026-10-30').diary.entryCount, 3);
  assert.equal(store.getDay('2026-11-03').events[0].category, '美食');
  store.activities.deleteEvent(id);
  assert.equal(store.getDay('2026-11-03').events.length, 0);
});

test('editing one scheduled snapshot preserves its source and other schedules after collection deletion', () => {
  const store = make();
  const first = store.activities.scheduleCollection('hotpot', '2026-11-03');
  const second = store.activities.scheduleCollection('hotpot', '2026-11-04');
  store.activities.deleteCollection('hotpot');
  store.activities.saveEvent({id:first.id,date:'2026-11-05',title:'朋友推荐的另一家',note:'新备注',collectionId:'picnic',icon:'unknown',category:'篡改'});
  const changed = store.activities.getEvent(first.id);
  assert.equal(changed.collectionId, 'hotpot'); assert.equal(changed.icon, 'food'); assert.equal(changed.category, '美食');
  assert.equal(store.activities.getEvent(second.id).title, '小巷里的热气腾腾');
  store.activities.deleteEvent(first.id);
  assert.equal(store.activities.getEvent(second.id).date, '2026-11-04');
  assert.equal(store.activities.getCollection('picnic').title, '去湖边浪费一个下午');
});

test('invalid event changes are atomic, use Unicode limits and cannot recreate stale ids', () => {
  const store = make();
  const item = store.activities.saveEvent({date:'2026-11-03',title:'💛'.repeat(80),note:'记'.repeat(2000),collectionId:'hotpot'});
  assert.equal(item.collectionId, undefined);
  for (const patch of [{date:'2026-02-30'},{title:' '},{title:'💛'.repeat(81)},{note:'记'.repeat(2001)}]) {
    assert.throws(() => store.activities.saveEvent({...item,...patch}));
    assert.equal(store.activities.getEvent(item.id).date,'2026-11-03');
    assert.equal(store.activities.getEvent(item.id).title,'💛'.repeat(80));
  }
  item.title='污染'; store.activities.getEvent(item.id).note='污染';
  assert.equal(store.activities.getEvent(item.id).note,'记'.repeat(2000));
  assert.equal(make().activities.getEvent(item.id),null);
  store.activities.deleteEvent(item.id);
  assert.throws(() => store.activities.saveEvent({...item,title:'不能复活'}));
  assert.throws(() => store.activities.deleteEvent(item.id));
});
