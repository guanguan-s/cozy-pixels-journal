exports.checkCallbackControl = async cloud => {
  const base = { callbackProtocolVersion: 1, callbackControlVerified: false };
  try {
    const response = await cloud.callFunction({ name: 'readiness-media-callback', data: { action: 'isolationControl' } });
    const result = response && response.result;
    const verified = result && result.service === 'wechatmini-media-callback' && result.callbackProtocolVersion === 1 && result.ok === false && ['CLIENT_SOURCE_REJECTED', 'SOURCE_UNCONFIRMED'].includes(result.code);
    return { ...base, ok: !!verified, callbackControlVerified: !!verified };
  } catch { return { ...base, ok: false }; }
};
