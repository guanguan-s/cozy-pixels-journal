import { assertDevelopmentChecks, requestReadiness } from './cloud-readiness';

export type MediaResult = { mediaCleanupStage?: string; mediaCleanupErrorCode?: string; mediaCleanupHTTPStatus?: number; mediaDiagnosticStage?: string; mediaDiagnosticSource?: string; mediaDiagnosticTraceMatched?: boolean; probeId: string; mediaPhase: string; mediaAccepted: boolean; mediaTraceId: string; mediaExpiresAt: number; mediaCallbackArrived: boolean; mediaSource: string; mediaSourceConfirmed: boolean; mediaSuggest: string; mediaErrorCode: string; mediaPassed: boolean; mediaCleanupVerified: boolean };
const validId = (id: string) => /^[a-f0-9]{32}$/.test(id);
async function requestMedia(action: 'mediaStart' | 'mediaQuery' | 'mediaFinish', payload: Record<string, string>): Promise<MediaResult | null> {
  let response;
  try { response = await requestReadiness(action, payload); }
  catch { throw new Error('图片检查请求未完成，请先点“恢复／查询图片审核”，不要重复提交。'); }
  if (action === 'mediaQuery' && response.mediaProtocolVersion === 1 && response.code === 'PROBE_UNAVAILABLE') return null;
  if (response.mediaProtocolVersion !== 1) throw new Error('图片审核协议未通过，请重新部署 readiness。');
  const reasons: Record<string, string> = { MEDIA_BUSY: '已有其他身份的检查占位，请先由原检查者回收。', MEDIA_PENDING: '审核仍在处理中；回调到达或35分钟过期后再清理。', PROBE_UNAVAILABLE: '检查已关闭或代次不符，请恢复查询。', MEDIA_RECOVERY_REQUIRED: '清理或提交状态未确认，请按图片审核操作说明核对专用测试资源。', INVALID_TEST_IMAGE: '固定测试图校验失败，请重新编译。' };
  if (response.ok !== true && response.code !== 'MEDIA_RECOVERY_REQUIRED') throw new Error(reasons[response.code || ''] || '图片审核未完成，请核对部署后恢复查询。');
  if (typeof response.probeId !== 'string' || !validId(response.probeId) || !['uploading', 'submitting', 'accepted', 'submission-unknown', 'failed', 'closing', 'expired', 'cleaned'].includes(response.mediaPhase || '') || typeof response.mediaExpiresAt !== 'number' || !Number.isFinite(response.mediaExpiresAt) || typeof response.mediaAccepted !== 'boolean' || typeof response.mediaCallbackArrived !== 'boolean' || response.mediaSourceConfirmed !== false || response.mediaPassed !== false || typeof response.mediaCleanupVerified !== 'boolean' || typeof response.mediaTraceId !== 'string' || (response.mediaTraceId !== '' && !/^[A-Za-z0-9_-]{1,128}$/.test(response.mediaTraceId)) || typeof response.mediaSource !== 'string' || (response.mediaSource !== '' && !/^[a-zA-Z0-9_, -]{1,128}$/.test(response.mediaSource)) || !['', 'pass', 'review', 'risky'].includes(response.mediaSuggest || '') || typeof response.mediaErrorCode !== 'string' || (response.mediaErrorCode !== '' && !/^-?\d{1,9}$/.test(response.mediaErrorCode))) throw new Error('图片审核结果不完整，请恢复查询或核对云函数版本。');
  if (response.mediaAccepted !== !!response.mediaTraceId || (response.mediaCallbackArrived && (!response.mediaAccepted || !response.mediaSource || !response.mediaErrorCode)) || (response.mediaCleanupVerified && response.mediaPhase !== 'cleaned')) throw new Error('图片审核结果矛盾，请核对云函数版本。');
  if (response.mediaDiagnosticStage !== undefined && (!['', 'source-missing', 'source-invalid', 'event-rejected', 'app-rejected', 'version-rejected', 'trace-rejected', 'error-rejected', 'result-rejected', 'validated'].includes(response.mediaDiagnosticStage) || typeof response.mediaDiagnosticSource !== 'string' || (response.mediaDiagnosticSource !== '' && !/^[a-zA-Z0-9_, -]{1,128}$/.test(response.mediaDiagnosticSource)) || typeof response.mediaDiagnosticTraceMatched !== 'boolean')) throw new Error('接收器诊断协议未通过，请核对部署版本。');
  if (response.mediaCleanupStage !== undefined && (!['', 'validate-path', 'delete-file', 'verify-absence', 'remove-intent', 'verify-intent'].includes(response.mediaCleanupStage) || typeof response.mediaCleanupErrorCode !== 'string' || (response.mediaCleanupErrorCode !== '' && !['STORAGE_REQUEST_FAIL', 'STORAGE_FILE_NONEXIST', 'STORAGE_EXCEED_AUTHORITY'].includes(response.mediaCleanupErrorCode) && !/^-?\d{1,9}$/.test(response.mediaCleanupErrorCode)) || typeof response.mediaCleanupHTTPStatus !== 'number' || !Number.isInteger(response.mediaCleanupHTTPStatus) || (response.mediaCleanupHTTPStatus !== 0 && (response.mediaCleanupHTTPStatus < 100 || response.mediaCleanupHTTPStatus > 599)))) throw new Error('INVALID_CLEANUP_DIAGNOSTIC');
  return response as MediaResult;
}
export async function startMediaReadiness(): Promise<MediaResult | null> {
  assertDevelopmentChecks();
  let imageBase64;
  try { imageBase64 = wx.getFileSystemManager().readFileSync('assets/dev/readiness-512k.jpg', 'base64'); if (typeof imageBase64 !== 'string' || imageBase64.length !== 699052) throw Error(); }
  catch { throw new Error('固定合成测试图读取失败，请重新编译。'); }
  return requestMedia('mediaStart', { imageBase64 });
}
export async function queryMediaReadiness(): Promise<MediaResult | null> { return requestMedia('mediaQuery', {}); }
export async function finishMediaReadiness(probeId: string): Promise<MediaResult | null> {
  if (!validId(probeId)) throw new Error('测试编号不完整，请先恢复查询。');
  return requestMedia('mediaFinish', { probeId });
}
