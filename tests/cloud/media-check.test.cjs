const test = require('node:test'); const assert = require('node:assert/strict');
const { harness, image } = require('../helpers/media-cloud.cjs');
const active = h => h.records.get('media-active');
test('media rejects missing identity or arbitrary image before writing or uploading', async () => {
  const h = harness(); const s = h.service();
  assert.equal((await s.startMedia(h.cloud, '', image())).code, 'UNAUTHENTICATED');
  assert.equal((await s.startMedia(h.cloud, 'owner', 'arbitrary')).code, 'INVALID_TEST_IMAGE');
  assert.equal(h.records.size, 0); assert.equal(h.calls.length, 0);
});
test('media persists intent before upload, verifies fixture and submits only fixed parameters once', async () => {
  const h = harness(); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image());
  assert.equal(r.mediaAccepted, true); assert.match(r.probeId, /^[a-f0-9]{32}$/); assert.equal(r.mediaTraceId, 'trace-accepted-1');
  assert.equal(r.mediaCallbackArrived, false); assert.equal(r.mediaSourceConfirmed, false); assert.equal(r.mediaPassed, false);
  const input = h.calls.find(c => c[0] === 'media')[1]; assert.deepEqual(JSON.parse(JSON.stringify(input)), { openid: 'owner', mediaUrl: 'https://private.example/signed', mediaType: 2, version: 2, scene: 4 });
  assert.equal(active(h).expiresAt - active(h).createdAt, 2100000);
  assert.equal(active(h).ownerKey.length, 64); assert.equal(JSON.stringify(r).includes('cloud://'), false); assert.equal(JSON.stringify(r).includes('signed'), false); assert.equal(JSON.stringify(r).includes('owner'), false);
  const again = await s.startMedia(h.cloud, 'owner', image()); assert.equal(again.probeId, r.probeId); assert.equal(h.calls.filter(c => c[0] === 'media').length, 1);
  assert.equal((await s.queryMedia(h.cloud, 'owner')).probeId, r.probeId);
  assert.equal((await s.queryMedia(h.cloud, 'other', r.probeId)).code, 'PROBE_UNAVAILABLE');
  assert.equal((await s.startMedia(h.cloud, 'other', image())).code, 'MEDIA_BUSY');
});
test('parallel starts reserve one generation and cannot double-submit', async () => {
  const h = harness(); const s = h.service(); const results = await Promise.all([s.startMedia(h.cloud, 'owner', image()), s.startMedia(h.cloud, 'owner', image())]);
  assert.equal(results[0].probeId, results[1].probeId); assert.equal(h.calls.filter(c => c[0] === 'upload').length, 1); assert.equal(h.calls.filter(c => c[0] === 'media').length, 1);
});
test('lost submission response remains recoverable without resubmission or leaking error', async () => {
  const h = harness({ submitLost: true }); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image());
  assert.equal(r.mediaPhase, 'submission-unknown'); assert.equal(r.mediaAccepted, false); assert.equal(r.mediaPassed, false);
  assert.equal((await s.queryMedia(h.cloud, 'owner')).probeId, r.probeId);
  await s.startMedia(h.cloud, 'owner', image()); assert.equal(h.calls.filter(c => c[0] === 'media').length, 1); assert.equal(JSON.stringify(r).includes('secret'), false);
});
test('media cleanup refuses an in-flight job, then removes only its own file and confirms absence', async () => {
  const h = harness(); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image());
  assert.equal((await s.finishMedia(h.cloud, 'owner', r.probeId)).code, 'MEDIA_PENDING'); assert.equal(h.files.size, 1);
  active(h).expiresAt = Date.now() - 1;
  assert.equal((await s.queryMedia(h.cloud, 'owner')).mediaPhase, 'expired');
  assert.equal((await s.finishMedia(h.cloud, 'other', r.probeId)).code, 'PROBE_UNAVAILABLE');
  const done = await s.finishMedia(h.cloud, 'owner', r.probeId); assert.equal(done.mediaCleanupVerified, true); assert.equal(done.mediaPassed, false); assert.equal(h.files.size, 0); assert.equal(h.records.size, 0);
});
test('failed deletion or missing upload response retains recovery intent and never releases the slot', async () => {
  for (const options of [{ deleteFails: true }, { uploadLost: true }, { removeFails: true }]) {
    const h = harness(options); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image()); active(h).expiresAt = Date.now() - 1;
    const done = await s.finishMedia(h.cloud, 'owner', r.probeId); assert.equal(done.mediaCleanupVerified, false); assert.ok(active(h)); assert.equal(done.mediaPassed, false);
    if (options.uploadLost) assert.equal(h.files.size, 1);
  }
});
test('stale generation queries and cleanup never alter a newer probe', async () => {
  const h = harness(); const s = h.service(); const first = await s.startMedia(h.cloud, 'owner', image()); active(h).expiresAt = Date.now() - 1; await s.finishMedia(h.cloud, 'owner', first.probeId);
  const next = await s.startMedia(h.cloud, 'owner', image()); assert.notEqual(first.probeId, next.probeId);
  assert.equal((await s.finishMedia(h.cloud, 'owner', first.probeId)).code, 'PROBE_UNAVAILABLE'); assert.equal(active(h).probeId, next.probeId);
  assert.equal((await s.queryMedia(h.cloud, 'owner', 'not-id')).code, 'INVALID_PROBE');
});
test('unreadable or mismatched uploaded bytes never reach the audit API', async () => {
  for (const mode of ['mismatch', 'network']) {
    const h = harness(); const original = h.cloud.downloadFile;
    h.cloud.downloadFile = async input => { if (mode === 'network') throw Error('network'); return { fileContent: Buffer.from('wrong-image') }; };
    const r = await h.service().startMedia(h.cloud, 'owner', image()); assert.equal(r.mediaPhase, 'failed'); assert.equal(h.calls.filter(c => c[0] === 'media').length, 0); assert.equal(h.records.size, 1);
    h.cloud.downloadFile = original;
    assert.equal((await h.service().finishMedia(h.cloud, 'owner', r.probeId)).mediaCleanupVerified, true);
  }
});
test('successful delete followed by network error is not proof of file absence', async () => {
  const h = harness(); const s = h.service(); const r = await s.startMedia(h.cloud, 'owner', image()); active(h).expiresAt = Date.now() - 1;
  h.cloud.downloadFile = async () => { throw { errCode: -503001 }; };
  const done = await s.finishMedia(h.cloud, 'owner', r.probeId); assert.equal(done.mediaCleanupVerified, false); assert.equal(active(h).phase, 'closing');
});
test('invalid audit response keeps uncertain intent and never creates a trusted trace', async () => {
  for (const apiResult of [{ errCode: 0 }, { errCode: 45009, traceId: 'untrusted' }, { errCode: 0, traceId: 'cloud://private' }]) {
    const h = harness({ apiResult }); const r = await h.service().startMedia(h.cloud, 'owner', image()); assert.equal(r.mediaPhase, 'submission-unknown'); assert.equal(r.mediaAccepted, false); assert.equal(r.mediaTraceId, '');
  }
});
function legacyIntent() {
  return { kind: 'media-probe', probeId: '31606f9bffbcadf7cbdf4a81d76a2b33', ownerKey: require('node:crypto').createHash('sha256').update('owner').digest('hex'), cloudPath: 'readiness-media/31606f9bffbcadf7cbdf4a81d76a2b33.jpg', createdAt: Date.now(), expiresAt: Date.now() + 2100000, phase: 'uploading', uploadAttempted: false, fileID: '', traceId: '', observations: [] };
}
test('legacy intent stranded before upload can be closed safely without waiting for audit timeout', async () => {
  const h = harness(); const old = legacyIntent(); h.records.set('media-active', old);
  const result = await h.service().finishMedia(h.cloud, 'owner', old.probeId);
  assert.equal(result.mediaCleanupVerified, true); assert.equal(h.records.size, 0); assert.equal(h.calls.length, 0);
});
test('closing an unstarted intent prevents a paused submitter from ever uploading', async () => {
  const h = harness(); const s = h.service(); const db = h.cloud.database(); const transaction = db.runTransaction;
  let release; let waiting; const entered = new Promise(resolve => { waiting = resolve; }); const gate = new Promise(resolve => { release = resolve; }); let count = 0;
  db.runTransaction = async fn => { count++; if (count === 2) { waiting(); await gate; } return transaction(fn); };
  const start = s.startMedia(h.cloud, 'owner', image()); await entered;
  const current = await s.queryMedia(h.cloud, 'owner'); const finish = await s.finishMedia(h.cloud, 'owner', current.probeId);
  release(); await start;
  assert.equal(finish.mediaCleanupVerified, true); assert.equal(h.calls.length, 0); assert.equal(h.files.size, 0); assert.equal(h.records.size, 0);
});
test('pinned CloudBase signed download HTTP 404 confirms absence, other failures do not', async () => {
  for (const [code,status,want] of [['STORAGE_REQUEST_FAIL',404,true],['STORAGE_REQUEST_FAIL',403,false],['STORAGE_REQUEST_FAIL',500,false],['UNKNOWN',404,false]]) {
    const h = harness();const s=h.service();const r=await s.startMedia(h.cloud,'owner',image());h.records.get('media-active').expiresAt=Date.now()-1;
    h.cloud.downloadFile=async()=>{throw {code,message:`下载文件失败: Status:${status} Url:https://private.example/signed-secret`};};
    const done=await s.finishMedia(h.cloud,'owner',r.probeId);assert.equal(done.mediaCleanupVerified,want);assert.equal(JSON.stringify(done).includes('signed-secret'),false);
    if (!want) assert.equal(done.mediaCleanupStage,'verify-absence');
  }
});
test('official symbolic storage missing code confirms absence even when numeric wrapper code is generic', async () => {
  for (const [code,want] of [['STORAGE_FILE_NONEXIST',true],['STORAGE_EXCEED_AUTHORITY',false],['UNKNOWN',false]]) {
    const h=harness();const s=h.service();const r=await s.startMedia(h.cloud,'owner',image());h.records.get('media-active').expiresAt=Date.now()-1;
    h.cloud.downloadFile=async()=>{const error=Error('bounded secret signed-url');error.code=code;error.errCode=-1;throw error;};
    const done=await s.finishMedia(h.cloud,'owner',r.probeId);assert.equal(done.mediaCleanupVerified,want);assert.equal(JSON.stringify(done).includes('signed-url'),false);
  }
});
