const SAMPLE = '今天一起散步，记录平凡的小日子。';

function errorCode(error) {
  const code = error && error.errCode;
  return Number.isSafeInteger(code) && Math.abs(code) < 1000000000 ? String(code) : '';
}

exports.checkText = async (cloud, openid) => {
  const base = { textProtocolVersion: 1, textSample: 'diary-synthetic-v1', textVersion: 2, textScene: 4, textVerified: false };
  if (!cloud.openapi || !cloud.openapi.security || typeof cloud.openapi.security.msgSecCheck !== 'function') return { ...base, ok: false, textErrorCode: '', textStage: 'capability' };
  try {
    const response = await cloud.openapi.security.msgSecCheck({ openid, content: SAMPLE, version: 2, scene: 4 });
    if (!response || response.errCode !== 0) return { ...base, ok: false, textErrorCode: errorCode(response), textStage: 'api' };
    if (!response.result || !['pass', 'review', 'risky'].includes(response.result.suggest) || typeof response.traceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(response.traceId)) return { ...base, ok: false, textErrorCode: '', textStage: 'protocol' };
    return { ...base, ok: true, textVerified: true, textSuggest: response.result.suggest, textTraceId: response.traceId };
  } catch (error) {
    return { ...base, ok: false, textErrorCode: errorCode(error), textStage: 'api' };
  }
};
