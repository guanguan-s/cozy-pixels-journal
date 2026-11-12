const cloud = require('wx-server-sdk');
const { allowedDeveloper } = require('./developer-access');
const ALLOWED_APP_ID = 'wx7f02dd2e11a071cb';

exports.main = async (event = {}) => {
  try {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const context = cloud.getWXContext();
    if (!context.OPENID || context.APPID !== ALLOWED_APP_ID) return { ok: false, code: 'UNAUTHENTICATED' };
    if (!allowedDeveloper(context, process.env?.READINESS_DEVELOPER_HASHES)) return { ok: false, code: 'DEVELOPER_REQUIRED' };
    const action = event && event.action;
    if (action !== undefined && action !== 'identity' && action !== 'database' && action !== 'storage' && action !== 'privacyPrepare' && action !== 'privacyFinish' && action !== 'text' && action !== 'callbackControl' && action !== 'mediaStart' && action !== 'mediaQuery' && action !== 'mediaFinish') return { ok: false, code: 'INVALID_ACTION' };
    let checkResult = {};
    if (action === 'database') checkResult = await require('./database-check').checkDatabase(cloud.database());
    if (action === 'storage') checkResult = await require('./storage-check').checkStorage(cloud, event.imageBase64);
    if (action === 'privacyPrepare') checkResult = await require('./privacy-check').preparePrivacy(cloud, context.OPENID, event.imageBase64);
    if (action === 'privacyFinish') checkResult = await require('./privacy-check').finishPrivacy(cloud, context.OPENID, event.probeId);
    if (action === 'text') checkResult = await require('./text-check').checkText(cloud, context.OPENID);
    if (action === 'callbackControl') checkResult = await require('./callback-control').checkCallbackControl(cloud);
    if (action === 'mediaStart') checkResult = await require('./media-check').startMedia(cloud, context.OPENID, event.imageBase64);
    if (action === 'mediaQuery') checkResult = await require('./media-check').queryMedia(cloud, context.OPENID, event.probeId);
    if (action === 'mediaFinish') checkResult = await require('./media-check').finishMedia(cloud, context.OPENID, event.probeId);
    return {
      ok: true, service: 'wechatmini-readiness', identityVerified: true,
      appId: context.APPID, nodeVersion: process.versions.node,
      ...checkResult,
    };
  } catch {
    return { ok: false, code: 'CHECK_FAILED' };
  }
};
