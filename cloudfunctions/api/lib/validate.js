const { fail } = require('./errors');
const keys = { getSession: [], create: ['name','coverKey'], update: ['spaceId','name','coverKey','expectedVersion'], invite: ['spaceId'], invitation: ['token'], accept: ['token'], leave: ['spaceId'] };
function validate(action, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !keys[action].includes(k)) || keys[action].some(k => !Object.hasOwn(input,k))) fail('INVALID_INPUT');
  for (const k of keys[action]) {
    const v = input[k];
    if (k === 'expectedVersion') { if (!Number.isSafeInteger(v) || v < 1) fail('INVALID_INPUT'); }
    else if (typeof v !== 'string' || !v.length || v !== v.trim() || Array.from(v).length > (k === 'name' ? 30 : 128)) fail('INVALID_INPUT');
  }
  if (input.spaceId && !/^[a-zA-Z0-9_-]+$/.test(input.spaceId)) fail('INVALID_INPUT');
  if (input.coverKey && !['cat','couple','picnic','diary','house','flower','moon','stars','plant','clover','envelope'].includes(input.coverKey)) fail('INVALID_INPUT');
  if (input.token && !/^[a-f0-9]{64}$/.test(input.token)) fail('INVITE_INVALID');
}
function requestId(value) { return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value); }
function validateAnniversary(action,input) {
  const required={list:['spaceId'],save:['spaceId','name','date','note','cover','tone','order'],delete:['spaceId','id','expectedVersion']}[action];
  const optional={list:['cursor'],save:['id','expectedVersion'],delete:[]}[action];
  if (!required || !input || typeof input!=='object' || Array.isArray(input) || required.some(k=>!Object.hasOwn(input,k)) || Object.keys(input).some(k=>![...required,...optional].includes(k))) fail('INVALID_INPUT');
  for(const k of ['spaceId','id']) if(Object.hasOwn(input,k) && (typeof input[k]!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input[k]))) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'cursor') && (typeof input.cursor!=='string' || !/^[A-Za-z0-9_-]{1,1024}$/.test(input.cursor))) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'expectedVersion') && (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion<1)) fail('INVALID_INPUT');
  if(action==='save') {
    if(Object.hasOwn(input,'id')!==Object.hasOwn(input,'expectedVersion')) fail('INVALID_INPUT');
    for(const [k,max,min] of [['name',30,1],['note',1000,0]]) {
      const v=input[k];
      if(typeof v!=='string' || Array.from(v).some(c=>c.codePointAt(0)>=0xD800 && c.codePointAt(0)<=0xDFFF) || Array.from(v).length<min || Array.from(v).length>max || (k==='name' && v!==v.trim())) fail('INVALID_INPUT');
    }
    if(!require('../domain/date').validDate(input.date) || !['cat','couple','picnic','diary','cake','gift','balloon','bouquet'].includes(input.cover) || !['pink','mint'].includes(input.tone) || !Number.isSafeInteger(input.order) || input.order<0) fail('INVALID_INPUT');
  }
}
module.exports = { validate, validateAnniversary, requestId };
