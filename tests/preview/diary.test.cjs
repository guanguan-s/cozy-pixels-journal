const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const setup = () => createPreviewStore('2026-10-30', 'preview');
const date = '2026-11-03';

test('stickers insert between saved entries in submission order without rewriting those entries', () => {
  const { diary } = setup();
  const first = diary.add({ date, kind: 'text', text: '第一段文字' });
  const last = diary.add({ date, kind: 'text', text: '第二段文字' });
  const before = diary.list(date);
  const a = diary.add({ date, kind: 'sticker', stickerKey: 'cat', beforeEntryId: last.id });
  const b = diary.add({ date, kind: 'sticker', stickerKey: 'heart', beforeEntryId: last.id });
  assert.deepEqual(diary.list(date).map(item => item.id), [first.id, a.id, b.id, last.id]);
  assert.deepEqual(diary.list(date).filter(item => item.kind === 'text'), before);
});

test('a missing or cross-day anchor rejects insertion without changing entries', () => {
  const { diary } = setup();
  const item = diary.add({ date: '2026-11-04', kind: 'text', text: '别的日期' });
  assert.throws(() => diary.add({ date, kind: 'sticker', stickerKey: 'dog', beforeEntryId: item.id }), /位置已变化/);
  assert.deepEqual(diary.list(date), []);
  diary.remove({ date: '2026-11-04', id: item.id });
  assert.throws(() => diary.add({ date: '2026-11-04', kind: 'sticker', stickerKey: 'dog', beforeEntryId: item.id }), /位置已变化/);
});

test('partner content is readonly even when update and delete bypass the page buttons', () => {
  const { diary } = setup();
  const partner = diary.list('2026-10-30').find(item => item.authorId === 'dog');
  assert.equal(partner.canEdit, false);
  assert.throws(() => diary.update({ date: '2026-10-30', id: partner.id, text: '覆盖对方文字' }), /只能.*自己/);
  assert.throws(() => diary.remove({ date: '2026-10-30', id: partner.id }), /只能.*自己/);
  assert.equal(diary.list('2026-10-30').find(item => item.id === partner.id).text, partner.text);
});

test('editing own text and replacing own sticker preserve ids, authors, dates and order', () => {
  const { diary } = setup();
  const a = diary.add({ date, kind: 'text', text: '原来的话' });
  const b = diary.add({ date, kind: 'sticker', stickerKey: 'food' });
  diary.update({ date, id: a.id, text: '补充后的话', authorId: 'dog', kind: 'image' });
  diary.update({ date, id: b.id, stickerKey: 'picnic' });
  const entries = diary.list(date);
  assert.deepEqual(entries.map(item => item.id), [a.id, b.id]);
  assert.equal(entries[0].text, '补充后的话');
  assert.equal(entries[0].authorId, 'cat');
  assert.equal(entries[0].kind, 'text');
  assert.equal(entries[0].date, date);
  assert.equal(entries[1].stickerKey, 'picnic');
});

test('adding or removing the last entry changes the day summary and calendar marker', () => {
  const store = setup();
  assert.equal(store.getDay(date).diary, null);
  const item = store.diary.add({ date, kind: 'text', text: '这一页的小记' });
  assert.equal(store.getDay(date).diary.summary, '这一页的小记');
  assert.equal(store.getDay(date).diary.entryCount, 1);
  assert.equal(store.getMonthMarks('2026-11')[date].hasDiary, true);
  store.diary.remove({ date, id: item.id });
  assert.equal(store.getDay(date).diary, null);
  assert.equal(store.getMonthMarks('2026-11')[date]?.hasDiary || false, false);
});

test('invalid dates, blank or overlong text and unknown stickers cannot create entries', () => {
  const { diary } = setup();
  assert.throws(() => diary.add({ date: '2026-02-30', kind: 'text', text: '无效日期' }), /Invalid/);
  assert.throws(() => diary.add({ date, kind: 'text', text: ' \n ' }), /文字/);
  assert.throws(() => diary.add({ date, kind: 'text', text: '猫'.repeat(2001) }), /2000/);
  assert.throws(() => diary.add({ date, kind: 'sticker', stickerKey: '../../private' }), /贴纸/);
  assert.throws(() => diary.add({ date, kind: 'image' }), /尚未/);
  assert.deepEqual(diary.list(date), []);
});

test('entries are isolated by day and instance, returned objects cannot change saved entries', () => {
  const first = setup(); const second = setup();
  const item = first.diary.add({ date, kind: 'text', text: '只能属于这一天' });
  const copy = first.diary.list(date); copy[0].text = '外部污染';
  assert.equal(first.diary.list(date)[0].text, '只能属于这一天');
  assert.deepEqual(second.diary.list(date), []);
  assert.deepEqual(first.diary.list('2026-11-04'), []);
  assert.throws(() => first.diary.update({ date: '2026-11-04', id: item.id, text: '不能跨天' }), /不存在/);
});
