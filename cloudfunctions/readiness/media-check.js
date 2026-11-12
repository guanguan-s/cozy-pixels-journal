const { randomBytes, createHash } = require('node:crypto');
const { testImage } = require('./storage-check');
const COLLECTION = 'readiness_probes';
const ACTIVE = 'media-active';
const ownerKey = openid => createHash('sha256').update(openid).digest('hex');
const validId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const validTrace = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const failure = code => ({ ok: false, mediaProtocolVersion: 1, code, mediaPassed: false, mediaCleanupVerified: false });
function signedDownloadStatus(error) {
  if (!error || error.code !== 'STORAGE_REQUEST_FAIL' || typeof error.message !== 'string') return 0;
  const match = /^(?:(?:cloud\.)?downloadFile:fail )?下载文件失败: Status:(\d{3}) Url:https:\/\//.exec(error.message);
  return match ? Number(match[1]) : 0;
}
const database = cloud => cloud.database({ throwOnNotFound: false });
const document = db => db.collection(COLLECTION).doc(ACTIVE);
function visible(record) {
  const expired = Date.now() >= record.expiresAt;
  const result = !expired && record.traceId && (record.observations || []).find(item => item.traceId === record.traceId);
  const diagnostics = record.diagnostics || [];
  const diagnostic = [...diagnostics].reverse().find(item => item.traceMatched) || diagnostics[diagnostics.length - 1];
  const cleanup = record.cleanupDiagnostic || {};
  return { ok: true, mediaCleanupStage: cleanup.stage || '', mediaCleanupErrorCode: cleanup.code || '', mediaCleanupHTTPStatus: cleanup.httpStatus || 0, mediaDiagnosticStage: diagnostic ? diagnostic.stage : '', mediaDiagnosticSource: diagnostic ? diagnostic.source : '', mediaDiagnosticTraceMatched: diagnostic ? diagnostic.traceMatched : false, mediaProtocolVersion: 1, probeId: record.probeId,
    mediaPhase: expired && record.phase !== 'closing' ? 'expired' : record.phase,
    mediaAccepted: !!record.traceId, mediaTraceId: record.traceId || '', mediaExpiresAt: record.expiresAt,
    mediaCallbackArrived: !!result, mediaSource: result ? result.source : '', mediaSourceConfirmed: false,
    mediaSuggest: result ? result.suggest : '', mediaErrorCode: result ? String(result.errcode) : '',
    mediaPassed: false, mediaCleanupVerified: false };
}
async function change(db, probeId, mutate) {
  return db.runTransaction(async transaction => {
    const doc = document(transaction); const { data } = await doc.get();
    if (!data || data.probeId !== probeId || data.phase === 'closing') throw Error('STALE_PROBE');
    mutate(data); delete data._id; await doc.set({ data }); return data;
  });
}
exports.startMedia = async (cloud, openid, imageBase64) => {
  if (typeof openid !== 'string' || !openid) return failure('UNAUTHENTICATED');
  const image = testImage(imageBase64); if (!image) return failure('INVALID_TEST_IMAGE');
  const db = database(cloud); const probeId = randomBytes(16).toString('hex'); const owner = ownerKey(openid); const now = Date.now();
  let record = await db.runTransaction(async transaction => {
    const doc = document(transaction); const { data } = await doc.get();
    if (data) return data;
    const intent = { kind: 'media-probe', probeId, ownerKey: owner, cloudPath: `readiness-media/${probeId}.jpg`, createdAt: now, expiresAt: now + 2100000, phase: 'uploading', uploadAttempted: false, fileID: '', traceId: '', observations: [] };
    await doc.set({ data: intent }); return intent;
  });
  if (record.kind !== 'media-probe' || record.ownerKey !== owner) return failure('MEDIA_BUSY');
  if (record.probeId !== probeId) return visible(record);
  let submitting = false;
  try {
    record = await change(db, probeId, data => { data.uploadAttempted = true; });
    const uploaded = await cloud.uploadFile({ cloudPath: record.cloudPath, fileContent: image });
    if (typeof uploaded.fileID !== 'string' || !uploaded.fileID.startsWith('cloud://') || !uploaded.fileID.endsWith(`/${record.cloudPath}`)) throw Error('INVALID_UPLOAD');
    record = await change(db, probeId, data => { data.fileID = uploaded.fileID; });
    const download = await cloud.downloadFile({ fileID: record.fileID });
    if (!Buffer.isBuffer(download.fileContent) || !download.fileContent.equals(image)) throw Error('INVALID_CONTROL');
    // This URL stays server-side. Do not log it or persist it in the probe.
    const urls = await cloud.getTempFileURL({ fileList: [{ fileID: record.fileID, maxAge: 3600 }] });
    const item = urls.fileList && urls.fileList[0];
    if (urls.fileList.length !== 1 || !item || item.fileID !== record.fileID || item.status !== 0 || typeof item.tempFileURL !== 'string' || !/^https:\/\//.test(item.tempFileURL)) throw Error('INVALID_URL');
    record = await change(db, probeId, data => { data.phase = 'submitting'; });
    submitting = true;
    const response = await cloud.openapi.security.mediaCheckAsync({ openid, mediaUrl: item.tempFileURL, mediaType: 2, version: 2, scene: 4 });
    if (!response || response.errCode !== 0 || !validTrace(response.traceId)) throw Error('SUBMISSION_UNCONFIRMED');
    record = await change(db, probeId, data => { data.traceId = response.traceId; data.phase = 'accepted'; data.observations = data.observations.filter(value => value.traceId === response.traceId); });
  } catch {
    try { record = await change(db, probeId, data => { data.phase = submitting ? 'submission-unknown' : 'failed'; }); }
    catch { return { ...failure('MEDIA_RECOVERY_REQUIRED'), probeId }; }
  }
  return visible(record);
};
exports.queryMedia = async (cloud, openid, probeId) => {
  if (typeof openid !== 'string' || !openid) return failure('UNAUTHENTICATED');
  if (probeId !== undefined && !validId(probeId)) return failure('INVALID_PROBE');
  const { data } = await document(database(cloud)).get();
  if (!data || data.kind !== 'media-probe' || data.ownerKey !== ownerKey(openid) || (probeId && data.probeId !== probeId)) return failure('PROBE_UNAVAILABLE');
  return visible(data);
};
exports.finishMedia = async (cloud, openid, probeId) => {
  if (typeof openid !== 'string' || !openid) return failure('UNAUTHENTICATED');
  if (!validId(probeId)) return failure('INVALID_PROBE');
  const db = database(cloud);
  const locked = await db.runTransaction(async transaction => {
    const doc = document(transaction); const { data } = await doc.get();
    if (!data || data.kind !== 'media-probe' || data.ownerKey !== ownerKey(openid) || data.probeId !== probeId) return { error: 'PROBE_UNAVAILABLE' };
    const arrived = !!data.traceId && data.observations.some(item => item.traceId === data.traceId);
    const notStarted = data.phase === 'uploading' && data.uploadAttempted === false && data.fileID === '' && data.traceId === '';
    if (data.phase !== 'closing' && data.phase !== 'failed' && !notStarted && !arrived && Date.now() < data.expiresAt) return { error: 'MEDIA_PENDING' };
    data.phase = 'closing'; delete data._id; await doc.set({ data }); return { record: data };
  });
  if (locked.error) return failure(locked.error);
  const record = locked.record;
  const result = { ...visible(record), mediaPhase: 'closing' };
  let cleanupStage = 'validate-path';
  try {
    if (record.cloudPath !== `readiness-media/${probeId}.jpg`) throw Error('INVALID_PATH');
    if (record.uploadAttempted) {
      if (typeof record.fileID !== 'string' || !record.fileID.startsWith('cloud://') || !record.fileID.endsWith(`/${record.cloudPath}`)) throw Error('RECOVERY_REQUIRED');
      cleanupStage = 'delete-file';
      const removed = await cloud.deleteFile({ fileList: [record.fileID] }); const item = removed.fileList && removed.fileList[0];
      if (!item || removed.fileList.length !== 1 || item.fileID !== record.fileID || ![0, -503003].includes(item.status)) throw Error('DELETE_UNCONFIRMED');
      cleanupStage = 'verify-absence';
      let absent = false; let downloadError;
      try { await cloud.downloadFile({ fileID: record.fileID }); } catch (error) { downloadError = error; absent = !!error && (error.errCode === -503003 || error.code === 'STORAGE_FILE_NONEXIST' || signedDownloadStatus(error) === 404); }
      if (!absent) throw downloadError || Error('ABSENCE_UNCONFIRMED');
    }
    cleanupStage = 'remove-intent';
    await db.runTransaction(async transaction => {
      const doc = document(transaction); const { data } = await doc.get();
      if (!data || data.probeId !== probeId || data.phase !== 'closing') throw Error('STALE_PROBE');
      await doc.remove();
    });
    cleanupStage = 'verify-intent';
    const remaining = await db.collection(COLLECTION).where({ _id: ACTIVE }).count();
    if (remaining.total !== 0) throw Error('CLEANUP_UNCONFIRMED');
    return { ...result, mediaPhase: 'cleaned', mediaCleanupVerified: true };
  } catch (error) {
    const numeric = error && error.errCode;
    const symbolic = error && ['STORAGE_REQUEST_FAIL', 'STORAGE_FILE_NONEXIST', 'STORAGE_EXCEED_AUTHORITY'].includes(error.code) ? error.code : '';
    const code = symbolic || (Number.isSafeInteger(numeric) && Math.abs(numeric) < 1000000000 ? String(numeric) : '');
    const diagnostic = { stage: cleanupStage, code, httpStatus: signedDownloadStatus(error) };
    try {
      await db.runTransaction(async transaction => {
        const doc = document(transaction); const { data } = await doc.get();
        if (!data || data.probeId !== probeId || data.phase !== 'closing') return;
        data.cleanupDiagnostic = diagnostic; delete data._id; await doc.set({ data });
      });
    } catch { /* Retain the original closing intent even when diagnostics cannot be saved. */ }
    return { ...result, ok: false, code: 'MEDIA_RECOVERY_REQUIRED', mediaCleanupVerified: false, mediaCleanupStage: diagnostic.stage, mediaCleanupErrorCode: code, mediaCleanupHTTPStatus: diagnostic.httpStatus };
  }
};
