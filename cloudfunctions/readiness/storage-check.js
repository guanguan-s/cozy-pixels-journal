const { randomBytes, createHash } = require('node:crypto');
const BYTES = 524288;
const FIXTURE_HASH = '1d140e7d8b9b180f93ab3d8754f0d25e6aab7a13a9df3bcd4e7dcc56c51fa249';

function testImage(imageBase64) {
  if (typeof imageBase64 !== 'string' || imageBase64.length !== 699052 || !/^[A-Za-z0-9+/]+=$/.test(imageBase64)) return null;
  const image = Buffer.from(imageBase64, 'base64');
  return image.length === BYTES && image.toString('base64') === imageBase64 && createHash('sha256').update(image).digest('hex') === FIXTURE_HASH ? image : null;
}
exports.testImage = testImage;

exports.checkStorage = async (cloud, imageBase64) => {
  const image = testImage(imageBase64);
  if (!image) return { ok: false, code: 'INVALID_TEST_IMAGE' };

  const probeId = randomBytes(16).toString('hex');
  const cloudPath = `readiness-storage/${probeId}.jpg`;
  const collection = cloud.database().collection('readiness_probes');
  const intent = collection.doc(probeId);
  const checks = { uploadVerified: false, downloadVerified: false, storageCleanupVerified: false };
  const started = Date.now();
  let stage = 'storage-intent';
  let failedStage = '';
  let uploadAttempted = false;
  let fileID = '';
  let content;
  let uploadMs = 0;
  let downloadMs = 0;
  try {
    await intent.set({ data: { kind: 'storage-probe', cloudPath, createdAt: started, phase: 'reserved' } });
    stage = 'storage-upload';
    const uploadStarted = Date.now();
    uploadAttempted = true;
    const upload = await cloud.uploadFile({ cloudPath, fileContent: image });
    if (typeof upload.fileID !== 'string' || !upload.fileID.startsWith('cloud://') || !upload.fileID.endsWith(`/${cloudPath}`)) throw new Error('INVALID_UPLOAD_RESULT');
    fileID = upload.fileID;
    uploadMs = Date.now() - uploadStarted;
    checks.uploadVerified = true;
    stage = 'storage-metadata';
    await intent.update({ data: { phase: 'uploaded', fileID } });

    stage = 'storage-download';
    const downloadStarted = Date.now();
    const download = await cloud.downloadFile({ fileID });
    if (!Buffer.isBuffer(download.fileContent) || !download.fileContent.equals(image)) throw new Error('CONTENT_MISMATCH');
    content = download.fileContent;
    downloadMs = Date.now() - downloadStarted;
    checks.downloadVerified = true;
  } catch {
    failedStage = stage;
  } finally {
    let fileCleaned = !uploadAttempted;
    if (fileID) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await cloud.deleteFile({ fileList: [fileID] });
          if (result.fileList.length === 1 && result.fileList[0].fileID === fileID && result.fileList[0].status === 0) { fileCleaned = true; break; }
        } catch { /* Retry once, retain intent if deletion cannot be confirmed. */ }
      }
    }
    if (fileCleaned) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try { await intent.remove(); break; } catch { /* Verify absence below. */ }
      }
      try { checks.storageCleanupVerified = (await collection.where({ _id: probeId }).count()).total === 0; } catch { /* Unconfirmed cleanup remains failed. */ }
    }
    if (!checks.storageCleanupVerified) failedStage = 'storage-cleanup';
  }
  const ok = !failedStage;
  return { ok, storageProtocolVersion: 1, storageVerified: ok, ...checks,
    ...(ok ? { bytes: BYTES, imageBase64: content.toString('base64'), uploadMs, downloadMs, serverMs: Date.now() - started } : { code: 'STORAGE_CHECK_FAILED', stage: failedStage, probeId, cleanupPath: cloudPath }) };
};
