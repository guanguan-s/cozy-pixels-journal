const { randomBytes, createHash } = require('node:crypto');
const { testImage } = require('./storage-check');
const ownerKey = openid => createHash('sha256').update(openid).digest('hex');

async function cleanProbe(cloud, collection, probeId, record, uploadAttempted = true) {
  if (uploadAttempted && !record.fileID) return false;
  let filesCleaned = true;
  for (const fileID of [record.fileID, record.writeFileID].filter(Boolean)) {
    let removed = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await cloud.deleteFile({ fileList: [fileID] });
        const item = result.fileList[0];
        if (result.fileList.length === 1 && item.fileID === fileID && (item.status === 0 || item.status === -503003)) { removed = true; break; }
      } catch { /* Preserve intent unless every reserved target is confirmed gone. */ }
    }
    if (!removed) filesCleaned = false;
  }
  if (!filesCleaned) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await collection.doc(probeId).remove(); break; } catch { /* Verify with count below. */ }
  }
  try { return (await collection.where({ _id: probeId }).count()).total === 0; } catch { return false; }
}

exports.preparePrivacy = async (cloud, openid, imageBase64) => {
  if (typeof openid !== 'string' || !openid) return { ok: false, code: 'UNAUTHENTICATED' };
  const image = testImage(imageBase64);
  if (!image) return { ok: false, code: 'INVALID_TEST_IMAGE' };
  const probeId = randomBytes(16).toString('hex');
  const cloudPath = `readiness-private/${probeId}.jpg`;
  const writePath = `readiness-private/${probeId}-write.jpg`;
  const record = { kind: 'privacy-probe', ownerKey: ownerKey(openid), cloudPath, writePath, createdAt: Date.now(), expiresAt: Date.now() + 300000, phase: 'reserved', fileID: '', writeFileID: '' };
  const collection = cloud.database({ throwOnNotFound: false }).collection('readiness_probes');
  let uploadAttempted = false;
  let stage = 'privacy-intent';
  try {
    await collection.doc(probeId).set({ data: record });
    stage = 'privacy-upload';
    uploadAttempted = true;
    const result = await cloud.uploadFile({ cloudPath, fileContent: image });
    if (typeof result.fileID !== 'string' || !result.fileID.startsWith('cloud://') || !result.fileID.endsWith(`/${cloudPath}`)) throw new Error('INVALID_UPLOAD');
    record.fileID = result.fileID;
    record.writeFileID = result.fileID.slice(0, -cloudPath.length) + writePath;
    record.phase = 'ready';
    stage = 'privacy-metadata';
    await collection.doc(probeId).update({ data: { fileID: record.fileID, writeFileID: record.writeFileID, phase: 'ready' } });
    stage = 'privacy-control';
    const read = await cloud.downloadFile({ fileID: record.fileID });
    if (!Buffer.isBuffer(read.fileContent) || !read.fileContent.equals(image)) throw new Error('INVALID_CONTROL');
    return { ok: true, privacyProtocolVersion: 1, positiveControlVerified: true, probeId, cloudPath, writePath, fileID: record.fileID };
  } catch {
    const cleaned = await cleanProbe(cloud, collection, probeId, record, uploadAttempted);
    return { ok: false, code: 'PRIVACY_CHECK_FAILED', privacyProtocolVersion: 1, stage: cleaned ? stage : 'privacy-cleanup', probeId, privacyCleanupVerified: cleaned };
  }
};

exports.finishPrivacy = async (cloud, openid, probeId) => {
  if (typeof openid !== 'string' || !openid) return { ok: false, code: 'UNAUTHENTICATED' };
  if (typeof probeId !== 'string' || !/^[a-f0-9]{32}$/.test(probeId)) return { ok: false, code: 'INVALID_PROBE' };
  const collection = cloud.database({ throwOnNotFound: false }).collection('readiness_probes');
  const { data: record } = await collection.doc(probeId).get();
  if (!record || record.kind !== 'privacy-probe' || record.ownerKey !== ownerKey(openid)) return { ok: false, code: 'PROBE_UNAVAILABLE' };
  const cloudPath = `readiness-private/${probeId}.jpg`;
  const writePath = `readiness-private/${probeId}-write.jpg`;
  if (record.cloudPath !== cloudPath || record.writePath !== writePath || typeof record.fileID !== 'string' || !record.fileID.startsWith('cloud://') || !record.fileID.endsWith(`/${cloudPath}`) || record.writeFileID !== record.fileID.slice(0, -cloudPath.length) + writePath) return { ok: false, code: 'PROBE_RECOVERY_REQUIRED', probeId };
  let control = false;
  if (Number.isFinite(record.expiresAt) && Date.now() <= record.expiresAt) {
    try {
      const read = await cloud.downloadFile({ fileID: record.fileID });
      control = Buffer.isBuffer(read.fileContent) && !!testImage(read.fileContent.toString('base64'));
    } catch { /* Missing or unreadable control is not evidence of denied client access. */ }
  }
  const cleaned = await cleanProbe(cloud, collection, probeId, record);
  return { ok: control && cleaned, privacyProtocolVersion: 1, positiveControlVerified: control, privacyCleanupVerified: cleaned, probeId,
    ...(!control || !cleaned ? { code: 'PRIVACY_CHECK_FAILED', stage: cleaned ? 'privacy-control' : 'privacy-cleanup' } : {}) };
};
