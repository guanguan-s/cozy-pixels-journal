const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const dateUtils = require('../../miniprogram/utils/date.js');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');

function setup() {
  const store = createPreviewStore('2026-10-30', 'preview');
  const app = { globalData: { previewStore: store, pendingCalendarDate: null } };
  const modals = []; const notices = []; let definition;
  const source = stripTypeScriptTypes(readFileSync(`${__dirname}/../../miniprogram/pages/calendar/index.ts`, 'utf8')).replace(/^import .*?;\s*$/gm, '');
  runInNewContext(source, { ...dateUtils, runtime: { mode: 'preview' }, Page: value => { definition = value; }, getApp: () => app, wx: {
    showToast: options => notices.push(options.title), showModal: options => modals.push(options), stopPullDownRefresh() {},
  } });
  const page = { data: JSON.parse(JSON.stringify(definition.data)), setData: function(values) { Object.assign(this.data, values); } };
  for (const [key, value] of Object.entries(definition)) if (typeof value === 'function') page[key] = value.bind(page);
  page.setData({ selected: '2026-11-03', month: '2026-11' }); page.refresh();
  return { store, app, page, modals, notices };
}
const event = detail => ({ detail });
const input = (page, value) => page.onTodoInput(event({ value }));

test('todo form saves to its opened date even after date selection changes, and double save adds once', () => {
  const { store, page } = setup();
  page.onAddTodo(); input(page, '买票');
  page.onSelectDate(event({ date: '2026-11-04' })); page.onSaveTodo(); page.onSaveTodo();
  assert.deepEqual(store.getDay('2026-11-03').todos.map(x => x.text), ['买票']);
  assert.equal(store.getDay('2026-11-04').todos.length, 0);
  assert.equal(page.data.todoOpen, false);
});

test('failed todo save preserves text and panel, successful retry clears input and closes', () => {
  const { store, app, page } = setup();
  page.onAddTodo(); input(page, '  '); page.onSaveTodo();
  assert.equal(page.data.todoOpen, true); assert.equal(page.data.todoText, '  ');
  assert.equal(page.data.todoBusy, false); assert.ok(page.data.todoError);
  input(page, '带伞'); app.globalData.previewStore = null; page.onSaveTodo();
  assert.equal(page.data.todoText, '带伞'); assert.equal(page.data.todoOpen, true);
  app.globalData.previewStore = store; page.onSaveTodo();
  assert.equal(store.getDay('2026-11-03').todos.length, 1);
  assert.equal(page.data.todoOpen, false); assert.equal(page.data.todoText, '');
});

test('editing a completed todo keeps completion; invalid completion cannot alter the displayed item', () => {
  const { store, page, notices } = setup();
  const item = store.todos.save({ date: '2026-11-03', text: '买票', completed: true }); page.refresh();
  page.onEditTodo(event({ id: item.id })); input(page, '买电影票'); page.onSaveTodo();
  assert.equal(page.data.day.todos[0].completed, true);
  assert.equal(page.data.day.todos[0].text, '买电影票');
  page.onToggleTodo(event({ id: item.id, completed: 'false' }));
  assert.equal(page.data.day.todos[0].completed, true); assert.ok(notices.length > 0);
  page.onToggleTodo(event({ id: item.id, completed: false }));
  assert.equal(page.data.day.todos[0].completed, false);
  assert.equal(page.data.marks['2026-11-03'].incompleteTodoCount, 1);
});

test('delete confirmation remains bound to its original date and id after navigation', () => {
  const { store, page, modals } = setup();
  const first = store.todos.save({date: '2026-11-03', text: '买票', completed: false});
  const second = store.todos.save({date: '2026-11-04', text: '带伞', completed: false}); page.refresh();
  page.onDeleteTodo(event({ id: first.id }));
  page.onSelectDate(event({ date: '2026-11-04' })); modals[0].success({ confirm: true });
  assert.equal(store.getDay('2026-11-03').todos.length, 0);
  assert.equal(page.data.day.todos[0].id, second.id);
});

test('cancelled discard keeps todo changes and refresh does not replace an open form', () => {
  const { page, modals } = setup();
  page.onAddTodo(); input(page, '还没写完'); page.onShow();
  assert.equal(page.data.todoText, '还没写完');
  page.onCloseTodo(); modals[0].success({ confirm: false });
  assert.equal(page.data.todoOpen, true); assert.equal(page.data.todoText, '还没写完');
  page.onCloseTodo(); modals[1].success({ confirm: true });
  assert.equal(page.data.todoOpen, false); assert.equal(page.data.todoText, '');
});
