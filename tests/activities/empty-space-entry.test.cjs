const test = require('node:test');
const assert = require('node:assert/strict');
const { harness, space } = require('../anniversary/harness.cjs');

const routes = [
  ['calendar', 'onSpaceManagement'],
  ['activities', 'onSpace'],
];
function setup() {
  const h = harness(), navigation = [];
  h.wx.navigateTo = options => navigation.push({ kind: 'navigateTo', url: options.url });
  h.wx.switchTab = options => navigation.push({ kind: 'switchTab', url: options.url });
  return { ...h, navigation };
}

for (const [name, action] of routes) {
  test(`${name} confirmed empty space opens creation in one click`, async () => {
    const h = setup(), p = h.page(name); if (p.onLoad) p.onLoad();
    await p.onShow(); assert.equal(p.data.noSpace, true);
    p[action]();
    assert.deepEqual(h.navigation, [{ kind: 'navigateTo', url: '/pages/onboarding/index' }]);
    assert.equal(h.calls.some(call => call.data.action === 'space.create'), false);
  });

  test(`${name} session failure does not treat the user as having no space`, async () => {
    const h = setup(), p = h.page(name); if (p.onLoad) p.onLoad();
    h.wx.cloud.callFunction = async () => { throw Error('offline'); };
    await p.onShow(); assert.equal(p.data.noSpace, false); p[action]();
    assert.deepEqual(h.navigation, [{ kind: 'switchTab', url: '/pages/us/index' }]);
  });

  test(`${name} stale empty-state action cannot offer creation after joining a space`, async () => {
    const h = setup(), p = h.page(name); if (p.onLoad) p.onLoad();
    await p.onShow(); h.load('services/session').applySpace(space('joined'));
    p[action]();
    assert.deepEqual(h.navigation, [{ kind: 'switchTab', url: '/pages/us/index' }]);
  });
}

test('both entry points still reach the creation form without writing a space automatically', async () => {
  for (const [name, action] of routes) {
    const h = setup(), p = h.page(name); if (p.onLoad) p.onLoad();
    await p.onShow(); p[action]();
    assert.equal(h.navigation[0].url, '/pages/onboarding/index');
    const onboarding = h.page('onboarding'); await onboarding.onShow();
    assert.equal(onboarding.data.loading, false);
    assert.equal(onboarding.data.joined, false);
    assert.equal(onboarding.data.error, '');
    assert.equal(h.calls.filter(call => call.data.action === 'space.create').length, 0);
  }
});
