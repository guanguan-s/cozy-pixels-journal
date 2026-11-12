const test = require('node:test'); const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs'); const { stripTypeScriptTypes } = require('node:module'); const { runInNewContext } = require('node:vm');
const fixture = readFileSync(`${__dirname}/../../miniprogram/assets/dev/readiness-512k.jpg`).toString('base64');
const probeId = 'a'.repeat(32); const cloudPath = `readiness-private/${probeId}.jpg`; const writePath = `readiness-private/${probeId}-write.jpg`; const fileID = `cloud://bucket/${cloudPath}`;
function harness(options = {}) {
  const files = new Set(); const calls = []; let finished = 0; let run;
  const prepared = { ok: true, privacyProtocolVersion: 1, positiveControlVerified: true, probeId, cloudPath, writePath, fileID, appId: 'test-app', nodeVersion: '16.13.1', ...options.prepared };
  const fs = { readFileSync: () => fixture, copyFileSync(source, path) { assert.equal(source, 'assets/dev/readiness-512k.jpg'); files.add(path); }, unlinkSync(path) { if (options.downloadCleanupFails && path === '/test-temp/download.jpg') throw { errno: 10003, errMsg: 'unlinkSync:fail permission denied private-diagnostic' }; if (options.localCleanupFails) throw Error('private-diagnostic'); files.delete(path); } };
  const path = `${__dirname}/../../miniprogram/services/privacy-readiness.ts`;
  assert.ok(existsSync(path), 'privacy client must exist');
  const source = stripTypeScriptTypes(readFileSync(path, 'utf8')).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '');
  async function outcome(name, result) {
    calls.push(name);
    const mode = options[name] || 'denied';
    if (mode === 'allowed') return result;
    if (mode === 'network') throw { errCode: -1, errMsg: 'private-diagnostic' };
    if (mode === 'missing') throw { errCode: -503003 };
    if (mode === 'empty-url') throw { errCode: -403003, errMsg: 'internal server error: empty download url' };
    throw { errCode: -503002 };
  }
  runInNewContext(`${source}\nresult=runPrivacyReadiness;`, {
    assertDevelopmentChecks:()=>{}, runtime: { cloudEnvId: 'test-env' },
    requestReadiness: async (action, payload) => {
      if (action === 'privacyPrepare') { assert.equal(payload.imageBase64, fixture); return prepared; }
      assert.equal(action, 'privacyFinish'); assert.equal(payload.probeId, probeId); finished++;
      if (options.finishFails) throw Error('private-diagnostic');
      return { ok: true, probeId, privacyProtocolVersion: 1, positiveControlVerified: true, privacyCleanupVerified: true, ...options.finish };
    },
    wx: { env: { USER_DATA_PATH: '/test-local' }, getFileSystemManager: () => fs, cloud: {
      async downloadFile(input) { assert.equal(input.fileID, fileID); assert.equal(input.config.env, 'test-env'); const result = await outcome('download', { tempFilePath: '/test-temp/download.jpg', statusCode: 200 }); files.add(result.tempFilePath); return result; },
      async getTempFileURL(input) {
        assert.equal(input.fileList[0], fileID); assert.equal(input.config.env, 'test-env');
        if (options.urlPerItem || options.urlStatus !== undefined) { calls.push('url'); return { fileList: [{ fileID, status: options.urlStatus ?? -503002, errMsg: options.urlMessage || '', tempFileURL: options.urlWithDenial ? 'https://private-diagnostic' : '' }] }; }
        return outcome('url', { fileList: [{ fileID, status: 0, tempFileURL: 'https://private-diagnostic' }] });
      },
      async uploadFile(input) { assert.equal(input.cloudPath, writePath); assert.notEqual(input.cloudPath, cloudPath); assert.equal(input.config.env, 'test-env'); assert.ok(files.has(input.filePath)); return outcome('upload', { fileID: `cloud://bucket/${writePath}`, statusCode: 200 }); },
    } },
    set result(value) { run = value; },
  });
  return { run: () => run(), files, calls, finished: () => finished };
}
test('all three explicit permission denials plus positive server control and cleanup can pass', async () => {
  const h = harness({ urlPerItem: true }); const result = await h.run();
  assert.equal(result.passed, true); assert.equal(result.download, 'denied'); assert.equal(result.url, 'denied'); assert.equal(result.upload, 'denied');
  assert.equal(result.cloudCleanupVerified, true); assert.equal(result.localCleanupVerified, true); assert.equal(h.files.size, 0); assert.equal(h.finished(), 1);
  assert.equal(result.downloadCode, '-503002'); assert.equal(result.urlCode, '-503002'); assert.equal(result.uploadCode, '-503002');
  assert.equal(JSON.stringify(result).includes('cloud://'), false); assert.equal(JSON.stringify(result).includes('https://'), false);
});
test('network and missing-file errors remain unconfirmed; successful access never counts as denial', async () => {
  for (const options of [{ download: 'network' }, { download: 'missing' }, { download: 'allowed' }, { url: 'allowed' }, { upload: 'allowed' }, { urlPerItem: true, urlWithDenial: true }]) {
    const h = harness(options); const result = await h.run();
    assert.equal(result.passed, false); assert.equal(h.finished(), 1); assert.equal(h.files.size, 0); assert.equal(JSON.stringify(result).includes('private-diagnostic'), false);
  }
});
test('cleanup failure, expired control and old preparation cannot report passed', async () => {
  for (const options of [{ localCleanupFails: true }, { finishFails: true }, { finish: { privacyCleanupVerified: false } }, { finish: { positiveControlVerified: false } }, { finish: { probeId: 'b'.repeat(32) } }, { prepared: { privacyProtocolVersion: 0 } }, { prepared: { fileID: 'cloud://bucket/business/private.jpg' } }]) {
    const h = harness(options); const result = await h.run(); assert.equal(result.passed, false);
    assert.equal(h.finished(), 1); assert.equal(JSON.stringify(result).includes('private-diagnostic'), false);
    if (options.prepared) assert.equal(h.calls.length, 0);
  }
});
test('failed local cleanup identifies the operation and bounded reason without exposing paths or raw SDK text', async () => {
  const h = harness({ download: 'allowed', downloadCleanupFails: true });
  const result = await h.run();
  assert.equal(result.passed, false); assert.equal(result.localCleanupVerified, false);
  assert.ok(result.error.includes('下载临时文件')); assert.ok(result.error.includes('权限限制')); assert.ok(result.error.includes('10003'));
  assert.equal(result.error.includes('private-diagnostic'), false); assert.equal(result.error.includes('/test-temp'), false);
  assert.equal(h.files.has(`/test-local/readiness-private-${probeId}.jpg`), false);
});
test('client empty-download-url is corroborated by an explicit permission error in the matching URL item', async () => {
  const h = harness({ download: 'empty-url', urlStatus: 1, urlMessage: 'STORAGE_EXCEED_AUTHORITY: permission denied' });
  const result = await h.run();
  assert.equal(result.passed, true); assert.equal(result.download, 'denied'); assert.equal(result.url, 'denied');
  assert.equal(result.downloadCode, '-403003'); assert.equal(result.urlCode, '1');
  assert.equal(result.downloadNote, '同文件取址权限拒绝交叉验证'); assert.equal(result.urlReason, '权限拒绝');
  assert.equal(h.finished(), 1); assert.equal(h.files.size, 0);
});
test('generic status one, empty URL, missing files, network failures and a returned URL never become permission success', async () => {
  const base = { download: 'empty-url', urlStatus: 1 };
  for (const options of [{ ...base }, { ...base, urlMessage: 'file not exist' }, { ...base, urlMessage: 'permission check timeout' }, { ...base, urlMessage: 'network error' }, { ...base, urlMessage: 'internal failure' }, { ...base, urlMessage: 'file not exist or permission denied' }, { ...base, urlMessage: 'permission denied', urlWithDenial: true }, { ...base, urlMessage: 'permission denied', download: 'network' }, { ...base, urlMessage: 'permission denied', download: 'missing' }, { ...base, urlMessage: 'permission denied', finish: { positiveControlVerified: false } }]) {
    const result = await harness(options).run(); assert.equal(result.passed, false, JSON.stringify(options));
  }
});
