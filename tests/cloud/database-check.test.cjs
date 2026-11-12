const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

// SDK/network boundary only: separate transactional and committed document stores.
function harness(fault = '') {
  const records = new Map();
  const touched = [];
  let calls = 0;
  let removeFailures = 0;
  function collection(store, transactional = false, dirty = new Set()) {
    return name => {
      assert.equal(name, 'readiness_probes');
      return {
        doc(id) {
          touched.push(id);
          return {
            async set({ data }) {
              if (fault === 'second-write' && !transactional && records.size === 1) throw Error('private-sdk-error');
              if (fault === 'transaction-write' && transactional) throw Error('private-sdk-error');
              if (fault === 'rollback-write' && transactional && data.value === 2 && id.endsWith('-b')) throw Error('private-sdk-error');
              store.set(id, { ...data });
              dirty.add(id);
              return { stats: { created: 1, updated: 0 } };
            },
            async get() {
              const data = store.get(id);
              if (!data) throw Error('not found');
              return { data: { ...data, value: fault === 'readback' && !transactional ? -1 : data.value } };
            },
            async remove() {
              if (fault === 'cleanup' || (fault === 'cleanup-once' && removeFailures++ === 0)) throw Error('private-sdk-error');
              if (fault === 'cleanup-noop') return { stats: { removed: 0 } };
              const removed = store.delete(id) ? 1 : 0;
              return { stats: { removed } };
            },
          };
        },
        where({ probeId }) {
          return { async count() { if (fault === 'count') throw Error('private-sdk-error'); return { total: [...records.values()].filter(value => value.probeId === probeId).length }; } };
        },
      };
    };
  }
  const db = {
    collection: collection(records),
    async runTransaction(callback) {
      calls++;
      if (fault === 'commit') throw Error('private-sdk-error');
      const snapshot = new Map(records);
      const dirty = new Set();
      await callback({ collection: collection(snapshot, true, dirty) });
      for (const id of dirty) records.set(id, snapshot.get(id));
    },
    async startTransaction() {
      const snapshot = new Map(records);
      const dirty = new Set();
      return {
        collection: collection(snapshot, true, dirty),
        async rollback() {
          if (fault === 'rollback') throw Error('private-sdk-error');
          if (fault === 'rollback-leaks') for (const id of dirty) records.set(id, snapshot.get(id));
        },
      };
    },
  };
  const exports = {};
  assert.ok(existsSync(`${__dirname}/../../cloudfunctions/readiness/database-check.js`), 'database probe implementation must exist');
  runInNewContext(readFileSync(`${__dirname}/../../cloudfunctions/readiness/database-check.js`, 'utf8'), {
    exports, require: name => { assert.equal(name, 'node:crypto'); return require(name); }, Date, Promise,
  });
  return { run: () => exports.checkDatabase(db), records, touched, getCalls: () => calls };
}

test('database probe verifies readback, two-document commit, rollback and removal without retaining user data', async () => {
  const h = harness();
  const result = await h.run();
  assert.equal(result.ok, true);
  assert.equal(result.databaseVerified, true);
  assert.equal(result.protocolVersion, 1);
  assert.equal(result.readWriteVerified, true);
  assert.equal(result.commitVerified, true);
  assert.equal(result.rollbackVerified, true);
  assert.equal(result.cleanupVerified, true);
  assert.equal(h.getCalls(), 1);
  assert.equal(h.records.size, 0);
  assert.equal(new Set(h.touched).size, 2);
});
test('every incomplete stage fails and cleanup still runs after partial writes and invalid readbacks', async () => {
  for (const fault of ['second-write', 'readback', 'transaction-write', 'commit', 'rollback-write', 'rollback', 'rollback-leaks']) {
    const h = harness(fault);
    const result = await h.run();
    assert.equal(result.ok, false, fault);
    assert.equal(result.databaseVerified, false, fault);
    assert.equal(result.cleanupVerified, true, fault);
    assert.equal(h.records.size, 0, fault);
    assert.equal(JSON.stringify(result).includes('private-sdk-error'), false);
  }
});
test('cleanup retries transient failures and permanent leftovers never produce success', async () => {
  const recovered = harness('cleanup-once');
  assert.equal((await recovered.run()).ok, true);
  const broken = harness('cleanup');
  const result = await broken.run();
  assert.equal(result.ok, false);
  assert.equal(result.stage, 'cleanup');
  assert.equal(result.cleanupVerified, false);
  assert.match(result.probeId, /^[a-f0-9]{32}$/);
  assert.equal(broken.records.size, 2);
});
test('concurrent checks use distinct server-generated document ids', async () => {
  const h = harness();
  const results = await Promise.all([h.run(), h.run()]);
  assert.equal(results.every(value => value.ok), true);
  assert.equal(new Set(h.touched).size, 4);
  assert.equal(h.records.size, 0);
});
test('unconfirmed removal and failed count cannot be reported as cleaned up', async () => {
  for (const fault of ['cleanup-noop', 'count']) {
    const result = await harness(fault).run();
    assert.equal(result.ok, false);
    assert.equal(result.cleanupVerified, false);
    assert.equal(result.stage, 'cleanup');
  }
});
