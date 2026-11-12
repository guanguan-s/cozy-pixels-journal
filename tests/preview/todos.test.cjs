const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const make = () => createPreviewStore('2026-10-30', 'preview');

test('todo edits preserve date, completion and neighbouring content; removing only deletes its target', () => {
  const store = make();
  const first = store.todos.save({ date: '2026-11-03', text: ' 买票 ', completed: false });
  store.todos.save({ date: '2026-11-03', text: '带伞', completed: false });
  store.todos.setCompleted({ date: '2026-11-03', id: first.id, completed: true });
  store.todos.save({ date: '2026-11-03', id: first.id, text: '买好电影票', completed: true });
  assert.deepEqual(store.getDay('2026-11-03').todos.map(x => [x.text, x.completed]), [['买好电影票', true], ['带伞', false]]);
  store.todos.remove({ date: '2026-11-03', id: first.id });
  assert.deepEqual(store.getDay('2026-11-03').todos.map(x => x.text), ['带伞']);
  assert.equal(store.getDay('2026-10-30').events[0].title, '一起去吃小巷火锅');
  assert.equal(store.getDay('2026-10-30').diary.entryCount, 3);
});

test('explicit completed target is idempotent and month markers count only unfinished todos', () => {
  const store = make(); const date = '2026-11-03';
  const item = store.todos.save({ date, text: '买票', completed: false });
  assert.equal(store.getMonthMarks('2026-11')[date].incompleteTodoCount, 1);
  store.todos.setCompleted({ date, id: item.id, completed: true });
  store.todos.setCompleted({ date, id: item.id, completed: true });
  assert.equal(store.getDay(date).todos[0].completed, true);
  assert.equal(store.getMonthMarks('2026-11')[date].incompleteTodoCount, 0);
  store.todos.setCompleted({ date, id: item.id, completed: false });
  assert.equal(store.getMonthMarks('2026-11')[date].incompleteTodoCount, 1);
  store.todos.remove({ date, id: item.id });
  assert.equal(store.getMonthMarks('2026-11')[date]?.incompleteTodoCount || 0, 0);
});

test('cross-day and stale ids cannot update, complete or delete another day todo', () => {
  const store = make(); const date = '2026-11-03';
  const item = store.todos.save({ date, text: '买票', completed: false });
  for (const wrongDate of ['2026-11-04', '2026-02-30']) {
    assert.throws(() => store.todos.save({ date: wrongDate, id: item.id, text: '错误修改', completed: true }));
    assert.throws(() => store.todos.setCompleted({ date: wrongDate, id: item.id, completed: true }));
    assert.throws(() => store.todos.remove({ date: wrongDate, id: item.id }));
  }
  store.todos.remove({ date, id: item.id });
  assert.throws(() => store.todos.save({ date, id: item.id, text: '恢复旧项', completed: false }));
  assert.equal(store.getDay(date).todos.length, 0);
});

test('invalid todo input is atomic, Unicode text uses code points and returned copies are isolated', () => {
  const store = make(); const date = '2026-11-03';
  for (const input of [
    {date: '2026-02-30', text: '买票', completed: false},
    {date, text: '  ', completed: false}, {date, text: '猫'.repeat(101), completed: false},
    {date, text: '买票', completed: 'false'},
  ]) assert.throws(() => store.todos.save(input));
  assert.equal(store.getDay(date).todos.length, 0);
  const item = store.todos.save({date, text: '💛'.repeat(100), completed: false});
  assert.throws(() => store.todos.save({date, id:item.id, text:'', completed:true}));
  assert.throws(() => store.todos.setCompleted({date, id:item.id, completed:1}));
  item.text = '外部篡改'; store.getDay(date).todos[0].completed = true;
  assert.equal(store.todos.list(date)[0].text, '💛'.repeat(100));
  assert.equal(store.todos.list(date)[0].completed, false);
  assert.equal(make().getDay(date).todos.length, 0);
});
