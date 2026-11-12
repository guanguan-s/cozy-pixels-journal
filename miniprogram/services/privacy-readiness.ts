import { runtime } from '../config/runtime';
import { assertDevelopmentChecks, requestReadiness } from './cloud-readiness';

type AccessResult = 'denied' | 'allowed' | 'unknown';
function errorCode(error: unknown): string {
  const raw = (error as { errCode?: unknown } | null)?.errCode;
  if (typeof raw !== 'number' && !(typeof raw === 'string' && /^-?\d{1,9}$/.test(raw))) return '';
  const number = Number(raw);
  return Number.isSafeInteger(number) && Math.abs(number) < 1000000000 ? String(number) : '';
}
function denied(error: unknown): AccessResult {
  return errorCode(error) === '-503002' ? 'denied' : 'unknown';
}
function urlFailureReason(message: unknown): string {
  const text = typeof message === 'string' ? message.slice(0, 1000) : '';
  if (/no such file|not exist|not found|nonexist|不存在/i.test(text)) return '文件不存在';
  if (/network|timed?\s*out|timeout|网络|超时/i.test(text)) return '网络或超时';
  if (/\b(?:STORAGE_EXCEED_AUTHORITY|TCB_STORAGE_PERMISSION_DENIED|STORAGE_PERMISSION_DENIED|PERMISSION_DENIED)\b|(?:permission|access)\s+denied|无权限|权限不足|拒绝访问/i.test(text)) return '权限拒绝';
  return '未识别的取址错误';
}
function cleanupReason(error: unknown): string {
  const detail = error as { errCode?: unknown; errno?: unknown; errMsg?: unknown; message?: unknown } | null;
  const raw = detail?.errMsg ?? detail?.message;
  const text = typeof raw === 'string' ? raw.slice(0, 240) : '';
  const reason = /permission|not permitted|access denied|权限/i.test(text) ? '权限限制' : /no such file|not exist|ENOENT|不存在/i.test(text) ? '文件不存在' : /not support|不支持/i.test(text) ? 'API不支持' : '原因未确认';
  const code = errorCode({ errCode: detail?.errCode ?? detail?.errno });
  return `${reason}${code ? `（返回码 ${code}）` : ''}`;
}

