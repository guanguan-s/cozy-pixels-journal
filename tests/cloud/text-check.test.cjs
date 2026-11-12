const test = require('node:test'); const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs'); const { runInNewContext } = require('node:vm'); const { stripTypeScriptTypes } = require('node:module');
const appId = 'wx7f02dd2e11a071cb';
const valid = { errCode: 0, errMsg: 'openapi.security.msgSecCheck:ok', result: { suggest: 'pass', label: 100 }, traceId: '60ae120f-371d5872-7941a05b' };
function server({ response = valid, error, context = { APPID: appId, OPENID: 'trusted-user' }, capable = true } = {}) {
  let calls = 0; let input; const exports = {};
  const sdk = { DYNAMIC_CURRENT_ENV: 'current', init() {}, getWXContext: () => context, openapi: capable ? { security: { async msgSecCheck(payload) { calls++; input = payload; if (error) throw error; return response; } } } : undefined };
  runInNewContext(readFileSync(`${__dirname}/../../cloudfunctions/readiness/index.js`, 'utf8'), { exports, process:{...process,env:{READINESS_DEVELOPER_HASHES:require('node:crypto').createHash('sha256').update(`${appId}:trusted-user`).digest('hex')}}, require: name => name === 'wx-server-sdk' ? sdk : require(`${__dirname}/../../cloudfunctions/readiness/${name.replace('./', '')}`) });
  return { run: () => exports.main({ action: 'text', openid: 'forged', content: 'private-user-content', version: 1, scene: 1 }), calls: () => calls, input: () => input };
}
test('text probe uses only trusted identity and fixed non-personal content with v2 diary scene', async () => {
  const h = server(); const result = await h.run();
  assert.equal(result.textVerified, true); assert.equal(result.textProtocolVersion, 1); assert.equal(result.textSuggest, 'pass');
  assert.equal(result.textTraceId, '60ae120f-371d5872-7941a05b'); assert.equal(h.calls(), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.input())), { openid: 'trusted-user', content: '今天一起散步，记录平凡的小日子。', version: 2, scene: 4 });
  assert.equal(result.textSample, 'diary-synthetic-v1'); assert.equal(JSON.stringify(result).includes('trusted-user'), false);
  assert.equal(JSON.stringify(result).includes('private-user-content'), false);
});
test('text action rejects missing or mismatching trusted identities before consuming API quota', async () => {
  for (const context of [{ APPID: appId }, { APPID: 'other', OPENID: 'user' }]) { const h = server({ context }); const result = await h.run(); assert.equal(result.ok, false); assert.equal(h.calls(), 0); }
});
test('risky and review are valid completed API responses and never become pass', async () => {
  for (const suggest of ['risky', 'review']) { const result = await server({ response: { ...valid, result: { suggest, label: 21000 } } }).run(); assert.equal(result.ok, true); assert.equal(result.textVerified, true); assert.equal(result.textSuggest, suggest); }
});
test('quota, permissions, malformed response and unavailable API never report verification or leak diagnostics', async () => {
  const cases = [{ capable: false }, { error: { errCode: 45009, errMsg: 'private-diagnostic' } }, { error: { errCode: -1 } }, { response: { ...valid, errCode: 48001 } }, { response: {} }, { response: { ...valid, errCode: undefined } }, { response: { ...valid, result: { suggest: 'allow' } } }, { response: { ...valid, traceId: '' } }, { response: { ...valid, traceId: 'https://private-diagnostic' } }];
  for (const options of cases) { const h = server(options); const result = await h.run(); assert.equal(result.ok, false, JSON.stringify(options)); assert.notEqual(result.textVerified, true); assert.ok(h.calls() <= 1); assert.equal(JSON.stringify(result).includes('private-diagnostic'), false); }
  assert.equal((await server({ error: { errCode: 45009 } }).run()).textErrorCode, '45009');
});
function client(response) {
  let run; let call;
  const source = stripTypeScriptTypes(readFileSync(`${__dirname}/../../miniprogram/services/cloud-readiness.ts`, 'utf8')).replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '');
  runInNewContext(`${source}\nrun=typeof runTextReadiness==='function'?runTextReadiness:undefined;`, { runtime: { cloudEnvId: 'test-env', mode: 'preview' }, wx: { getAccountInfoSync: () => ({ miniProgram: { appId, envVersion: 'develop' } }), cloud: { init() {}, async callFunction(options) { call = options; return { result: response }; } } }, set run(value) { run = value; } });
  return { async run() { assert.equal(typeof run, 'function', 'text client must exist'); return run(); }, call: () => call };
}
const completed = { ok: true, service: 'wechatmini-readiness', identityVerified: true, appId, nodeVersion: '16.13.1', textProtocolVersion: 1, textVerified: true, textSample: 'diary-synthetic-v1', textVersion: 2, textScene: 4, textSuggest: 'pass', textTraceId: '60ae120f-371d5872-7941a05b' };
test('text client explicitly targets environment and keeps API completion separate from sample approval', async () => {
  for (const suggest of ['pass', 'risky', 'review']) { const h = client({ ...completed, textSuggest: suggest }); const result = await h.run(); assert.equal(result.suggest, suggest); assert.equal(result.passed, suggest === 'pass'); assert.equal(result.traceId, completed.textTraceId); assert.deepEqual(JSON.parse(JSON.stringify(h.call().data)), { action: 'text' }); assert.equal(h.call().config.env, 'test-env'); }
});
test('text client rejects old deployments, forged protocols and API errors without exposing raw messages', async () => {
  for (const override of [{ textProtocolVersion: undefined }, { textVerified: false }, { textVersion: 1 }, { textScene: 1 }, { textSample: 'other' }, { textSuggest: 'allow' }, { textTraceId: '' }, { textTraceId: 'https://private-diagnostic' }, { ok: false, textErrorCode: '45009', message: 'private-diagnostic' }]) {
    await assert.rejects(client({ ...completed, ...override }).run(), e => !e.message.includes('private-diagnostic'));
  }
});
