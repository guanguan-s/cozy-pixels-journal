const messages = {
  UNAUTHENTICATED: '身份验证失败', FORBIDDEN: '无法访问', INVALID_INPUT: '请求参数无效',
  CATEGORY_NOT_EMPTY: '请先移动或删除分类中的收藏', DUPLICATE_CATEGORY: '已有同名分类',
  CONFLICT: '内容已变化，请刷新后重试', ALREADY_IN_SPACE: '请先退出当前空间',
  CANNOT_INVITE: '当前空间不能邀请成员', INVITE_INVALID: '邀请已失效',
  CONTENT_REJECTED: '文字未通过检查', MODERATION_UNAVAILABLE: '文字检查暂不可用',
  PHOTOS_DISABLED:'照片功能尚未开放', PHOTO_LIMIT:'照片额度不足', PHOTO_UNCERTAIN:'暂时无法确认照片状态，请恢复原请求', PHOTO_NOT_READY:'照片暂不可查看',
  BUSINESS_DISABLED: '真实空间功能尚未开放', INTERNAL: '服务暂不可用'
};
function fail(code) { const e = new Error(messages[code] || messages.INTERNAL); e.code = code; throw e; }
function failure(code, requestId) { const safe = Object.hasOwn(messages, code) ? code : 'INTERNAL'; return { ok: false, error: { code: safe, message: messages[safe] }, requestId }; }
module.exports = { fail, failure };
