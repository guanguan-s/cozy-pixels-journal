const {fail}=require('./errors');
const {validDate}=require('../domain/date');
const schemas={list:[['spaceId','date'],['cursor']],month:[['spaceId','month'],['cursor']],add:[['spaceId','date','kind'],['text','stickerKey','beforeEntryId']],update:[['spaceId','date','id','expectedVersion','kind'],['text','stickerKey']],delete:[['spaceId','date','id','expectedVersion'],[]]};
const stickers=['cat','dog','heart','happy','food','picnic','hug','shy','sleepy','teary'];
function validateDiary(action,input){
  const schema=schemas[action];
  if(!schema||!input||typeof input!=='object'||Array.isArray(input)||schema[0].some(k=>!Object.hasOwn(input,k))||Object.keys(input).some(k=>!schema.flat().includes(k)))fail('INVALID_INPUT');
  for(const key of ['spaceId','id','beforeEntryId'])if(Object.hasOwn(input,key)&&(typeof input[key]!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(input[key])))fail('INVALID_INPUT');
  if(Object.hasOwn(input,'date')&&!validDate(input.date))fail('INVALID_INPUT');
  if(Object.hasOwn(input,'month')&&(typeof input.month!=='string'||!/^\d{4}-\d{2}$/.test(input.month)||!validDate(`${input.month}-01`)))fail('INVALID_INPUT');
  if(Object.hasOwn(input,'expectedVersion')&&(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1))fail('INVALID_INPUT');
  if(Object.hasOwn(input,'cursor')&&(typeof input.cursor!=='string'||!/^[A-Za-z0-9_-]{1,2048}$/.test(input.cursor)))fail('INVALID_INPUT');
  if(['add','update'].includes(action)){
    if(input.kind==='text'){
      if(typeof input.text!=='string'||!input.text||input.text!==input.text.trim()||Array.from(input.text).length>2000||Array.from(input.text).some(c=>c.codePointAt(0)>=0xD800&&c.codePointAt(0)<=0xDFFF)||Object.hasOwn(input,'stickerKey')||Object.hasOwn(input,'beforeEntryId'))fail('INVALID_INPUT');
    }else if(input.kind==='sticker'){
      if(!stickers.includes(input.stickerKey)||Object.hasOwn(input,'text'))fail('INVALID_INPUT');
    }else fail('INVALID_INPUT');
  }
}
module.exports={validateDiary,diaryActions:Object.keys(schemas).map(key=>`diary.${key}`)};
