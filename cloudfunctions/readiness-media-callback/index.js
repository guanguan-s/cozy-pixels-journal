const cloud = require('wx-server-sdk');
const APP_ID = 'wx7f02dd2e11a071cb';

exports.main = async (event = {}) => {
  const base = { ok: false, service: 'wechatmini-media-callback', callbackProtocolVersion: 1 };
  try {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const context = cloud.getWXContext();
    const source = typeof context.SOURCE === 'string' ? context.SOURCE : '';
    if (source.split(',').some(part => ['wx_client', 'wx_devtools', 'wx_localdebug'].includes(part.trim()))) return { ...base, code: 'CLIENT_SOURCE_REJECTED' };
    if (!event || typeof event !== 'object' || !['MsgType', 'Event', 'trace_id', 'traceId', 'data'].some(key => Object.prototype.hasOwnProperty.call(event, key))) return { ...base, code: 'SOURCE_UNCONFIRMED' };
    const sourceValid = /^[a-zA-Z0-9_, -]{1,128}$/.test(source) && !!source.trim();
    const traceValid = typeof event.trace_id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(event.trace_id);
    const suggest = event.result && event.result.suggest;
    const stage = !source ? 'source-missing' : !sourceValid ? 'source-invalid'
      : event.MsgType !== 'event' || event.Event !== 'wxa_media_check' ? 'event-rejected'
      : event.appid !== APP_ID || (context.APPID && context.APPID !== APP_ID) ? 'app-rejected'
      : event.version !== 2 ? 'version-rejected' : !traceValid ? 'trace-rejected'
      : !Number.isSafeInteger(event.errcode) || Math.abs(event.errcode) >= 1000000000 ? 'error-rejected'
      : event.errcode === 0 && !['pass', 'review', 'risky'].includes(suggest) ? 'result-rejected' : 'validated';
    // Diagnostics are bounded observations, never authentication or an audit verdict.
    await cloud.database({ throwOnNotFound: false }).runTransaction(async transaction => {
      const doc = transaction.collection('readiness_probes').doc('media-active'); const { data } = await doc.get();
      if (!data || data.kind !== 'media-probe' || Date.now() >= data.expiresAt || !['submitting', 'accepted'].includes(data.phase)) return;
      const traceMatched = !!data.traceId && traceValid && data.traceId === event.trace_id;
      const diagnostic = { stage, source: sourceValid ? source : '', traceMatched, observedAt: Date.now() };
      data.diagnostics = data.diagnostics || [];
      if (data.diagnostics.length < 3) data.diagnostics.push(diagnostic);
      else if (traceMatched) data.diagnostics[2] = diagnostic;
      if (stage === 'validated' && (!data.traceId || traceMatched) && !data.observations.some(item => item.traceId === event.trace_id) && data.observations.length < 3) {
        data.observations.push({ traceId: event.trace_id, source, errcode: event.errcode, suggest: event.errcode === 0 ? suggest : '', observedAt: Date.now() });
      }
      delete data._id; await doc.set({ data });
    });
    return { ...base, code: 'SOURCE_UNCONFIRMED' };
  } catch { return { ...base, code: 'CONTEXT_UNAVAILABLE' }; }
};