export async function runPrivacyReadiness(): Promise<{ passed: boolean; download: AccessResult; url: AccessResult; upload: AccessResult; downloadCode: string; urlCode: string; uploadCode: string; downloadNote: string; urlReason: string; cloudCleanupVerified: boolean; localCleanupVerified: boolean; error: string; probeId: string }> {
  assertDevelopmentChecks();
  if (!wx.cloud || typeof wx.cloud.downloadFile !== 'function' || typeof wx.cloud.getTempFileURL !== 'function' || typeof wx.cloud.uploadFile !== 'function' || typeof wx.getFileSystemManager !== 'function' || !wx.env?.USER_DATA_PATH) throw new Error('当前基础库缺少私有权限检查能力');
  const fs = wx.getFileSystemManager();
  if (typeof fs.readFileSync !== 'function' || typeof fs.copyFileSync !== 'function' || typeof fs.unlinkSync !== 'function') throw new Error('当前基础库缺少测试文件管理能力');
  let imageBase64: string;
  try {
    const content = fs.readFileSync('assets/dev/readiness-512k.jpg', 'base64');
    if (typeof content !== 'string' || content.length !== 699052) throw new Error('INVALID_FIXTURE');
    imageBase64 = content;
  } catch { throw new Error('固定测试图读取失败，请重新编译项目'); }
  const prepared = await requestReadiness('privacyPrepare', { imageBase64 });
  const probeId = typeof prepared.probeId === 'string' && /^[a-f0-9]{32}$/.test(prepared.probeId) ? prepared.probeId : '';
  const result = { passed: false, download: 'unknown' as AccessResult, url: 'unknown' as AccessResult, upload: 'unknown' as AccessResult, downloadCode: '', urlCode: '', uploadCode: '', downloadNote: '', urlReason: '', cloudCleanupVerified: false, localCleanupVerified: true, error: '', probeId };
  if (prepared.ok !== true || !probeId) return { ...result, cloudCleanupVerified: prepared.privacyCleanupVerified === true, error: `测试文件准备未完成，请核对云函数与测试集合。${probeId ? ` 测试编号：${probeId}` : ''}` };
  const paths = new Map<string, string>();
  const cleanupProblems: string[] = [];
  let serverVerified = false;
  try {
    const cloudPath = `readiness-private/${probeId}.jpg`;
    const writePath = `readiness-private/${probeId}-write.jpg`;
    if (prepared.privacyProtocolVersion !== 1 || prepared.positiveControlVerified !== true || prepared.cloudPath !== cloudPath || prepared.writePath !== writePath || typeof prepared.fileID !== 'string' || !prepared.fileID.startsWith('cloud://') || !prepared.fileID.endsWith(`/${cloudPath}`)) throw new Error('INVALID_PROTOCOL');
    const localPath = `${wx.env.USER_DATA_PATH}/readiness-private-${probeId}.jpg`;
    paths.set(localPath, '上传副本');
    fs.copyFileSync('assets/dev/readiness-512k.jpg', localPath);
    try {
      const read = await wx.cloud.downloadFile({ fileID: prepared.fileID, config: { env: runtime.cloudEnvId } });
      result.download = 'allowed';
      if (typeof read.tempFilePath === 'string' && read.tempFilePath) paths.set(read.tempFilePath, '下载临时文件');
      else { result.localCleanupVerified = false; cleanupProblems.push('下载临时文件：未返回路径'); }
    } catch (error) { result.download = denied(error); result.downloadCode = errorCode(error); }
    try {
      const response = await wx.cloud.getTempFileURL({ fileList: [prepared.fileID], config: { env: runtime.cloudEnvId } });
      const item = response.fileList?.find(file => file.fileID === prepared.fileID);
      result.urlCode = errorCode({ errCode: item?.status });
      result.urlReason = item?.tempFileURL ? '' : urlFailureReason(item?.errMsg);
      result.url = item?.tempFileURL ? 'allowed' : result.urlCode === '-503002' || (result.urlCode === '1' && result.urlReason === '权限拒绝') ? 'denied' : 'unknown';
      if (result.url === 'denied') result.urlReason = '权限拒绝';
    } catch (error) { result.url = denied(error); result.urlCode = errorCode(error); result.urlReason = result.url === 'denied' ? '权限拒绝' : '未确认的取址错误'; }
    // The client SDK uses -403003 for an empty download URL, not a permission code.
    // Require explicit URL permission denial for this same existing control file.
    if (result.download === 'unknown' && result.downloadCode === '-403003' && result.url === 'denied') {
      result.download = 'denied'; result.downloadNote = '同文件取址权限拒绝交叉验证';
    }
    try {
      await wx.cloud.uploadFile({ cloudPath: writePath, filePath: localPath, config: { env: runtime.cloudEnvId } });
      result.upload = 'allowed';
    } catch (error) { result.upload = denied(error); result.uploadCode = errorCode(error); }
  } catch { result.error = '检查准备或本地操作未完成，请核对云函数版本和测试文件'; }
  finally {
    for (const [path, origin] of paths) {
      try { fs.unlinkSync(path); } catch (error) { result.localCleanupVerified = false; cleanupProblems.push(`${origin}：${cleanupReason(error)}`); }
    }
    try {
      const finished = await requestReadiness('privacyFinish', { probeId });
      result.cloudCleanupVerified = finished.probeId === probeId && finished.privacyProtocolVersion === 1 && finished.privacyCleanupVerified === true;
      serverVerified = finished.ok === true && finished.positiveControlVerified === true && result.cloudCleanupVerified;
    } catch { result.cloudCleanupVerified = false; }
  }
  result.passed = !result.error && result.download === 'denied' && result.url === 'denied' && result.upload === 'denied' && result.localCleanupVerified && serverVerified;
  if (!result.passed) {
    if (!result.cloudCleanupVerified || !result.localCleanupVerified) result.error = '测试文件清理未确认，请按操作说明核对残留';
    else if (!serverVerified) result.error = '服务端文件对照未通过或探针已过期，不能确认权限';
    else if (!result.error) result.error = '存在直接访问被允许或未确认拒绝的操作，请核对存储规则与错误类型';
    if (cleanupProblems.length) result.error += `；本地清理：${cleanupProblems.join('；')}`;
    result.error += `。测试编号：${probeId}`;
  }
  return result;
}
