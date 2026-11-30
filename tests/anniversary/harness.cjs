const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const root = path.resolve(__dirname, '../../miniprogram');
const space = id => ({ id, name: '小窝', coverKey: 'cat', version: 1, members: [{ id: 'u', displayName: '成员', avatarKey: 'cat' }], canInvite: true });
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
function harness(mode='cloud', enabled=true) {
  const app={globalData:{previewStore:{sample:'preview'},activityDrafts:{p:'活动'},diaryDrafts:{p:'日记'},eventDrafts:{p:'安排'}}};
  const cache = new Map(); const calls=[]; const modals=[]; let definition; let random=0;
  const wx = { cloud: { init() {}, callFunction: async options => { calls.push(options); return { result: {ok:true, data:{user:{id:'u',displayName:'成员',avatarKey:'cat'}, currentSpace:null},requestId:options.data.requestId} }; } },
    getRandomValues: options => options.success({randomValues:Uint8Array.from({length:16},()=>++random % 256).buffer}), hideShareMenu(){}, showShareMenu(){}, showToast(){}, navigateTo(){}, switchTab(){}, redirectTo(){}, showModal: options => modals.push(options) };
  function load(file) {
    const filename=path.resolve(root,(/\.(?:js|ts)$/.test(file)?file:file+(fs.existsSync(path.resolve(root,file+'.ts'))?'.ts':'.js'))); if(cache.has(filename)) return cache.get(filename).exports;
    assert.ok(fs.existsSync(filename), `missing implementation: ${file}`);
    const module={exports:{}}; cache.set(filename,module);
    let source=stripTypeScriptTypes(fs.readFileSync(filename,'utf8'), {mode:'transform'});
    const names=[...source.matchAll(/export (?:async )?(?:function|class|const|let) (\w+)/g)].map(x=>x[1]);
    source=source.replace(/import \{([^}]+)\} from ['\"]([^'\"]+)['\"];?/g, (_,names,specifier)=>`const {${names}} = require('${specifier}');`).replace(/export (?=(?:async )?(?:function|class|const|let))/g,'') + `\nObject.assign(exports,{${names.join(',')}});`;
    vm.runInNewContext(`(function(require,module,exports){${source}\n})`,{wx,Page: d=>{definition=d;},App: d=>Object.assign(app,d),getApp:()=>app,console,Uint8Array,ArrayBuffer})(specifier=>{
      if(specifier.endsWith('/config/runtime')) return {runtime:{mode,cloudEnvId:'exact-env'}};
      if(specifier.endsWith('/config/business')) return {business:{businessEnabled:enabled}};
      return load(path.relative(root,path.resolve(path.dirname(filename),specifier)));
    },module,module.exports); return module.exports;
  }
  function page(name) { load(`pages/${name}/index`); const p={...definition,data:JSON.parse(JSON.stringify(definition.data)),setData(values){for(const [key,value] of Object.entries(values)){const parts=key.split('.');let obj=this.data;while(parts.length>1){obj=obj[parts.shift()];}obj[parts[0]]=value;}}}; return p; }
  return {wx,load,page,calls,modals,app};
}

module.exports={harness,space,deferred};
