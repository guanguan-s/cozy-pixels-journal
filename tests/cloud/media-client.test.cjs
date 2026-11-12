const test = require('node:test'); const assert = require('node:assert/strict'); const { readFileSync } = require('node:fs'); const { runInNewContext } = require('node:vm'); const { stripTypeScriptTypes } = require('node:module');
const { harness, image, appId } = require('../helpers/media-cloud.cjs');
const result = { ok: true, mediaProtocolVersion: 1, probeId: 'a'.repeat(32), mediaPhase: 'accepted', mediaAccepted: true, mediaTraceId: 'trace-1', mediaExpiresAt: Date.now()+2100000, mediaCallbackArrived: true, mediaSource: 'wx_push_observed', mediaSourceConfirmed: false, mediaSuggest: 'pass', mediaErrorCode: '0', mediaPassed: false, mediaCleanupVerified: false };
function client(response = result, lost = false) {
  const calls = []; let service; const path = `${__dirname}/../../miniprogram/services/media-readiness.ts`;
  const source = stripTypeScriptTypes(readFileSync(path, 'utf8')).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '');
  runInNewContext(`${source}\nservice={start:startMediaReadiness,query:queryMediaReadiness,finish:finishMediaReadiness};`, { assertDevelopmentChecks:()=>{}, wx: { getFileSystemManager: () => ({ readFileSync: () => image() }) }, requestReadiness: async (action, payload) => { calls.push({ action, payload }); if (lost) throw Error('private-url'); return response; }, set service(value) { service = value; } });
  return { ...service, calls };
}
test('real readiness entry authenticates media actions and never accepts a client owner or target', async () => {
  const h = harness(); const entry = h.load('cloudfunctions/readiness/index.js');
  const r = await entry.main({ action: 'mediaStart', imageBase64: image(), OPENID: 'forged', cloudPath: 'business.jpg' });
  assert.equal(r.mediaAccepted, true); assert.equal(r.identityVerified, true); assert.equal(h.calls.find(c=>c[0]==='media')[1].openid, 'owner');
  h.cloud.getWXContext = () => ({ APPID: appId }); const count = h.calls.length;
  assert.equal((await entry.main({ action: 'mediaStart', imageBase64: image(), OPENID: 'forged' })).code, 'UNAUTHENTICATED'); assert.equal(h.calls.length, count);
});
test('media client reads only fixture and separates accepted callback observation from approval', async () => {
  const h = client(); const r = await h.start(); assert.equal(h.calls[0].action, 'mediaStart'); assert.equal(h.calls[0].payload.imageBase64, image()); assert.equal(r.mediaPassed, false);
  await h.query(); assert.equal(h.calls[1].action, 'mediaQuery'); assert.deepEqual(JSON.parse(JSON.stringify(h.calls[1].payload)), {});
  await h.finish(result.probeId); assert.equal(h.calls[2].action, 'mediaFinish'); assert.equal(h.calls[2].payload.probeId, result.probeId);
});
test('media client rejects inconsistent protocols and retries no request after lost submission', async () => {
  for (const response of [{}, { ...result, mediaProtocolVersion: 2 }, { ...result, mediaPassed: true }, { ...result, mediaSourceConfirmed: true }, { ...result, mediaTraceId: 'cloud://private' }, { ...result, mediaPhase: 'unexpected' }]) await assert.rejects(client(response).query());
  const h = client(result, true); await assert.rejects(h.start(), error => !error.message.includes('private-url')); assert.equal(h.calls.length, 1);
});
test('media client validates generation and handles no recoverable probe without inventing a pass', async () => {
  const h = client(); await assert.rejects(h.finish('../path')); assert.equal(h.calls.length, 0);
  const empty = await client({ ok: false, mediaProtocolVersion: 1, code: 'PROBE_UNAVAILABLE' }).query(); assert.equal(empty, null);
});
test('callback diagnostics stay separate from approval and reject arbitrary diagnostic payloads', async () => {
  const diagnostic = { ...result, mediaDiagnosticStage: 'source-missing', mediaDiagnosticSource: '', mediaDiagnosticTraceMatched: true };
  const observed = await client(diagnostic).query(); assert.equal(observed.mediaDiagnosticStage, 'source-missing'); assert.equal(observed.mediaPassed, false);
  for (const fields of [{ mediaDiagnosticStage: 'private-secret' }, { mediaDiagnosticSource: 'https://private.url' }, { mediaDiagnosticTraceMatched: 'yes' }]) await assert.rejects(client({...diagnostic,...fields}).query());
});
test('cleanup diagnostics reject arbitrary payloads and do not leak signed URLs', async () => {
  const diagnostic = { ...result, mediaCleanupStage: 'verify-absence', mediaCleanupErrorCode: 'STORAGE_REQUEST_FAIL', mediaCleanupHTTPStatus: 403 };
  assert.equal((await client(diagnostic).query()).mediaCleanupHTTPStatus, 403);
  for (const change of [{mediaCleanupStage:'private-url'},{mediaCleanupErrorCode:'signed-secret'},{mediaCleanupHTTPStatus:2000}]) await assert.rejects(client({...diagnostic,...change}).query());
});
