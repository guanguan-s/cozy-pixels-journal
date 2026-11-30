const { validateProfile } = require('./modules/profile');
const { createSessionService } = require('./modules/session');
const { failure } = require('./lib/errors');
const { validate, validateAnniversary, requestId: validRequestId } = require('./lib/validate');
const {validateActivity,activityActions}=require('./lib/activity-validate');
const {validateDiary,diaryActions}=require('./lib/diary-validate');
const {validateShare}=require('./modules/share');
const {validateMedia,mediaActions}=require('./modules/media');
const actions = Object.freeze({ 'profile.update':'update', 'share.prepare':'execute','share.resolve':'execute','session.get':'getSession', 'space.create':'create', 'space.update':'update', 'space.invitation':'invitation', 'space.invite':'invite', 'space.accept':'accept', 'space.leave':'leave', 'anniversary.list':'list', 'anniversary.save':'save', 'anniversary.delete':'delete', ...Object.fromEntries(mediaActions.map(action=>[action,'execute'])), ...Object.fromEntries(diaryActions.map(action=>[action,'execute'])), ...Object.fromEntries(activityActions.map(action=>[action,'execute'])) });
function createHandler({cloud,service,anniversaryService,activityService,diaryService,shareService,mediaService,profileService,env}) {
  const session = createSessionService(service);
  return async event => {
    const requestId = event && validRequestId(event.requestId) ? event.requestId : '';
    let stage='envelope';
    const invalid = () => {
      const result=failure('INVALID_INPUT',requestId);
      result.error.diagnostic={revision:'entry-v2',stage};
      if(stage==='envelope') result.error.diagnostic.unexpectedKeys=event && typeof event==='object' ? Object.keys(event).filter(k=>!['action','payload','requestId','userInfo','tcbContext'].includes(k)).slice(0,8).map(k=>k.replace(/[^A-Za-z0-9_]/g,'?').slice(0,32)) : [];
      return result;
    };
    try {
      if (env.BUSINESS_ENABLED !== 'true') return failure('BUSINESS_DISABLED',requestId);
      const wx = cloud.getWXContext();
      if (!wx || !wx.OPENID || !env.ALLOWED_APP_ID || wx.APPID !== env.ALLOWED_APP_ID) return failure('UNAUTHENTICATED',requestId);
      if (!event || typeof event !== 'object' || Array.isArray(event) || Object.keys(event).some(k=>!['action','payload','requestId','userInfo','tcbContext'].includes(k)) || !Object.hasOwn(actions,event.action) || !requestId) return invalid();
      stage='payload';
      const method=actions[event.action];
      const profile=event.action==='profile.update';
      const anniversary=event.action.startsWith('anniversary.');
      const activity=activityActions.includes(event.action);
      const diary=diaryActions.includes(event.action);
      const share=event.action.startsWith('share.');
      const media=mediaActions.includes(event.action);
      if(profile)validateProfile(event.payload); else if(media)validateMedia(event.action.slice(6),event.payload); else if(share)validateShare(event.action,event.payload); else if(diary) validateDiary(event.action.slice(6),event.payload); else if(activity) validateActivity(event.action,event.payload); else if(anniversary) validateAnniversary(method,event.payload); else validate(method,event.payload);
      stage='service';
      const ctx={userId:wx.OPENID,appId:wx.APPID};
      const target=anniversary?anniversaryService:service;
      const data=profile ? await profileService.update(ctx,event.payload,requestId) : media ? await mediaService.execute(event.action,ctx,event.payload,requestId) : share ? await shareService.execute(event.action,ctx,event.payload) : diary ? await diaryService.execute(event.action,ctx,event.payload,requestId) : activity ? await activityService.execute(event.action,ctx,event.payload,requestId) : method === 'getSession' ? await session.get(ctx) : await target[method](ctx,event.payload,requestId);
      return {ok:true,data,requestId};
    } catch (error) { return error && error.code==='INVALID_INPUT' ? invalid() : failure(error && error.code,requestId); }
  };
}
module.exports={createHandler};
