const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, space, deferred } = require('../anniversary/harness.cjs');

const category = { id: 'cat', spaceId: 's', name: '美食', count: 1, order: 0, version: 1 };
const card = { id: 'card', spaceId: 's', version: 1, title: '看展', note: '', categoryId: 'cat', cover: 'cat', addressText: '', referenceUrl: '' };
const event = { id: 'event', spaceId: 's', version: 1, title: '看展', note: '', date: '2026-11-19', category: '美食', icon: 'cat', collectionId: 'card' };
const anniversary = { id: 'anniversary', spaceId: 's', version: 1, name: '见面', date: '2026-11-19', note: '', cover: 'cat', tone: 'pink', order: 0 };
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup() {
  const h = harness();
  let reply = () => undefined;
  h.wx.stopPullDownRefresh = () => {};
  h.wx.cloud.callFunction = async options => {
    h.calls.push(options);
    let data = await reply(options.data);
    if (data === undefined) {
      data = options.data.action === 'session.get'
        ? { user: { id: 'u', displayName: '成员', avatarKey: 'cat' }, currentSpace: space('s') }
        : { items: options.data.action === 'category.list' ? [category] : options.data.action === 'collection.list' ? [card] : options.data.action === 'event.list' ? [event] : options.data.action === 'anniversary.list' ? [anniversary] : [], nextCursor: null };
    }
    return { result: data.errorCode ? { ok: false, error: { code: data.errorCode }, requestId: options.data.requestId } : { ok: true, data, requestId: options.data.requestId } };
  };
  return { ...h, reply(fn) { reply = fn; } };
}

test('activity to calendar to activity preserves the loaded list and selected category without new reads', async () => {
  const h = setup(), p = h.page('activities');
  await p.onShow();
  p.onSelect({ currentTarget: { dataset: { id: 'cat' } } });
  p.onHide();
  assert.equal(p.data.available, true);
  assert.equal(p.data.cards[0].title, '看展');
  const calendar = h.page('calendar'); calendar.onLoad(); await calendar.onShow(); calendar.onHide();
  const count = h.calls.length;
  const returning = p.onShow();
  assert.equal(p.data.available, true);
  assert.equal(p.data.cards[0].title, '看展');
  await returning;
  assert.equal(p.data.selected, 'cat');
  assert.equal(h.calls.length, count);
});

test('activity refresh keeps previous content during a slow read and a network failure', async () => {
  const h = setup(), p = h.page('activities'); await p.onShow();
  const gate = deferred();
  h.reply(d => d.action === 'collection.list' ? gate.promise : undefined);
  p.onHide();
  h.load('services/session').spaceCache.s['activity:collection.list:'].updatedAt = Date.now() - 11000;
  const refreshing = p.onShow(); await tick();
  assert.equal(p.data.available, true);
  assert.equal(p.data.cards[0].title, '看展');
  gate.reject(Error('offline')); await refreshing;
  assert.equal(p.data.available, true);
  assert.equal(p.data.cards[0].title, '看展');
  assert.ok(p.data.error);
});

test('home keeps anniversaries during return, slow refresh and a refresh failure', async () => {
  const h = setup(), p = h.page('us'); await p.onShow();
  const gate = deferred();
  h.reply(d => d.action === 'anniversary.list' ? gate.promise : undefined);
  p.onHide();
  h.load('services/session').spaceCache.s.anniversaryPaging.updatedAt = Date.now() - 11000;
  const refreshing = p.onShow(); await tick();
  assert.equal(p.data.available, true);
  assert.equal(p.data.anniversaryReady, true);
  assert.equal(p.data.anniversaries[0].name, '见面');
  gate.reject(Error('offline')); await refreshing;
  assert.equal(p.data.anniversaries[0].name, '见面');
  assert.ok(p.data.cloudError);
});

test('calendar shows its shell and events before slow anniversaries, todos and diary finish', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => ['anniversary.list', 'todo.list', 'diary.month'].includes(d.action) ? gate.promise : undefined);
  const p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' });
  const loading = p.onShow(); await tick();
  const snapshot = { available: p.data.available, eventsAvailable: p.data.eventsAvailable, title: p.data.day.events[0]?.title, cloudLoading: p.data.cloudLoading };
  gate.resolve({ items: [], nextCursor: null }); await loading;
  assert.deepEqual(snapshot, { available: true, eventsAvailable: true, title: '看展', cloudLoading: true });
});

