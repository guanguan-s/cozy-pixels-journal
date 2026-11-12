const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');

function setup() {
  const app = { globalData: { previewStore: createPreviewStore('2026-10-29', 'preview'), pendingCalendarDate: null, activityDrafts: {} } };
  const navigations = [];
  const alerts = [];
  let definition;
  const source = stripTypeScriptTypes(readFileSync(resolve(__dirname, '../../miniprogram/pages/activity-edit/index.ts'), 'utf8')).replace(/^import .*?;\s*$/gm,'');
  runInNewContext(source, { runtime: {mode:'preview'}, Page: value => { definition = value; }, getApp: () => app, wx: {
    navigateBack: options => { navigations.push(options); }, showToast: options => { alerts.push(options.title); },
    setNavigationBarTitle() {}, enableAlertBeforeUnload() {}, disableAlertBeforeUnload() {},
  } });
  const open = (query = {}) => {
    const page = { data: JSON.parse(JSON.stringify(definition.data)), setData(values) {
      for (const [key, value] of Object.entries(values)) {
        const keys = key.split('.'); let target = this.data;
        while (keys.length > 1) target = target[keys.shift()];
        target[keys[0]] = value;
      }
    } };
    for (const [key, value] of Object.entries(definition)) if (typeof value === 'function') page[key] = value.bind(page);
    page.onLoad(query);
    return page;
  };
  return { app, open, navigations, alerts };
}
const input = (page, field, value) => page.onInput({ currentTarget: { dataset: { field } }, detail: { value } });

test('double submission while navigation is pending creates only one collection and one return', () => {
  const h = setup(); const page = h.open();
  input(page, 'title', '回归测试收藏');
  page.onSave(); page.onSave();
  const matches = h.app.globalData.previewStore.activities.listCollections().filter(item => item.title === '回归测试收藏');
  assert.equal(matches.length, 1);
  assert.equal(h.navigations.length, 1);
  assert.equal(page.data.saving, true);
});

test('navigation failure unlocks the saved form and retry does not create a second collection', () => {
  const h = setup(); const page = h.open();
  input(page, 'title', '导航失败重试'); page.onSave();
  h.navigations[0].fail();
  assert.equal(page.data.saving, false);
  page.onSave();
  assert.equal(h.app.globalData.previewStore.activities.listCollections().filter(item => item.title === '导航失败重试').length, 1);
});

test('unsubmitted form survives reopening within the session, and successful submit clears the draft', () => {
  const h = setup(); const first = h.open({ categoryId: 'travel' });
  input(first, 'title', '还没有写完的旅行'); input(first, 'note', '带上相机');
  const reopened = h.open();
  assert.equal(reopened.data.form.title, '还没有写完的旅行');
  assert.equal(reopened.data.form.note, '带上相机');
  assert.equal(reopened.data.form.categoryId, 'travel');
  reopened.onSave();
  assert.equal(h.app.globalData.activityDrafts.new, undefined);
});

test('validation failure preserves the form and draft without creating a collection', () => {
  const h = setup(); const page = h.open();
  input(page, 'note', '暂时没有标题'); page.onSave();
  assert.equal(page.data.saving, false);
  assert.equal(page.data.form.note, '暂时没有标题');
  assert.equal(h.app.globalData.activityDrafts.new.note, '暂时没有标题');
  assert.equal(h.app.globalData.previewStore.activities.listCollections().length, 4);
  assert.equal(h.navigations.length, 0);
});

test('editing after a failed return cannot put an existing collection into the new draft slot', () => {
  const h = setup(); const first = h.open();
  input(first, 'title', '已经创建的 A'); first.onSave();
  h.navigations[0].fail();
  input(first, 'note', '保存之后继续修改');
  const next = h.open();
  input(next, 'title', '重新新增的 B'); next.onSave();
  const cards = h.app.globalData.previewStore.activities.listCollections();
  assert.equal(cards.length, 6);
  assert.equal(cards.some(item => item.title === '已经创建的 A'), true);
  assert.equal(cards.some(item => item.title === '重新新增的 B'), true);
});
