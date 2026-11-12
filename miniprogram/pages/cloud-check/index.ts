import { startMediaReadiness, queryMediaReadiness, finishMediaReadiness, MediaResult } from '../../services/media-readiness';
import { runCallbackIsolation } from '../../services/callback-isolation';
import { runtime } from '../../config/runtime';
import { developmentChecksAvailable, runCloudReadiness, runDatabaseReadiness, runStorageReadiness, runTextReadiness } from '../../services/cloud-readiness';
import { runPrivacyReadiness } from '../../services/privacy-readiness';

Page({
  data: { checksAllowed: false, mediaStatus: 'idle', mediaError: '', mediaResult: null as MediaResult | null, callbackStatus: 'idle', callbackError: '', callbackReason: '', callbackCode: '', textStatus: 'idle', textError: '', textSuggest: '', textTraceId: '', envId: '', status: 'idle', error: '', appId: '', nodeVersion: '', databaseStatus: 'idle', databaseError: '', databaseAppId: '', databaseNodeVersion: '', storageStatus: 'idle', storageError: '', storageAppId: '', storageNodeVersion: '', storageBytes: 0, storageBase64Bytes: 0, storageUploadMs: 0, storageDownloadMs: 0, storageServerMs: 0, storageRoundTripMs: 0, privacyStatus: 'idle', privacyError: '', privacyDownload: 'unknown', privacyURL: 'unknown', privacyUpload: 'unknown', privacyCloudCleanup: false, privacyLocalCleanup: false, privacyProbeId: '', privacyDownloadCode: '', privacyURLCode: '', privacyUploadCode: '', privacyDownloadNote: '', privacyURLReason: '' },
  onLoad() { const checksAllowed = developmentChecksAvailable(); this.setData({ checksAllowed, envId: checksAllowed ? runtime.cloudEnvId : '' }); },
  async onShow() { if (developmentChecksAvailable()) await this.onQueryMedia(); },
  async onCheck() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ status: 'checking', error: '', appId: '', nodeVersion: '' });
    try {
      const result = await runCloudReadiness();
      this.setData({ status: 'passed', appId: result.appId, nodeVersion: result.nodeVersion });
    } catch (error) { this.setData({ status: 'failed', error: (error as Error).message }); }
  },
  async onCheckDatabase() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ databaseStatus: 'checking', databaseError: '', databaseAppId: '', databaseNodeVersion: '' });
    try {
      const result = await runDatabaseReadiness();
      this.setData({ databaseStatus: 'passed', databaseAppId: result.appId, databaseNodeVersion: result.nodeVersion });
    } catch (error) { this.setData({ databaseStatus: 'failed', databaseError: (error as Error).message }); }
  },
  async onCheckStorage() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ storageStatus: 'checking', storageError: '', storageAppId: '', storageNodeVersion: '', storageBytes: 0, storageBase64Bytes: 0, storageUploadMs: 0, storageDownloadMs: 0, storageServerMs: 0, storageRoundTripMs: 0 });
    try {
      const result = await runStorageReadiness();
      this.setData({ storageStatus: 'passed', storageAppId: result.appId, storageNodeVersion: result.nodeVersion, storageBytes: result.bytes, storageBase64Bytes: result.base64Bytes, storageUploadMs: result.uploadMs, storageDownloadMs: result.downloadMs, storageServerMs: result.serverMs, storageRoundTripMs: result.roundTripMs });
    } catch (error) { this.setData({ storageStatus: 'failed', storageError: (error as Error).message }); }
  },
  async onCheckPrivacy() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ privacyStatus: 'checking', privacyError: '', privacyDownload: 'unknown', privacyURL: 'unknown', privacyUpload: 'unknown', privacyCloudCleanup: false, privacyLocalCleanup: false, privacyProbeId: '', privacyDownloadCode: '', privacyURLCode: '', privacyUploadCode: '', privacyDownloadNote: '', privacyURLReason: '' });
    try {
      const result = await runPrivacyReadiness();
      this.setData({ privacyStatus: result.passed ? 'passed' : 'failed', privacyError: result.error, privacyDownload: result.download, privacyURL: result.url, privacyUpload: result.upload, privacyCloudCleanup: result.cloudCleanupVerified, privacyLocalCleanup: result.localCleanupVerified, privacyProbeId: result.probeId || '', privacyDownloadCode: result.downloadCode || '', privacyURLCode: result.urlCode || '', privacyUploadCode: result.uploadCode || '', privacyDownloadNote: result.downloadNote || '', privacyURLReason: result.urlReason || '' });
    } catch (error) { this.setData({ privacyStatus: 'failed', privacyError: (error as Error).message }); }
  },
  async onCheckText() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ textStatus: 'checking', textError: '', textSuggest: '', textTraceId: '' });
    try {
      const result = await runTextReadiness();
      this.setData({ textStatus: result.passed ? 'passed' : 'completed', textSuggest: result.suggest, textTraceId: result.traceId });
    } catch (error) { this.setData({ textStatus: 'failed', textError: (error as Error).message }); }
  },
  async onCheckCallback() {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    this.setData({ callbackStatus: 'checking', callbackError: '', callbackReason: '', callbackCode: '' });
    try {
      const result = await runCallbackIsolation();
      this.setData({ callbackStatus: result.passed ? 'passed' : 'failed', callbackReason: result.reason, callbackCode: result.code });
    } catch (error) { this.setData({ callbackStatus: 'failed', callbackError: (error as Error).message }); }
  },
  async onStartMedia() { await this.runMedia('start'); },
  async onQueryMedia() { await this.runMedia('query'); },
  async onFinishMedia() { await this.runMedia('finish'); },
  async runMedia(action: 'start' | 'query' | 'finish') {
    if (!developmentChecksAvailable()) return;
    if (this.data.status === 'checking' || this.data.databaseStatus === 'checking' || this.data.storageStatus === 'checking' || this.data.privacyStatus === 'checking' || this.data.textStatus === 'checking' || this.data.callbackStatus === 'checking' || this.data.mediaStatus === 'checking') return;
    const previous = this.data.mediaResult;
    const probeId = previous?.probeId;
    if (action === 'finish' && !probeId) return;
    this.setData({ mediaStatus: 'checking', mediaError: '', mediaResult: null });
    try {
      const result = action === 'start' ? await startMediaReadiness() : action === 'finish' ? await finishMediaReadiness(probeId!) : await queryMediaReadiness();
      const status = !result ? 'idle' : result.mediaCleanupVerified ? 'cleaned' : ['failed', 'closing', 'submission-unknown', 'expired'].includes(result.mediaPhase) ? 'failed' : result.mediaCallbackArrived ? 'observed' : 'pending';
      this.setData({ mediaStatus: status, mediaResult: result });
    } catch (error) { this.setData({ mediaStatus: 'failed', mediaError: (error as Error).message, mediaResult: action === 'finish' ? previous : null }); }
  },

});