test('calendar shows independent todo and diary results while events remain pending', async () => {
  const h = setup(), gate = deferred();
  const todo = { id: 'todo', spaceId: 's', date: '2026-11-19', text: '买票', completed: false, version: 1 };
  const diary = { id: 'day', spaceId: 's', date: '2026-11-19', entryCount: 1, contributors: '我', summary: '一起出门' };
  h.reply(d => d.action === 'event.list' ? gate.promise : d.action === 'todo.list' ? { items: [todo], nextCursor: null } : d.action === 'diary.month' ? { items: [diary], nextCursor: null } : undefined);
  const p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' });
  const loading = p.onShow(); await tick();
  const snapshot = { todo: p.data.day.todos[0]?.text, diary: p.data.day.diary?.summary, todos: p.data.todoAvailable, diaries: p.data.diaryAvailable };
  gate.resolve({ items: [event], nextCursor: null }); await loading;
  assert.deepEqual(snapshot, { todo: '买票', diary: '一起出门', todos: true, diaries: true });
});

test('calendar return preserves day content and marks during a stale refresh and failure', async () => {
  const h = setup(), p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' }); await p.onShow();
  const gate = deferred(); h.reply(d => d.action === 'event.list' ? gate.promise : undefined);
  h.load('services/session').spaceCache.s['activity:event.list:2026-11'].updatedAt = Date.now() - 11000;
  p.onHide(); const refreshing = p.onShow(); await tick();
  const snapshot = { dayAvailable: p.data.dayAvailable, title: p.data.day.events[0]?.title, count: p.data.marks['2026-11-19']?.eventCount };
  gate.reject(Error('offline')); await refreshing;
  assert.deepEqual(snapshot, { dayAvailable: true, title: '看展', count: 1 });
  assert.equal(p.data.day.events[0].title, '看展');
  assert.ok(p.data.cloudError);
});

test('calendar new month removes previous month content and marks before new reads finish', async () => {
  const h = setup(), p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' }); await p.onShow();
  const gate = deferred(); h.reply(d => ['event.list', 'todo.list', 'diary.month'].includes(d.action) ? gate.promise : undefined);
  p.setData({ selected: '2026-12-01', month: '2026-12' });
  const refreshing = p.refreshCloud(); await tick();
  const snapshot = { day: JSON.stringify(p.data.day), marks: Object.keys(p.data.marks).length, eventsAvailable: p.data.eventsAvailable, todoAvailable: p.data.todoAvailable, diaryAvailable: p.data.diaryAvailable };
  gate.resolve({ items: [], nextCursor: null }); await refreshing;
  assert.deepEqual(snapshot, { day: JSON.stringify({ events: [], todos: [], diary: null }), marks: 0, eventsAvailable: false, todoAvailable: false, diaryAvailable: false });
});

test('activity permission denial clears previously retained content', async () => {
  const h = setup(), p = h.page('activities'); await p.onShow();
  h.reply(d => d.action === 'collection.list' ? { errorCode: 'FORBIDDEN' } : undefined);
  await p.onPullDownRefresh();
  assert.equal(p.data.available, false);
  assert.equal(p.data.cards.length, 0);
  assert.equal(p.data.categories.length, 0);
});

test('space switch clears retained activity data before the new session resolves', async () => {
  const h = setup(), p = h.page('activities'); await p.onShow(); p.onHide();
  const gate = deferred(); h.load('services/session').applySpace(space('other'));
  h.reply(d => d.action === 'session.get' ? gate.promise : undefined);
  const refreshing = p.onShow();
  const snapshot = { available: p.data.available, cards: p.data.cards.length };
  gate.resolve({ user: { id: 'u', displayName: '成员', avatarKey: 'cat' }, currentSpace: null }); await refreshing;
  assert.deepEqual(snapshot, { available: false, cards: 0 });
});

test('calendar shows month and space before any of its four resources return', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => d.action !== 'session.get' ? gate.promise : undefined);
  const p = h.page('calendar'); p.onLoad();
  const loading = p.onShow(); await tick();
  const snapshot = { available: p.data.available, name: p.data.space.name, eventsLoading: p.data.eventsLoading, todoLoading: p.data.todoLoading, diaryLoading: p.data.diaryLoading };
  gate.resolve({ items: [], nextCursor: null }); await loading;
  assert.deepEqual(snapshot, { available: true, name: '小窝', eventsLoading: true, todoLoading: true, diaryLoading: true });
});

