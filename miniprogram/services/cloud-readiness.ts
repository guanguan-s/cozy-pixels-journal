import { runtime } from '../config/runtime';

export function developmentChecksAvailable(): boolean {
  try { return !!runtime.cloudEnvId && wx.getAccountInfoSync().miniProgram.envVersion === 'develop'; }
  catch { return false; }
}

export function assertDevelopmentChecks(): void {
  if (!developmentChecksAvailable()) throw new Error('开发环境检查仅在开发版可用。');
}

type ReadinessResult = {
  mediaCleanupStage?: string; mediaCleanupErrorCode?: string; mediaCleanupHTTPStatus?: number;
  mediaDiagnosticStage?: string; mediaDiagnosticSource?: string; mediaDiagnosticTraceMatched?: boolean;
  code?: string; mediaProtocolVersion?: number; mediaPhase?: string; mediaAccepted?: boolean; mediaTraceId?: string; mediaExpiresAt?: number; mediaCallbackArrived?: boolean; mediaSource?: string; mediaSourceConfirmed?: boolean; mediaSuggest?: string; mediaErrorCode?: string; mediaPassed?: boolean; mediaCleanupVerified?: boolean;
  ok?: boolean; service?: string; identityVerified?: boolean; appId?: string; nodeVersion?: string;
  protocolVersion?: number; databaseVerified?: boolean; readWriteVerified?: boolean;
  commitVerified?: boolean; rollbackVerified?: boolean; cleanupVerified?: boolean; stage?: string; probeId?: string;
  storageProtocolVersion?: number; storageVerified?: boolean; uploadVerified?: boolean; downloadVerified?: boolean;
  storageCleanupVerified?: boolean; bytes?: number; imageBase64?: string; uploadMs?: number; downloadMs?: number; serverMs?: number;
  callbackProtocolVersion?: number; callbackControlVerified?: boolean;
  textProtocolVersion?: number; textVerified?: boolean; textSample?: string; textVersion?: number; textScene?: number; textSuggest?: string; textTraceId?: string; textErrorCode?: string; textStage?: string;
  privacyProtocolVersion?: number; positiveControlVerified?: boolean; privacyCleanupVerified?: boolean; cloudPath?: string; writePath?: string; fileID?: string;
};

export async function requestReadiness(action: 'identity' | 'database' | 'storage' | 'privacyPrepare' | 'privacyFinish' | 'text' | 'callbackControl' | 'mediaStart' | 'mediaQuery' | 'mediaFinish', payload: Record<string, string> = {}): Promise<ReadinessResult> {
  assertDevelopmentChecks();
  if (!runtime.cloudEnvId) throw new Error('尚未配置云环境');
  if (!wx.cloud || typeof wx.cloud.init !== 'function' || typeof wx.cloud.callFunction !== 'function') throw new Error('当前基础库不支持云开发');
  try {
    wx.cloud.init({ env: runtime.cloudEnvId, traceUser: false });
    const response = await wx.cloud.callFunction({ name: 'readiness', config: { env: runtime.cloudEnvId }, data: { ...payload, action } });
    const result = response.result as ReadinessResult | null;
    const appId = wx.getAccountInfoSync().miniProgram.appId;
    if (!result || result.service !== 'wechatmini-readiness' || result.identityVerified !== true || !appId || result.appId !== appId || typeof result.nodeVersion !== 'string' || !result.nodeVersion) {
      throw new Error('云身份检查未通过');
    }
    return result;
  } catch {
    throw new Error('云检查未完成，请确认环境关联、readiness 函数部署、开发者权限及网络后重试。');
  }
}

export async function runCloudReadiness(): Promise<{ appId: string; nodeVersion: string }> {
  const result = await requestReadiness('identity');
  if (result.ok !== true) throw new Error('云身份检查未通过，请重新部署 readiness 后重试。');
  return { appId: result.appId!, nodeVersion: result.nodeVersion! };
}

export async function runDatabaseReadiness(): Promise<{ appId: string; nodeVersion: string }> {
  const result = await requestReadiness('database');
  if (result.ok !== true || result.protocolVersion !== 1 || result.databaseVerified !== true || result.readWriteVerified !== true || result.commitVerified !== true || result.rollbackVerified !== true || result.cleanupVerified !== true) {
    const stages: Record<string, string> = { 'read-write': '写入和读回', commit: '事务提交', rollback: '事务回滚', cleanup: '测试数据清理' };
    const stage = typeof result.stage === 'string' && Object.prototype.hasOwnProperty.call(stages, result.stage) ? stages[result.stage] : '结果协议（请重新上传 readiness）';
    const probe = typeof result.probeId === 'string' && /^[a-f0-9]{32}$/.test(result.probeId) ? ` 测试编号：${result.probeId}。` : '';
    throw new Error(`数据库检查未通过：${stage}。${probe} 请按项目云连接操作说明检查；异常中断时需核对测试集合残留。`);
  }
  return { appId: result.appId!, nodeVersion: result.nodeVersion! };
}

