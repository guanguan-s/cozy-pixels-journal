const crypto=require('crypto');
function developerHash(appId,openid) {
  return crypto.createHash('sha256').update(`${appId}:${openid}`).digest('hex');
}
function allowedDeveloper(context,configuration) {
  if(!context || typeof context.APPID!=='string' || !context.APPID || typeof context.OPENID!=='string' || !context.OPENID || typeof configuration!=='string' || !configuration || configuration.length>4096)return false;
  const hashes=configuration.split(',').map(value=>value.trim());
  if(hashes.some(value=>!/^[a-f0-9]{64}$/.test(value)))return false;
  return hashes.includes(developerHash(context.APPID,context.OPENID));
}
module.exports={allowedDeveloper,developerHash};