test('home displays its members before its first anniversary read completes', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => d.action === 'anniversary.list' ? gate.promise : undefined);
  const p = h.page('us'), loading = p.onShow(); await tick();
  const snapshot = { available: p.data.available, member: p.data.members[0]?.id, anniversaryReady: p.data.anniversaryReady };
  gate.resolve({ items: [], nextCursor: null }); await loading;
  assert.deepEqual(snapshot, { available: true, member: 'u', anniversaryReady: false });
});

test('calendar keeps the latest selected day when a slow resource finishes', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => d.action === 'event.list' ? gate.promise : undefined);
  const p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' });
  const loading = p.onShow(); await tick();
  p.onSelectDate({ detail: { date: '2026-11-20' } });
  gate.resolve({ items: [event], nextCursor: null }); await loading;
  assert.equal(p.data.selected, '2026-11-20');
  assert.equal(p.data.day.events.length, 0);
  assert.equal(p.data.marks['2026-11-19'].eventCount, 1);
});

test('late previous-month response cannot replace the current calendar month', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => d.action === 'event.list' ? (d.payload.month === '2026-11' ? gate.promise : { items: [], nextCursor: null }) : undefined);
  const p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' });
  const first = p.onShow(); await tick();
  p.setData({ selected: '2026-12-01', month: '2026-12' }); await p.refreshCloud();
  const snapshot = JSON.stringify(p.data);
  gate.resolve({ items: [event], nextCursor: null }); await first;
  assert.equal(JSON.stringify(p.data), snapshot);
  assert.equal(p.data.cloudEventMonth, '2026-12');
});

test('hidden calendar responses do not change retained page data', async () => {
  const h = setup(), gate = deferred();
  h.reply(d => d.action === 'event.list' ? gate.promise : undefined);
  const p = h.page('calendar'); p.onLoad();
  const loading = p.onShow(); await tick(); p.onHide();
  const snapshot = JSON.stringify(p.data);
  gate.resolve({ items: [event], nextCursor: null }); await loading;
  assert.equal(JSON.stringify(p.data), snapshot);
});

test('calendar clears private content immediately on denial while another resource is pending', async () => {
  const h = setup(), gate = deferred(), denied = deferred(), p = h.page('calendar');
  p.onLoad(); await p.onShow();
  h.reply(d => d.action === 'event.list' ? denied.promise : d.action === 'anniversary.list' ? gate.promise : undefined);
  const loading = p.onPullDownRefresh(); await tick();
  denied.resolve({ errorCode: 'FORBIDDEN' }); await tick();
  const snapshot = { available: p.data.available, count: p.data.cloudEvents.length, loading: p.data.cloudLoading };
  gate.resolve({ items: [anniversary], nextCursor: null }); await loading;
  assert.deepEqual(snapshot, { available: false, count: 0, loading: false });
  assert.equal(p.data.anniversaries.length, 0);
});

test('activity return reads an invalidated collection and preserves the selected category', async () => {
  const h = setup(), p = h.page('activities'); await p.onShow();
  p.onSelect({ currentTarget: { dataset: { id: 'cat' } } }); p.onHide();
  const updated = { ...card, title: '一起去看展', version: 2 };
  h.reply(d => d.action === 'collection.save' ? { item: updated } : d.action === 'collection.list' ? { items: [updated], nextCursor: null } : undefined);
  await h.load('services/activities').mutateActivity('collection.save', { spaceId: 's', id: 'card', title: updated.title, expectedVersion: 1 });
  const count = h.calls.length;
  await p.onShow();
  assert.equal(p.data.cards[0].title, '一起去看展');
  assert.equal(p.data.selected, 'cat');
  assert.deepEqual(h.calls.slice(count).map(call => call.data.action), ['category.list', 'collection.list']);
});

test('month change clears old day content before a stale session check finishes or fails', async () => {
  const h = setup(), p = h.page('calendar'); p.onLoad(); p.setData({ selected: '2026-11-19', month: '2026-11' }); await p.onShow();
  const gate = deferred(); h.reply(d => d.action === 'session.get' ? gate.promise : undefined);
  const session = h.load('services/session'); session.applySpace(session.getSession().currentSpace);
  p.setData({ selected: '2026-12-01', month: '2026-12' });
  const refreshing = p.refreshCloud();
  const snapshot = { events: p.data.day.events.length, marks: Object.keys(p.data.marks).length, title: p.data.monthTitle };
  gate.reject(Error('offline')); await refreshing;
  assert.deepEqual(snapshot, { events: 0, marks: 0, title: '2026年 12月' });
  assert.equal(p.data.day.events.length, 0);
  assert.ok(p.data.cloudError);
});
