const {fail}=require('./errors');
const {validDate}=require('../domain/date');
const schemas={
  'todo.list':[['spaceId','month'],['cursor']], 'todo.save':[['spaceId','date','text','completed'],['id','expectedVersion']], 'todo.complete':[['spaceId','id','date','expectedVersion','completed'],[]], 'todo.delete':[['spaceId','id','date','expectedVersion'],[]],
  'category.list':[['spaceId'],['cursor']], 'category.save':[['spaceId','name'],['id','expectedVersion']], 'category.delete':[['spaceId','id','expectedVersion'],[]],
  'collection.list':[['spaceId'],['cursor']], 'collection.get':[['spaceId','id'],[]],
  'collection.save':[['spaceId','title','categoryId','note','addressText','referenceUrl','cover'],['id','expectedVersion']], 'collection.delete':[['spaceId','id','expectedVersion'],[]],
  'collection.schedule':[['spaceId','id','expectedVersion','date'],[]],
  'event.list':[['spaceId','month'],['cursor']], 'event.get':[['spaceId','id'],[]], 'event.save':[['spaceId','date','title','note'],['id','expectedVersion']], 'event.delete':[['spaceId','id','expectedVersion'],[]]
};
function validateActivity(action,input) {
  const schema=schemas[action];
  if(!schema || !input || typeof input!=='object' || Array.isArray(input) || schema[0].some(k=>!Object.hasOwn(input,k)) || Object.keys(input).some(k=>!schema.flat().includes(k))) fail('INVALID_INPUT');
  for(const key of ['spaceId','id','categoryId']) if(Object.hasOwn(input,key) && (typeof input[key]!=='string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input[key]))) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'expectedVersion') && (!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1)) fail('INVALID_INPUT');
  if(action.endsWith('.save') && Object.hasOwn(input,'id')!==Object.hasOwn(input,'expectedVersion')) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'cursor') && (typeof input.cursor!=='string'||!/^[A-Za-z0-9_-]{1,2048}$/.test(input.cursor))) fail('INVALID_INPUT');
  for(const [key,max] of [['text',100],['name',12],['title',action==='event.save'?80:40],['note',action==='event.save'?2000:500],['addressText',120],['referenceUrl',500]]) {
    if(!Object.hasOwn(input,key))continue;
    const value=input[key],required=['text','name','title'].includes(key);
    if(typeof value!=='string' || Array.from(value).length>max || (required && (!value || value!==value.trim())) || Array.from(value).some(c=>c.codePointAt(0)>=0xD800 && c.codePointAt(0)<=0xDFFF)) fail('INVALID_INPUT');
  }
  if(Object.hasOwn(input,'completed') && typeof input.completed!=='boolean') fail('INVALID_INPUT');
  if(input.referenceUrl && !/^https?:\/\/[^\s]+$/i.test(input.referenceUrl)) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'cover') && !['food','picnic','couple','diary','cat','coffee','ticket','camera','suitcase'].includes(input.cover)) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'date') && !validDate(input.date)) fail('INVALID_INPUT');
  if(Object.hasOwn(input,'month') && (typeof input.month!=='string'||!/^\d{4}-\d{2}$/.test(input.month)||!validDate(`${input.month}-01`))) fail('INVALID_INPUT');
}
module.exports={validateActivity,activityActions:Object.keys(schemas)};
