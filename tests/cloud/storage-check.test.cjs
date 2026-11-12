const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const crypto = require('node:crypto');
const fixture = readFileSync(`${__dirname}/../../miniprogram/assets/dev/readiness-512k.jpg`);

function harness(fault = '') {
  const intents = new Map();
  const files = new Map();
  let uploads = 0;
  let deletes = 0;
  let failDeleteOnce = true;
  const cloud = {
    async uploadFile({ cloudPath, fileContent }) {
      uploads++;
      const fileID = `cloud://test-bucket/${cloudPath}`;
      files.set(fileID, Buffer.from(fileContent));
      if (fault === 'upload-unknown') throw Error('private-sdk-error');
      return { fileID, statusCode: 200 };
    },
    async downloadFile({ fileID }) {
      if (fault === 'download') throw Error('private-sdk-error');
      const content = Buffer.from(files.get(fileID));
      if (fault === 'corrupt') content[3] ^= 1;
      return { fileContent: content, statusCode: 200 };
    },
    async deleteFile({ fileList }) {
      deletes++;
      if (fault === 'cleanup' || (fault === 'cleanup-once' && failDeleteOnce)) {
        failDeleteOnce = false;
        return { fileList: fileList.map(fileID => ({ fileID, status: -1, errMsg: 'private-sdk-error' })) };
      }
      for (const id of fileList) files.delete(id);
      return { fileList: fileList.map(fileID => ({ fileID, status: 0, errMsg: 'ok' })) };
    },
    database() { return { collection(name) {
      assert.equal(name, 'readiness_probes');
      return { where({ _id }) { return { async count() { return { total: intents.has(_id) ? 1 : 0 }; } }; }, doc(id) { return {
        async set({ data }) {
          if (fault === 'intent') throw Error('private-sdk-error');
          intents.set(id, { ...data });
          if (fault === 'intent-unknown') throw Error('private-sdk-error');
        },
        async update({ data }) {
          if (fault === 'metadata') throw Error('private-sdk-error');
          Object.assign(intents.get(id), data);
        },
        async remove() {
          if (fault === 'intent-cleanup') throw Error('private-sdk-error');
          intents.delete(id);
          return { stats: { removed: 1 } };
        },
        async get() { return { data: intents.get(id) || null }; },
      }; } };
    } }; },
  };
  const path = `${__dirname}/../../cloudfunctions/readiness/storage-check.js`;
  assert.ok(existsSync(path), 'storage probe implementation must exist');
  const exports = {};
  runInNewContext(readFileSync(path, 'utf8'), { exports, Buffer, Date, require: name => { assert.equal(name, 'node:crypto'); return crypto; } });
  return { run: (base64 = fixture.toString('base64')) => exports.checkStorage(cloud, base64), intents, files, getUploads: () => uploads, getDeletes: () => deletes };
}

test('fixed 512 KiB JPEG returns byte-identical content after storage upload/read/removal without file authorization', async () => {
  assert.equal(fixture.length, 524288);
  const h = harness();
  const result = await h.run();
  assert.equal(result.ok, true);
  assert.equal(result.storageVerified, true);
  assert.equal(result.uploadVerified, true);
  assert.equal(result.downloadVerified, true);
  assert.equal(result.storageCleanupVerified, true);
  assert.equal(result.storageProtocolVersion, 1);
  assert.equal(result.bytes, 524288);
  assert.deepEqual(Buffer.from(result.imageBase64, 'base64'), fixture);
  assert.equal(h.intents.size, 0); assert.equal(h.files.size, 0);
  assert.equal(JSON.stringify(result).includes('cloud://'), false);
  assert.equal('fileID' in result, false); assert.equal('tempFileURL' in result, false);
});
test('arbitrary, malformed, empty and oversize input cannot cause a storage upload', async () => {
  const changed = Buffer.from(fixture); changed[10] ^= 1;
  for (const input of [undefined, '', 'invalid!', changed.toString('base64'), Buffer.concat([fixture, Buffer.from([0])]).toString('base64')]) {
    const h = harness();
    const result = await h.run(input === undefined ? null : input);
    assert.equal(result.ok, false); assert.equal(h.getUploads(), 0); assert.equal(h.intents.size, 0);
  }
});
test('intent failure prevents upload; upload uncertainty retains a locator instead of losing the orphan', async () => {
  const denied = harness('intent'); assert.equal((await denied.run()).ok, false); assert.equal(denied.getUploads(), 0);
  const uncertain = harness('intent-unknown'); assert.equal((await uncertain.run()).ok, false); assert.equal(uncertain.getUploads(), 0); assert.equal(uncertain.intents.size, 0);
  const unknown = harness('upload-unknown'); const result = await unknown.run();
  assert.equal(result.ok, false); assert.equal(result.storageCleanupVerified, false);
  assert.match(result.cleanupPath, /^readiness-storage\/[a-f0-9]{32}\.jpg$/);
  assert.equal(unknown.intents.size, 1); assert.equal(unknown.files.size, 1);
});
test('failed metadata, corrupt readback and download errors still reclaim a known uploaded file', async () => {
  for (const fault of ['metadata', 'corrupt', 'download']) {
    const h = harness(fault); const result = await h.run();
    assert.equal(result.ok, false, fault); assert.equal(result.storageCleanupVerified, true, fault);
    assert.equal(h.files.size, 0, fault); assert.equal(h.intents.size, 0, fault);
    assert.equal('imageBase64' in result, false); assert.equal(JSON.stringify(result).includes('private-sdk-error'), false);
  }
});
test('storage cleanup retries status failures; persistent failures keep the intent and never pass', async () => {
  const recovered = harness('cleanup-once'); assert.equal((await recovered.run()).ok, true); assert.equal(recovered.getDeletes(), 2);
  for (const fault of ['cleanup', 'intent-cleanup']) {
    const h = harness(fault); const result = await h.run();
    assert.equal(result.ok, false); assert.equal(result.storageCleanupVerified, false); assert.equal(result.stage, 'storage-cleanup');
    assert.equal(h.intents.size, 1); assert.equal('imageBase64' in result, false);
  }
});
