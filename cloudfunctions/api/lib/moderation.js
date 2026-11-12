const { fail } = require('./errors');
function createModerateText(cloud, scene = 1) {
  return async (ctx, text) => {
    let response;
    try { response = await cloud.openapi.security.msgSecCheck({openid:ctx.userId,content:text,version:2,scene}); }
    catch (_) { fail('MODERATION_UNAVAILABLE'); }
    if (!response || response.errCode !== 0 || !response.result || !['pass','review','risky'].includes(response.result.suggest) || typeof response.traceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(response.traceId)) fail('MODERATION_UNAVAILABLE');
    if (response.result.suggest !== 'pass') fail('CONTENT_REJECTED');
    return true;
  };
}
module.exports={createModerateText};
