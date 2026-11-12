const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const crypto = require('node:crypto');
const fixture = readFileSync(`${__dirname}/../../miniprogram/assets/dev/readiness-512k.jpg`);
function harness() {
  const intents = new Map(); const files = new Map(); let fault = ''; let touches = 0;
  const cloud = {
    database() { return { collection(name) { assert.equal(name, 'readiness_probes'); return {
      where({ _id }) { return { async count() { return { total: intents.has(_id) ? 1 : 0 }; } }; },
      doc(id) { return {
        async set({ data }) { intents.set(id, { ...data }); },
        async update({ data }) { if (fault === 'metadata') throw Error('private-error'); Object.assign(intents.get(id), data); },
        async get() { return { data: intents.get(id) ? { ...intents.get(id) } : null }; },
        async remove() { if (fault === 'intent-cleanup') throw Error('private-error'); intents.delete(id); },
      }; },
    }; } }; },
    async uploadFile({ cloudPath, fileContent }) { touches++; const fileID = `cloud://bucket/${cloudPath}`; files.set(fileID, Buffer.from(fileContent)); if (fault === 'upload-unknown') throw Error('private-error'); return { fileID, statusCode: 200 }; },
    async downloadFile({ fileID }) { touches++; if (!files.has(fileID)) throw { errCode: -503003 }; const bytes = Buffer.from(files.get(fileID)); if (fault === 'corrupt') bytes[3] ^= 1; return { fileContent: bytes, statusCode: 200 }; },
    async deleteFile({ fileList }) { touches++; return { fileList: fileList.map(fileID => { if (fault === 'cleanup') return { fileID, status: -503001 }; const existed = files.delete(fileID); return { fileID, status: existed ? 0 : -503003 }; }) }; },
  };
  const path = `${__dirname}/../../cloudfunctions/readiness/privacy-check.js`;
  assert.ok(existsSync(path), 'privacy probe implementation must exist');
  const exports = {};
  runInNewContext(readFileSync(path, 'utf8'), { exports, Buffer, Date, require(name) {
    if (name === 'node:crypto') return crypto;
    assert.equal(name, './storage-check'); return require('../../cloudfunctions/readiness/storage-check');
  } });
  return { prepare: (owner = 'owner-a', image = fixture.toString('base64')) => exports.preparePrivacy(cloud, owner, image), finish: (id, owner = 'owner-a') => exports.finishPrivacy(cloud, owner, id), intents, files, setFault(value) { fault = value; }, touches: () => touches };
}
test('prepare reserves a fresh write path and confirms a real synthetic read target, then finish reclaims both paths', async () => {
  const h = harness(); const prepared = await h.prepare();
  assert.equal(prepared.ok, true); assert.equal(prepared.privacyProtocolVersion, 1); assert.equal(prepared.positiveControlVerified, true);
  assert.match(prepared.probeId, /^[a-f0-9]{32}$/);
  assert.equal(prepared.cloudPath, `readiness-private/${prepared.probeId}.jpg`);
  assert.equal(prepared.writePath, `readiness-private/${prepared.probeId}-write.jpg`);
  assert.equal(h.files.size, 1); assert.equal(h.intents.size, 1);
  const record = h.intents.get(prepared.probeId);
  assert.equal(JSON.stringify(record).includes('owner-a'), false); assert.equal('tempFileURL' in prepared, false);
  h.files.set(record.writeFileID, fixture); // Even an unexpectedly permitted new client upload is reclaimed.
  const result = await h.finish(prepared.probeId);
  assert.equal(result.ok, true); assert.equal(result.positiveControlVerified, true); assert.equal(result.privacyCleanupVerified, true);
  assert.equal(h.files.size, 0); assert.equal(h.intents.size, 0); assert.equal('fileID' in result, false);
});
test('another caller, malformed probe ids and poisoned stored paths cannot read or delete a probe', async () => {
  const h = harness(); const prepared = await h.prepare(); const count = h.touches();
  assert.equal((await h.finish(prepared.probeId, 'owner-b')).ok, false); assert.equal(h.touches(), count);
  assert.equal((await h.finish('../other')).ok, false); assert.equal(h.touches(), count);
  h.intents.get(prepared.probeId).cloudPath = 'business/private.jpg';
  assert.equal((await h.finish(prepared.probeId)).ok, false); assert.equal(h.touches(), count);
});
test('expiry and missing positive-control file cannot pass, but remaining test artifacts are still cleaned', async () => {
  for (const mode of ['expired', 'missing']) {
    const h = harness(); const prepared = await h.prepare();
    if (mode === 'expired') h.intents.get(prepared.probeId).expiresAt = 0; else h.files.delete(prepared.fileID);
    const result = await h.finish(prepared.probeId);
    assert.equal(result.ok, false, mode); assert.equal(result.privacyCleanupVerified, true, mode); assert.equal(h.files.size, 0); assert.equal(h.intents.size, 0);
  }
});
test('invalid image never uploads, failed metadata is compensated and unknown upload keeps its locator', async () => {
  const invalid = harness(); assert.equal((await invalid.prepare('owner-a', 'bad')).ok, false); assert.equal(invalid.touches(), 0);
  const metadata = harness(); metadata.setFault('metadata'); assert.equal((await metadata.prepare()).ok, false); assert.equal(metadata.files.size, 0); assert.equal(metadata.intents.size, 0);
  const unknown = harness(); unknown.setFault('upload-unknown'); const result = await unknown.prepare();
  assert.equal(result.ok, false); assert.equal(result.privacyCleanupVerified, false); assert.equal(unknown.intents.size, 1); assert.match(result.probeId, /^[a-f0-9]{32}$/);
});
test('file and intent cleanup failures keep recovery evidence and never report success', async () => {
  for (const fault of ['cleanup', 'intent-cleanup']) {
    const h = harness(); const prepared = await h.prepare(); h.setFault(fault);
    const result = await h.finish(prepared.probeId); assert.equal(result.ok, false); assert.equal(result.privacyCleanupVerified, false); assert.equal(h.intents.size, 1);
    h.setFault(''); // A missing original after a previous delete is safely reclaimed, but does not become a positive permission check.
    const retry = await h.finish(prepared.probeId); assert.equal(retry.privacyCleanupVerified, true); assert.equal(h.intents.size, 0);
  }
});
