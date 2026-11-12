import { runtime } from '../config/runtime';
import { requestReadiness } from './cloud-readiness';

export async function runCallbackIsolation(): Promise<{ passed: boolean; reason: string; code: string }> {
  const control = await requestReadiness('callbackControl');
  if (control.ok !== true || control.callbackProtocolVersion !== 1 || control.callbackControlVerified !== true) throw new Error('接收函数存在对照未通过，请先部署 readiness-media-callback 与 readiness');
  try {
    await wx.cloud.callFunction({ name: 'readiness-media-callback', config: { env: runtime.cloudEnvId }, data: { MsgType: 'event', Event: 'wxa_media_check', appid: wx.getAccountInfoSync().miniProgram.appId, version: 2, trace_id: 'synthetic-forgery-v1', errcode: 0, result: { suggest: 'pass' }, SOURCE: 'forged-trusted' } });
    return { passed: false, reason: '客户端调用到达接收函数，平台隔离未通过', code: '' };
  } catch (error) {
    const detail = error as { errCode?: unknown; errMsg?: unknown } | null;
    const message = typeof detail?.errMsg === 'string' ? detail.errMsg.slice(0, 2000) : '';
    const denied = /\b(?:FUNCTIONS_)?PERMISSION_DENIED\b/.test(message) && !/not[ _]found|not[ _]exist|network|timed?\s*out|timeout|不存在|网络|超时/i.test(message);
    const raw = detail?.errCode;
    const code = typeof raw === 'number' && Number.isSafeInteger(raw) && Math.abs(raw) < 1000000000 ? String(raw) : '';
    return { passed: denied, reason: denied ? '平台权限拒绝' : '未确认平台权限拒绝，请核对函数权限与实际错误类型', code };
  }
}
