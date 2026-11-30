const {createHttpAwareEntry}=require('./http-entry');
const {createMediaHttpCallback}=require('./media/https-callback');
const {createMediaReviewStore}=require('./media/review-store');
const cloud = require('wx-server-sdk');
const { createProfileService } = require('./modules/profile');
const { createHandler } = require('./handler');
const { createRepository } = require('./lib/repository');
const { createModerateText, createModerateAvatar } = require('./lib/moderation');
const { createSpaceService } = require('./modules/space');
const { createAnniversaryService } = require('./modules/anniversary');
const { createActivityService } = require('./modules/activities');
const { createDiaryService } = require('./modules/diary');
const {createShareService}=require('./modules/share');
const {createMediaService}=require('./modules/media');
const {createMediaStorage}=require('./media/storage');
const {resolvePhotoPolicy}=require('./media/policy');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const repo=createRepository(cloud.database({throwOnNotFound:false}));
const service=createSpaceService({
  repo,
  tokenKey:process.env.INVITE_TOKEN_KEY,
  moderateText:createModerateText(cloud)
});
const anniversaryService=createAnniversaryService({repo,moderateText:createModerateText(cloud,4)});
const activityService=createActivityService({repo,moderateText:createModerateText(cloud,4)});
const profileService=createProfileService({repo,moderateText:createModerateText(cloud,4),moderateAvatar:createModerateAvatar(cloud)});
const diaryService=createDiaryService({repo,moderateText:createModerateText(cloud,4)});
const shareService=createShareService({repo});
// Code-owned release gate: environment and client fields cannot enable photos.
const mediaService=createMediaService({repo,storage:createMediaStorage(cloud),policy:resolvePhotoPolicy()});
// WX context is read inside each main invocation, never accepted from the client.
const apiHandler=createHandler({cloud,service,anniversaryService,activityService,diaryService,shareService,mediaService,profileService,env:process.env});
// The HTTPS endpoint remains closed until its own secrets and release switch exist.
// It does not submit, scan, upload, delete, or enable photo business operations.
const reviewStore=createMediaReviewStore({repo});
const callbackHandler=createMediaHttpCallback({repo,reviewStore,env:process.env});
exports.main=createHttpAwareEntry({apiHandler,callbackHandler});
