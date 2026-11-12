const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const setup = () => createPreviewStore('2026-10-29', 'preview');
const draft = { title: '一起看电影', categoryId: 'food', note: '周末晚上', addressText: '', referenceUrl: '', cover: 'couple' };

test('collection edits and deletion keep independent scheduled snapshots on multiple dates', () => {
  const store = setup();
  const card = store.activities.saveCollection(draft);
  store.activities.scheduleCollection(card.id, '2026-11-01');
  store.activities.scheduleCollection(card.id, '2026-11-08');
  store.activities.saveCollection({ ...card, title: '改名后', note: '后来改的备注' });
  store.activities.deleteCollection(card.id);
  assert.equal(store.activities.getCollection(card.id), null);
  for (const date of ['2026-11-01', '2026-11-08']) {
    const event = store.getDay(date).events[0];
    assert.equal(event.title, '一起看电影');
    assert.equal(event.note, '周末晚上');
    assert.equal(event.collectionId, card.id);
    assert.equal(store.getMonthMarks('2026-11')[date].eventCount, 1);
  }
});

test('category deletion rejects nonempty categories and deleted categories cannot receive collections', () => {
  const { activities } = setup();
  assert.throws(() => activities.deleteCategory('food'), /先移动或删除/);
  const category = activities.saveCategory({ name: '电影' });
  const card = activities.saveCollection({ ...draft, categoryId: category.id });
  assert.throws(() => activities.deleteCategory(category.id), /先移动或删除/);
  activities.saveCollection({ ...card, categoryId: 'travel' });
  activities.deleteCategory(category.id);
  assert.throws(() => activities.saveCollection({ ...draft, categoryId: category.id }), /分类不存在/);
  assert.equal(activities.listCollections('travel').some(item => item.id === card.id), true);
});

test('invalid input is rejected without changing existing collections or creating calendar events', () => {
  const store = setup();
  const before = store.activities.listCollections().length;
  assert.throws(() => store.activities.saveCollection({ ...draft, title: '  ' }), /名称/);
  assert.throws(() => store.activities.saveCategory({ name: ' 美食 ' }), /已有同名/);
  assert.throws(() => store.activities.scheduleCollection('missing', '2026-11-01'), /收藏不存在/);
  const card = store.activities.saveCollection(draft);
  assert.throws(() => store.activities.scheduleCollection(card.id, '2026-02-30'), /Invalid/);
  assert.equal(store.activities.listCollections().length, before + 1);
  assert.deepEqual(store.getDay('2026-11-01').events, []);
});

test('category renaming updates collection labels and every category remains selectable beyond twenty', () => {
  const { activities } = setup();
  activities.saveCategory({ id: 'food', name: '好吃的' });
  assert.equal(activities.listCollections('food')[0].categoryName, '好吃的');
  for (let i = 0; i < 39; i++) activities.saveCategory({ name: `分类${i}` });
  const categories = activities.listCategories();
  assert.equal(categories.length, 41);
  const last = categories[40];
  const card = activities.saveCollection({ ...draft, categoryId: last.id });
  assert.equal(activities.listCollections(last.id)[0].id, card.id);
});

test('returned collection data and changes in one preview instance do not mutate another instance', () => {
  const first = setup();
  const second = setup();
  const copy = first.activities.listCollections()[0];
  copy.title = '外部污染';
  assert.notEqual(first.activities.getCollection(copy.id).title, '外部污染');
  first.activities.deleteCollection(copy.id);
  assert.notEqual(second.activities.getCollection(copy.id), null);
});
