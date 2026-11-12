const test = require('node:test'); const assert = require('node:assert/strict');
const { harness, image, event } = require('../helpers/media-cloud.cjs');
const active = h => h.records.get('media-active');
test('valid late callback is correlated but runtime source remains an observation until verified', async () => {
  const h = harness(); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image());
  const response = await h.receive(event({ SOURCE: 'forged', OPENID: 'secret' })); assert.equal(response.code, 'SOURCE_UNCONFIRMED');
  const q = await s.queryMedia(h.cloud, 'owner', r.probeId); assert.equal(q.mediaCallbackArrived, true); assert.equal(q.mediaSource, 'wx_push_observed'); assert.equal(q.mediaSuggest, 'pass'); assert.equal(q.mediaSourceConfirmed, false); assert.equal(q.mediaPassed, false);
  assert.equal(JSON.stringify(active(h)).includes('secret'), false); assert.equal(active(h).observations.length, 1);
  await h.receive(event()); assert.equal(active(h).observations.length, 1);
  assert.equal((await s.finishMedia(h.cloud, 'owner', r.probeId)).mediaCleanupVerified, true);
});
test('callback before API response survives trace persistence and unrelated early traces are bounded', async () => {
  let h; h = harness({ onSubmit: async () => {
    for (let i = 0; i < 5; i++) await h.receive(event({ trace_id: `unknown-${i}` }));
    assert.equal(active(h).observations.length, 3);
  } });
  const s = h.service(); await s.startMedia(h.cloud, 'owner', image()); assert.equal((await s.queryMedia(h.cloud, 'owner')).mediaCallbackArrived, false);
  assert.equal(active(h).observations.length, 0);
  await h.receive(event()); assert.equal((await s.queryMedia(h.cloud, 'owner')).mediaCallbackArrived, true);
  let early; early = harness({ onSubmit: async () => { await early.receive(event()); } });
  const e = early.service(); const r = await e.startMedia(early.cloud, 'owner', image()); assert.equal(r.mediaCallbackArrived, true); assert.equal(r.mediaTraceId, 'trace-accepted-1');
});
test('client chains, malformed payloads, mismatched apps and unknown traces cannot alter an accepted probe', async () => {
  const h = harness(); const s = h.service(); await s.startMedia(h.cloud, 'owner', image());
  for (const source of ['wx_client', 'scf, wx_client', 'wx_devtools,scf', 'wx_localdebug', '', 'bad\nsource']) await h.receive(event(), source);
  for (const bad of [{ Event: 'other' }, { MsgType: 'text' }, { appid: 'wx-other' }, { version: 1 }, { trace_id: '../path' }, { errcode: '0' }, { result: { suggest: 'invented' } }, { trace_id: 'unknown-trace' }]) await h.receive(event(bad));
  await h.receive(event(), 'wx_push_observed', { APPID: 'wx-other' });
  assert.equal(active(h).observations.length, 0);
});
test('technical errors and non-pass verdicts are visible without granting an overall pass', async () => {
  for (const details of [{ errcode: -1008, result: undefined }, { result: { suggest: 'review' } }, { result: { suggest: 'risky' } }]) {
    const h = harness(); const s = h.service(); await s.startMedia(h.cloud, 'owner', image()); await h.receive(event(details));
    const q = await s.queryMedia(h.cloud, 'owner'); assert.equal(q.mediaCallbackArrived, true); assert.equal(q.mediaPassed, false); assert.equal(q.mediaErrorCode, String(details.errcode || 0));
  }
});
test('expired, closed or absent generation never accepts a callback and late events cannot recreate records', async () => {
  const h = harness(); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image()); active(h).expiresAt = Date.now() - 1;
  await h.receive(event()); assert.equal(active(h).observations.length, 0);
  active(h).expiresAt = Date.now() + 10000; active(h).phase = 'closing'; await h.receive(event()); assert.equal(active(h).observations.length, 0);
  await s.finishMedia(h.cloud, 'owner', r.probeId); await h.receive(event()); assert.equal(h.records.size, 0);
});
test('matching event with missing runtime source leaves bounded diagnostics without accepting a callback', async () => {
  const h = harness(); const s = h.service(); await s.startMedia(h.cloud, 'owner', image());
  await h.receive(event({ SOURCE: 'forged-secret', OPENID: 'private-user' }), '');
  const q = await s.queryMedia(h.cloud, 'owner'); assert.equal(q.mediaCallbackArrived, false); assert.equal(q.mediaDiagnosticStage, 'source-missing'); assert.equal(q.mediaDiagnosticTraceMatched, true); assert.equal(q.mediaDiagnosticSource, '');
  assert.equal(JSON.stringify(active(h)).includes('private-user'), false); assert.equal(JSON.stringify(active(h)).includes('forged-secret'), false);
});
test('malformed delivery diagnostics distinguish unmatched events and stay bounded', async () => {
  const h = harness(); const s = h.service(); await s.startMedia(h.cloud, 'owner', image());
  for (let i = 0; i < 8; i++) await h.receive(event({ trace_id: `unknown-${i}`, version: 1 }));
  assert.equal(active(h).diagnostics.length, 3); assert.equal((await s.queryMedia(h.cloud, 'owner')).mediaCallbackArrived, false);
  await h.receive(event(), ''); const q = await s.queryMedia(h.cloud, 'owner'); assert.equal(q.mediaDiagnosticTraceMatched, true); assert.equal(q.mediaDiagnosticStage, 'source-missing'); assert.equal(active(h).diagnostics.length, 3);
});
test('client invocations, controls, expired and closed probes cannot create diagnostic records', async () => {
  const h = harness(); const s = h.service(); await s.startMedia(h.cloud, 'owner', image());
  await h.receive(event(), 'wx_client,scf'); await h.receive({action:'isolationControl'});
  assert.equal((active(h).diagnostics || []).length, 0);
  active(h).expiresAt = Date.now()-1; await h.receive(event(), ''); assert.equal((active(h).diagnostics || []).length, 0);
  active(h).expiresAt = Date.now()+10000; active(h).phase='closing';await h.receive(event(), '');assert.equal((active(h).diagnostics || []).length, 0);
});
