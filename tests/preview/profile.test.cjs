const test = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewStore } = require('../../miniprogram/preview/store.js');
const setup = () => createPreviewStore('2026-10-30', 'preview');
const anniversary = { name: '一起搬家的日子', date: '2026-11-02', note: '带上小猫', cover: 'couple', tone: 'pink' };

test('editing the internal space name and cover is visible without changing other preview data', () => {
  const store = setup();
  store.saveSpace({ name: '  猫与狗的小窝  ', cover: 'picnic' });
  assert.equal(store.getSpace().name, '猫与狗的小窝');
  assert.equal(store.getSpace().cover, 'picnic');
  assert.deepEqual(store.getSpace().memberNames, ['小猫', '小狗']);
  assert.equal(store.activities.listCollections().length, 4);
  assert.equal(store.getDay('2026-10-30').events.length, 1);
});

test('invalid space names and covers are rejected atomically and Unicode names use code point length', () => {
  const store = setup(); const original = store.getSpace();
  assert.throws(() => store.saveSpace({ name: '  ', cover: 'cat' }), /名称/);
  assert.throws(() => store.saveSpace({ name: '家', cover: '../../private' }), /封面/);
  assert.deepEqual(store.getSpace(), original);
  store.saveSpace({ name: '🐱'.repeat(30), cover: 'cat' });
  assert.equal(Array.from(store.getSpace().name).length, 30);
  assert.throws(() => store.saveSpace({ name: '🐱'.repeat(31), cover: 'cat' }), /30/);
});

test('anniversary creation, editing and deletion affect only the target and preserve order', () => {
  const store = setup(); const before = store.getAnniversaries();
  const added = store.saveAnniversary(anniversary);
  assert.deepEqual(store.getAnniversaries().map(item => item.id), [...before.map(item => item.id), added.id]);
  store.saveAnniversary({ ...added, name: '新家的第一天', date: '2026-11-03', tone: 'mint' });
  const after = store.getAnniversaries();
  assert.equal(after[2].name, '新家的第一天');
  assert.deepEqual(after.slice(0, 2), before);
  store.deleteAnniversary(added.id);
  assert.deepEqual(store.getAnniversaries(), before);
});

test('invalid anniversary date, name, cover and stale id leave all saved records unchanged', () => {
  const store = setup(); const before = store.getAnniversaries();
  assert.throws(() => store.saveAnniversary({ ...anniversary, date: '2026-02-30' }), /Invalid/);
  assert.throws(() => store.saveAnniversary({ ...anniversary, name: ' ' }), /名称/);
  assert.throws(() => store.saveAnniversary({ ...anniversary, cover: 'missing' }), /封面/);
  assert.throws(() => store.saveAnniversary({ ...anniversary, tone: 'unknown' }), /颜色/);
  assert.throws(() => store.saveAnniversary({ ...anniversary, id: 'missing' }), /不存在/);
  assert.throws(() => store.deleteAnniversary('missing'), /不存在/);
  assert.deepEqual(store.getAnniversaries(), before);
});

test('all anniversaries remain available past twenty items and empty state can be repopulated', () => {
  const store = setup();
  for (let i = 0; i < 39; i++) store.saveAnniversary({ ...anniversary, name: `纪念日${i}` });
  assert.equal(store.getAnniversaries().length, 41);
  for (const item of store.getAnniversaries()) store.deleteAnniversary(item.id);
  assert.deepEqual(store.getAnniversaries(), []);
  store.saveAnniversary(anniversary);
  assert.equal(store.getAnniversaries()[0].name, '一起搬家的日子');
});

test('space and anniversary returned objects cannot mutate saved state or another session', () => {
  const first = setup(); const second = setup();
  const space = first.getSpace(); space.memberNames[0] = '外部修改';
  const list = first.getAnniversaries(); list[0].name = '外部修改';
  first.saveSpace({ name: '新空间名', cover: 'diary' });
  assert.equal(first.getSpace().memberNames[0], '小猫');
  assert.equal(first.getAnniversaries()[0].name, '第一次见面');
  assert.equal(second.getSpace().name, '猫与狗之家');
});

test('decorative space covers save independently from anniversary illustration choices',()=>{const store=createPreviewStore('2026-11-20','preview');for(const cover of ['house','flower','moon','stars']){store.saveSpace({name:'小窝',cover});assert.equal(store.getSpace().cover,cover);assert.throws(()=>store.saveAnniversary({name:'纪念日',date:'2026-11-20',note:'',cover,tone:'pink'}),/封面/);}});
