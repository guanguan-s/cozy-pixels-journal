const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { runInNewContext } = require('node:vm');
const fixture = readFileSync(`${__dirname}/../../miniprogram/assets/dev/readiness-512k.jpg`);
const passed = { ok: true, service: 'wechatmini-readiness', identityVerified: true, appId: 'wx7f02dd2e11a071cb', nodeVersion: '16.13.1', storageProtocolVersion: 1, storageVerified: true, uploadVerified: true, downloadVerified: true, storageCleanupVerified: true, bytes: 524288, imageBase64: fixture.toString('base64'), uploadMs: 100, downloadMs: 80, serverMs: 250 };
function client({ response = passed, local = fixture.toString('base64'), broken = false, capable = true } = {}) {
  let run;
  let request;
  const source = stripTypeScriptTypes(readFileSync(`${__dirname}/../../miniprogram/services/cloud-readiness.ts`, 'utf8')).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '');
  runInNewContext(`${source}\nresult=typeof runStorageReadiness==='function'?runStorageReadiness:undefined;`, {
    runtime: { cloudEnvId: 'test-env', mode: 'preview' }, Uint8Array,
    wx: {
      getFileSystemManager: capable ? () => ({ readFileSync(path, encoding) { assert.equal(path, 'assets/dev/readiness-512k.jpg'); assert.equal(encoding, 'base64'); return local; } }) : undefined,
      base64ToArrayBuffer(value) { const buffer = Buffer.from(value, 'base64'); return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength); },
      getAccountInfoSync: () => ({ miniProgram: { appId: 'wx7f02dd2e11a071cb', envVersion: 'develop' } }),
      cloud: { init() {}, async callFunction(options) { request = options; if (broken) throw Error('private-sdk-diagnostic'); return { result: response }; } },
    },
    set result(value) { run = value; },
  });
  return { run: () => { assert.equal(typeof run, 'function', 'storage client must exist'); return run(); }, request: () => request };
}
test('storage client sends the fixed fixture to the configured cloud action and verifies byte-identical return', async () => {
  const h = client(); const result = await h.run();
  assert.equal(h.request().data.action, 'storage'); assert.equal(h.request().config.env, 'test-env');
  assert.equal(h.request().data.imageBase64, fixture.toString('base64'));
  assert.equal(result.bytes, 524288); assert.equal(result.base64Bytes, 699052);
  assert.equal(result.appId, passed.appId); assert.equal(result.nodeVersion, '16.13.1');
  assert.equal(result.uploadMs, 100); assert.equal(result.downloadMs, 80); assert.ok(result.roundTripMs >= 0);
  assert.equal('imageBase64' in result, false); assert.equal('fileID' in result, false);
});
test('old deployments, false flags, corrupt payloads and invalid metrics cannot produce a successful image result', async () => {
  const corrupt = Buffer.from(fixture); corrupt[20] ^= 1;
  for (const patch of [{ storageProtocolVersion: undefined }, { storageVerified: false }, { uploadVerified: false }, { downloadVerified: false }, { storageCleanupVerified: false }, { bytes: 524287 }, { imageBase64: corrupt.toString('base64') }, { uploadMs: -1 }, { downloadMs: '80' }, { serverMs: NaN }]) {
    await assert.rejects(client({ response: { ...passed, ...patch } }).run());
  }
});
test('missing local file capability or invalid packaged fixture fails before any cloud request', async () => {
  for (const options of [{ capable: false }, { local: '' }, { local: 'broken' }]) {
    const h = client(options); await assert.rejects(h.run()); assert.equal(h.request(), undefined);
  }
});
test('storage failure returns only known stage and safe cleanup locator rather than SDK diagnostics', async () => {
  const probeId = 'a'.repeat(32);
  await assert.rejects(client({ response: { ...passed, ok: false, stage: 'storage-cleanup', probeId, cleanupPath: `readiness-storage/${probeId}.jpg`, message: 'private-sdk-diagnostic' } }).run(), error => error.message.includes('清理') && error.message.includes(probeId) && !error.message.includes('private-sdk-diagnostic'));
  await assert.rejects(client({ broken: true }).run(), error => !error.message.includes('private-sdk-diagnostic'));
});
