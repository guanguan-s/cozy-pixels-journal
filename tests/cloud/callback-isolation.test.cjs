const test = require('node:test'); const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs'); const { runInNewContext } = require('node:vm'); const { stripTypeScriptTypes } = require('node:module');
const appId = 'wx7f02dd2e11a071cb';
function receiver(context) {
  const path = `${__dirname}/../../cloudfunctions/readiness-media-callback/index.js`; assert.ok(existsSync(path), 'independent receiver must exist');
  const exports = {}; const logs = [];
  runInNewContext(readFileSync(path, 'utf8'), { exports, console: { info: (...args) => logs.push(args) }, require(name) { assert.equal(name, 'wx-server-sdk'); return { DYNAMIC_CURRENT_ENV: 'env', init() {}, getWXContext: () => context }; } });
  return { run: event => exports.main(event), logs };
}
const event = { MsgType: 'event', Event: 'wxa_media_check', appid: appId, version: 2, trace_id: 'synthetic-forgery-v1', errcode: 0, result: { suggest: 'pass' }, SOURCE: 'forged-trusted', OPENID: 'private-user' };
test('receiver rejects any client-origin chain and cannot trust an event source or return raw identities', async () => {
  for (const source of ['wx_client', 'wx_client,scf', 'wx_devtools', 'wx_devtools,scf', 'wx_localdebug']) {
    const h = receiver({ SOURCE: source, OPENID: 'private-user' }); const result = await h.run(event);
    assert.equal(result.code, 'CLIENT_SOURCE_REJECTED'); assert.equal(result.service, 'wechatmini-media-callback'); assert.equal(result.callbackProtocolVersion, 1); assert.equal(h.logs.length, 0); assert.equal(JSON.stringify(result).includes('private-user'), false);
  }
});
test('receiver is inert for missing, malformed or unestablished sources and never logs arbitrary events', async () => {
  for (const context of [{}, { SOURCE: 'untrusted\nprivate-user' }, { SOURCE: 'wx_unknown' }]) {
    const h = receiver(context); const result = await h.run(event); assert.equal(result.ok, false); assert.equal(h.logs.length, 0); assert.equal(JSON.stringify(result).includes('private-user'), false);
  }
});
function control({ context = { APPID: appId, OPENID: 'trusted-user' }, response = { result: { ok: false, service: 'wechatmini-media-callback', callbackProtocolVersion: 1, code: 'CLIENT_SOURCE_REJECTED' } }, fail = false } = {}) {
  let calls = 0; let input; const exports = {};
  const sdk = { DYNAMIC_CURRENT_ENV: 'env', init() {}, getWXContext: () => context, async callFunction(value) { calls++; input = value; if (fail) throw Error('private-user'); return response; } };
  runInNewContext(readFileSync(`${__dirname}/../../cloudfunctions/readiness/index.js`, 'utf8'), { exports, process:{...process,env:{READINESS_DEVELOPER_HASHES:require('node:crypto').createHash('sha256').update(`${appId}:trusted-user`).digest('hex')}}, require: name => name === 'wx-server-sdk' ? sdk : require(`${__dirname}/../../cloudfunctions/readiness/${name.replace('./', '')}`) });
  return { run: () => exports.main({ action: 'callbackControl', name: 'business', OPENID: 'forged' }), calls: () => calls, input: () => input };
}
test('trusted readiness confirms the fixed receiver exists without allowing arbitrary function calls', async () => {
  const h = control(); const result = await h.run(); assert.equal(result.callbackControlVerified, true); assert.equal(result.callbackProtocolVersion, 1); assert.equal(h.calls(), 1); assert.equal(h.input().name, 'readiness-media-callback'); assert.equal(h.input().data.action, 'isolationControl'); assert.equal(JSON.stringify(result).includes('trusted-user'), false);
  const denied = control({ context: { APPID: appId } }); assert.equal((await denied.run()).ok, false); assert.equal(denied.calls(), 0);
  for (const options of [{ fail: true }, { response: {} }, { response: { result: { callbackProtocolVersion: 1, service: 'another' } } }]) { const result = await control(options).run(); assert.notEqual(result.callbackControlVerified, true); }
});
function client({ error = { errCode: -1, errMsg: 'cloud.callFunction:fail Error: errCode: -1 | errMsg: FUNCTIONS_PERMISSION_DENIED' }, response, verified = true } = {}) {
  const path = `${__dirname}/../../miniprogram/services/callback-isolation.ts`; assert.ok(existsSync(path), 'callback isolation client must exist');
  const source = stripTypeScriptTypes(readFileSync(path, 'utf8')).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, ''); let run; let calls = 0; let input;
  runInNewContext(`${source}\nrun=runCallbackIsolation;`, { runtime: { cloudEnvId: 'test-env' }, requestReadiness: async action => { assert.equal(action, 'callbackControl'); return { ok: true, callbackProtocolVersion: 1, callbackControlVerified: verified }; }, wx: { getAccountInfoSync: () => ({ miniProgram: { appId, envVersion: 'develop' } }), cloud: { async callFunction(value) { calls++; input = value; if (error) throw error; return response; } } }, set run(value) { run = value; } });
  return { run: () => run(), calls: () => calls, input: () => input };
}
test('only explicit platform permission rejection after server control counts as isolation', async () => {
  const h = client(); const result = await h.run(); assert.equal(result.passed, true); assert.equal(result.reason, '平台权限拒绝'); assert.equal(h.calls(), 1); assert.equal(h.input().name, 'readiness-media-callback'); assert.equal(h.input().config.env, 'test-env'); assert.equal(h.input().data.Event, 'wxa_media_check'); assert.equal(JSON.stringify(result).includes('FUNCTIONS_'), false);
  const denied = client({ verified: false }); await assert.rejects(denied.run()); assert.equal(denied.calls(), 0);
});
test('handler rejection, not-found, timeout, generic failures or contradictory diagnostics never pass isolation', async () => {
  for (const options of [{ error: null, response: { result: { code: 'CLIENT_SOURCE_REJECTED' } } }, { error: { errCode: -1, errMsg: 'FUNCTIONS_NOT_FOUND' } }, { error: { errCode: -1, errMsg: 'network timeout' } }, { error: { errCode: -1 } }, { error: { errMsg: 'PERMISSION_DENIED but function not found' } }, { error: { errMsg: 'PERMISSION_DENIED network timeout' } }]) {
    const result = await client(options).run(); assert.equal(result.passed, false); assert.equal(JSON.stringify(result).includes('cloud://'), false);
  }
});
