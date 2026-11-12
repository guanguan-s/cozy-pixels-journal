const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');

test('preview data follows the selected calendar day and does not leak to empty days', () => {
  const store = createPreviewStore('2026-10-29', 'preview');
  assert.ok(store.getDay('2026-10-29').events.length > 0);
  assert.deepEqual(store.getDay('2026-10-28'), { events: [], todos: [], diary: null });
  assert.equal(store.getMonthMarks('2026-10')['2026-10-29'].hasDiary, true);
  assert.deepEqual(store.getMonthMarks('2025-01'), {});
});

test('read results cannot mutate example content', () => {
  const first = createPreviewStore('2026-10-29', 'preview');
  const day = first.getDay('2026-10-29');
  day.todos[0].text = 'changed by reader';
  assert.notEqual(first.getDay('2026-10-29').todos[0].text, 'changed by reader');
});

test('cloud mode cannot fall back to example content', () => {
  assert.throws(() => createPreviewStore('2026-10-29', 'cloud'), /preview/);
});
