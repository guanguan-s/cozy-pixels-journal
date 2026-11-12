// Operator configuration. Keep both switches false until the trusted pipeline is accepted.
const photoPolicy=Object.freeze({enabled:false,trustedPipelineReady:false,spaceBytes:0,environmentBytes:0,dailyAttempts:0});
function resolvePhotoPolicy(config=photoPolicy){
 if(!config||typeof config!=='object'||Array.isArray(config)||config.enabled!==true||config.trustedPipelineReady!==true)return {enabled:false};
 const keys=['spaceBytes','environmentBytes','dailyAttempts'];
 if(!keys.every(key=>Number.isSafeInteger(config[key])&&config[key]>0))return {enabled:false};
 return {enabled:true,...Object.fromEntries(keys.map(key=>[key,config[key]]))};
}
module.exports={photoPolicy,resolvePhotoPolicy};
