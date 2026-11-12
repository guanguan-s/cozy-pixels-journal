const { randomBytes } = require('node:crypto');
const COLLECTION = 'readiness_probes';

exports.checkDatabase = async db => {
  const probeId = randomBytes(16).toString('hex');
  const ids = [`${probeId}-a`, `${probeId}-b`];
  const checks = { readWriteVerified: false, commitVerified: false, rollbackVerified: false, cleanupVerified: false };
  let stage = 'read-write';
  let failedStage = '';
  const value = number => ({ probeId, value: number, createdAt: Date.now() });
  async function readValues(source, expected) {
    for (const id of ids) {
      const { data } = await source.collection(COLLECTION).doc(id).get();
      if (!data || data.probeId !== probeId || data.value !== expected) throw new Error('PROBE_MISMATCH');
    }
  }
  try {
    for (const id of ids) await db.collection(COLLECTION).doc(id).set({ data: value(0) });
    await readValues(db, 0);
    checks.readWriteVerified = true;

    stage = 'commit';
    await db.runTransaction(async transaction => {
      await readValues(transaction, 0);
      for (const id of ids) await transaction.collection(COLLECTION).doc(id).set({ data: value(1) });
    });
    await readValues(db, 1);
    checks.commitVerified = true;

    stage = 'rollback';
    const transaction = await db.startTransaction();
    try {
      await readValues(transaction, 1);
      for (const id of ids) await transaction.collection(COLLECTION).doc(id).set({ data: value(2) });
    } finally {
      await transaction.rollback();
    }
    await readValues(db, 1);
    checks.rollbackVerified = true;
  } catch {
    failedStage = stage;
  } finally {
    for (const id of ids) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try { await db.collection(COLLECTION).doc(id).remove(); break; } catch { /* Retry once; verify remaining records below. */ }
      }
    }
    try {
      const result = await db.collection(COLLECTION).where({ probeId }).count();
      checks.cleanupVerified = result.total === 0;
    } catch { checks.cleanupVerified = false; }
    if (!checks.cleanupVerified) failedStage = 'cleanup';
  }
  const ok = !failedStage;
  return { ok, protocolVersion: 1, databaseVerified: ok, ...checks,
    ...(ok ? {} : { code: 'DATABASE_CHECK_FAILED', stage: failedStage, probeId }) };
};
