const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const dateUtils = require('../../miniprogram/utils/date.js');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const source = path => stripTypeScriptTypes(readFileSync(`${__dirname}/../../miniprogram/${path}/index.ts`, 'utf8')).replace(/^import .*?;\s*$/gm, '');
function bind(definition) {
  const target = { data: JSON.parse(JSON.stringify(definition.data)), setData(value) { Object.assign(this.data, value); } };
  for (const [key, value] of Object.entries(definition.methods || definition)) if (typeof value === 'function') target[key] = value.bind(target);
  return target;
}
function calendar() {
  let definition; const emitted = [];
  runInNewContext(source('components/month-calendar'), {...dateUtils, Component: value => { definition = value; }});
  const target = bind(definition); target.triggerEvent = (type, detail) => emitted.push({type, detail});
  return {target, emitted, definition};
}
const point = (x,y,id=1) => ({clientX:x,clientY:y,identifier:id});
const start = (target,x,y) => target.onTouchStart({touches:[point(x,y)]});
const end = (target,x,y) => target.onTouchEnd({touches:[],changedTouches:[point(x,y)]});

test('horizontal gestures emit one month shift and suppress the swipe-end day tap', () => {
  const {target,emitted} = calendar();
  start(target,240,100); end(target,100,105); end(target,100,105);
  target.selectDate({currentTarget:{dataset:{date:'2026-10-03'}}});
  assert.equal(emitted.length,1); assert.equal(emitted[0].type,'shiftmonth'); assert.equal(emitted[0].detail.offset,1);
  start(target,100,100); end(target,240,105);
  assert.equal(emitted.length,2); assert.equal(emitted[1].detail.offset,-1);
  start(target,100,100); end(target,100,100);
  target.selectDate({currentTarget:{dataset:{date:'2026-10-03'}}});
  assert.equal(emitted[2].type,'selectdate'); assert.equal(emitted[2].detail.date,'2026-10-03');
});

test('short, vertical, diagonal, cancelled and multi-touch gestures cannot change month', () => {
  const {target,emitted} = calendar();
  for (const [x,y] of [[80,101],[240,300],[240,220]]) { start(target,100,100); end(target,x,y); }
  start(target,100,100); target.onTouchMove({touches:[point(101,140)]}); end(target,240,145);
  start(target,240,100); target.onTouchCancel(); end(target,100,100);
  target.onTouchStart({touches:[point(240,100),point(245,120,2)]}); end(target,100,100);
  start(target,240,100); target.onTouchMove({touches:[point(200,100),point(245,120,2)]}); end(target,100,100);
  assert.equal(emitted.length,0);
});

function page() {
  let definition; const notices=[]; const app={globalData:{previewStore:createPreviewStore('2026-10-30','preview')}};
  runInNewContext(source('pages/calendar'), {...dateUtils,runtime:{mode:'preview'},Page:value=>{definition=value;},getApp:()=>app,wx:{showToast:options=>notices.push(options.title)}});
  const target=bind(definition); target.setData({month:'2026-10',selected:'2026-10-25'}); target.refresh();
  return {target,notices};
}
test('month picker jumps directly across years and same-month selection preserves the selected day', () => {
  const {target}=page();
  target.onChooseMonth({detail:{value:'2026-10'}});
  assert.equal(target.data.selected,'2026-10-25');
  target.onChooseMonth({detail:{value:'2027-01'}});
  assert.equal(target.data.month,'2027-01'); assert.equal(target.data.selected,'2027-01-01');
  assert.equal(target.data.heading,'1月1日 星期五'); assert.equal(target.data.monthTitle,'2027年 1月');
  target.onSwipeMonth({detail:{offset:-1}});
  assert.equal(target.data.month,'2026-12'); assert.equal(target.data.selected,'2026-12-01');
  target.onShiftMonth({currentTarget:{dataset:{offset:1}}});
  assert.equal(target.data.month,'2027-01');
});
test('invalid month choices and out-of-range shifts leave the previous date intact', () => {
  const {target,notices}=page();
  for (const value of ['2026-13','2026-1','bad','2026-11-03']) target.onChooseMonth({detail:{value}});
  target.onSwipeMonth({detail:{offset:2}});
  assert.equal(target.data.month,'2026-10'); assert.equal(target.data.selected,'2026-10-25');
  assert.ok(notices.length>0);
  target.setData({month:'0001-01',selected:'0001-01-01'});
  target.onSwipeMonth({detail:{offset:-1}});
  assert.equal(target.data.month,'0001-01'); assert.equal(target.data.selected,'0001-01-01');
});
test('out-of-range trailing cells are disabled and invalid selection cannot corrupt the current month', () => {
  const h=calendar();
  h.definition.observers['month, marks'].call(h.target,'9999-12',{});
  const trailing=h.target.data.cells.find(cell=>cell.date==='10000-01-01');
  assert.equal(trailing.selectable,false);
  h.target.selectDate({currentTarget:{dataset:{date:'10000-01-01'}}});
  assert.equal(h.emitted.length,0);
  const {target}=page();target.onChooseMonth({detail:{value:'9999-12'}});
  for(const date of ['10000-01-01','2026-02-30']) assert.doesNotThrow(()=>target.onSelectDate({detail:{date}}));
  assert.equal(target.data.month,'9999-12');assert.equal(target.data.selected,'9999-12-01');
});
