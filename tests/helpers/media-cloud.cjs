const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const root = `${__dirname}/../..`;
const appId = 'wx7f02dd2e11a071cb';
function harness(options = {}) {
  const records = new Map(); const files = new Map(); const calls = []; let queue = Promise.resolve();
  const clone = value => value === undefined ? undefined : structuredClone(value);
  const collection = store => ({ doc: id => ({
    get: async () => ({ data: store.has(id) ? { ...clone(store.get(id)), _id: id } : undefined }),
    set: async ({ data }) => { if (Object.hasOwn(data, '_id')) throw { code: 'INVALID_PARAM', message: '不能更新_id的值' }; store.set(id, clone(data)); },
    update: async ({ data }) => { store.set(id, { ...store.get(id), ...clone(data) }); },
    remove: async () => { if (options.removeFails) throw Error('remove'); store.delete(id); },
  }), where: query => ({ count: async () => ({ total: [...store.entries()].filter(([id]) => id === query._id).length }) }) });
  const db = { collection: () => collection(records), runTransaction: async fn => {
    const previous = queue; let release; queue = new Promise(resolve => { release = resolve; }); await previous;
    const copy = new Map([...records].map(([k, v]) => [k, clone(v)]));
    try { const result = await fn({ collection: () => collection(copy) }); records.clear(); for (const [k, v] of copy) records.set(k, v); return result; } finally { release(); }
  } };
  const cloud = { DYNAMIC_CURRENT_ENV: 'env', init() {}, getWXContext: () => ({ APPID: appId, OPENID: 'owner', SOURCE: 'wx_client' }), database: () => db,
    uploadFile: async input => { calls.push(['upload', input]); if (![...records.values()].some(r => r.cloudPath === input.cloudPath)) throw Error('intent absent'); const fileID = `cloud://env.bucket/${input.cloudPath}`; files.set(fileID, input.fileContent); if(options.uploadLost) throw Error('upload response lost'); return { fileID }; },
    downloadFile: async ({ fileID }) => { if (!files.has(fileID)) throw { errCode: -503003 }; return { fileContent: files.get(fileID) }; },
    getTempFileURL: async ({ fileList }) => ({ fileList: fileList.map(value => ({ fileID: typeof value === 'string' ? value : value.fileID, status: 0, tempFileURL: 'https://private.example/signed' })) }),
    deleteFile: async ({ fileList }) => { if(options.deleteFails) throw Error('delete'); fileList.forEach(id => files.delete(id)); return { fileList: fileList.map(fileID => ({ fileID, status: 0 })) }; },
    openapi: { security: { mediaCheckAsync: async input => { calls.push(['media', input]); if (options.onSubmit) await options.onSubmit(input); if (options.submitLost) throw Error('response lost private secret'); return options.apiResult || { errCode: 0, traceId: 'trace-accepted-1' }; } } },
  };
  function load(relative, extras = {}) {
    const exports = {};
    runInNewContext(readFileSync(`${root}/${relative}`, 'utf8'), { exports, Buffer, process:{...process,env:{READINESS_DEVELOPER_HASHES:require('node:crypto').createHash('sha256').update(`${appId}:owner`).digest('hex')}}, Date: options.Date || Date, console: { log() { throw Error('raw log'); }, info() { throw Error('raw log'); } }, require: name => name === 'wx-server-sdk' ? cloud : name.startsWith('node:') ? require(name) : require(require('node:path').resolve(root, require('node:path').dirname(relative), name)), ...extras });
    return exports;
  }
  const service = () => load('cloudfunctions/readiness/media-check.js');
  const receive = async (event, source = 'wx_push_observed', context = {}) => {
    const original = cloud.getWXContext; cloud.getWXContext = () => ({ SOURCE: source, ...context });
    try { return await load('cloudfunctions/readiness-media-callback/index.js').main(event); } finally { cloud.getWXContext = original; }
  };
  return { records, files, calls, cloud, service, receive, load };
}
const image = () => readFileSync(`${root}/miniprogram/assets/dev/readiness-512k.jpg`).toString('base64');
const event = (overrides = {}) => ({ MsgType: 'event', Event: 'wxa_media_check', appid: appId, version: 2, trace_id: 'trace-accepted-1', errcode: 0, result: { suggest: 'pass', label: 100 }, ...overrides });
module.exports = { harness, image, event, appId };