export async function runStorageReadiness(): Promise<{ appId: string; nodeVersion: string; bytes: number; base64Bytes: number; uploadMs: number; downloadMs: number; serverMs: number; roundTripMs: number }> {
  assertDevelopmentChecks();
  if (typeof wx.getFileSystemManager !== 'function' || typeof wx.base64ToArrayBuffer !== 'function') throw new Error('当前基础库不支持读取测试图片');
  let imageBase64: string;
  let original: Uint8Array;
  try {
    const local = wx.getFileSystemManager().readFileSync('assets/dev/readiness-512k.jpg', 'base64');
    if (typeof local !== 'string' || local.length !== 699052) throw new Error('INVALID_FIXTURE');
    imageBase64 = local;
    original = new Uint8Array(wx.base64ToArrayBuffer(local));
    if (original.length !== 524288) throw new Error('INVALID_FIXTURE');
  } catch { throw new Error('固定测试图读取失败，请重新编译项目后重试'); }
  const started = Date.now();
  const result = await requestReadiness('storage', { imageBase64 });
  if (result.ok !== true || result.storageProtocolVersion !== 1 || result.storageVerified !== true || result.uploadVerified !== true || result.downloadVerified !== true || result.storageCleanupVerified !== true) {
    const stages: Record<string, string> = { 'storage-intent': '登记测试记录', 'storage-upload': '上传', 'storage-metadata': '登记文件结果', 'storage-download': '读回比对', 'storage-cleanup': '清理测试文件或记录' };
    const stage = typeof result.stage === 'string' && Object.prototype.hasOwnProperty.call(stages, result.stage) ? stages[result.stage] : '结果协议（请重新上传 readiness）';
    const probe = typeof result.probeId === 'string' && /^[a-f0-9]{32}$/.test(result.probeId) ? ` 测试编号：${result.probeId}。` : '';
    throw new Error(`图片传输检查未通过：${stage}。${probe} 请按图片检查操作说明核对专用测试文件与记录。`);
  }
  if (result.bytes !== 524288 || typeof result.imageBase64 !== 'string' || result.imageBase64.length !== 699052 || [result.uploadMs, result.downloadMs, result.serverMs].some(value => typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 0)) throw new Error('图片检查结果不完整，请重新部署 readiness 后重试');
  let returned: Uint8Array;
  try { returned = new Uint8Array(wx.base64ToArrayBuffer(result.imageBase64)); } catch { throw new Error('返回图片无法解码，检查未通过'); }
  if (returned.length !== original.length || returned.some((value, index) => value !== original[index])) throw new Error('返回图片与原图不一致，检查未通过');
  return { appId: result.appId!, nodeVersion: result.nodeVersion!, bytes: result.bytes, base64Bytes: imageBase64.length, uploadMs: result.uploadMs!, downloadMs: result.downloadMs!, serverMs: result.serverMs!, roundTripMs: Date.now() - started };
}

export async function runTextReadiness(): Promise<{ passed: boolean; suggest: string; traceId: string }> {
  const result = await requestReadiness('text');
  if (result.ok !== true) {
    const code = typeof result.textErrorCode === 'string' && /^-?\d{1,9}$/.test(result.textErrorCode) ? result.textErrorCode : '';
    const reasons: Record<string, string> = { '45009': '当日调用额度已用完，请勿连续重试', '44991': '调用过于频繁，请稍后再试', '61010': '请先在微信中访问本小程序再检查', '48001': '接口未授权，请核对账号能力与函数权限' };
    const reason = code && reasons[code] ? reasons[code] : '请核对 readiness 部署、接口权限与网络';
    throw new Error(`文本安全检查未完成：${reason}${code ? `（返回码 ${code}）` : ''}`);
  }
  if (result.textProtocolVersion !== 1 || result.textVerified !== true || result.textSample !== 'diary-synthetic-v1' || result.textVersion !== 2 || result.textScene !== 4 || !['pass', 'review', 'risky'].includes(result.textSuggest || '') || typeof result.textTraceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(result.textTraceId)) throw new Error('文本安全结果协议未通过，请重新上传 readiness 后检查');
  return { passed: result.textSuggest === 'pass', suggest: result.textSuggest!, traceId: result.textTraceId };
}
