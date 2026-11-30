const crypto = require('crypto');
const { fail } = require('../lib/errors');
const { inspectJpeg } = require('../media/image');
const AVATARS = ['cat', 'dog', 'rabbit', 'bear', 'fox', 'panda'];
const publicMember = u => ({ id: u.publicId, displayName: u.displayName, avatarKey: u.avatarKey, ...(u.avatarKey === 'native' && u.avatarImage ? { avatarImage: u.avatarImage } : {}) });
const { requestId: validRequestId } = require('../lib/validate');
function validateProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.hasOwn(input, 'displayName') || Object.keys(input).some(key => !['displayName', 'avatarKey', 'avatarImage'].includes(key))) fail('INVALID_INPUT');
  if (Object.hasOwn(input, 'avatarKey') && ![...AVATARS, 'native'].includes(input.avatarKey)) fail('INVALID_INPUT');
  if (input.avatarKey === 'native') {
    if (typeof input.avatarImage !== 'string' || input.avatarImage.length > 43692) fail('INVALID_INPUT');
    const image = inspectJpeg(input.avatarImage);
    if (image.bytes > 32768 || image.width > 256 || image.height > 256) fail('INVALID_INPUT');
  } else if (Object.hasOwn(input, 'avatarImage')) fail('INVALID_INPUT');
  const name = input.displayName;
  if (typeof name !== 'string' || !name || name !== name.trim() || Array.from(name).length > 30 || /[\u0000-\u001f\u007f]/.test(name) || Array.from(name).some(c => c.codePointAt(0) >= 0xD800 && c.codePointAt(0) <= 0xDFFF)) fail('INVALID_INPUT');
}
function createProfileService({ repo, moderateText, moderateAvatar, now = Date.now }) {
  return { async update(ctx, input, requestId) {
    validateProfile(input);
    if (!ctx?.userId) fail('UNAUTHENTICATED');
    if (!validRequestId(requestId)) fail('INVALID_INPUT');
    const opId = crypto.createHash('sha256').update(JSON.stringify([ctx.userId, 'profile.update', requestId])).digest('hex');
    const payloadHash = crypto.createHash('sha256').update(Object.keys(input).length === 1 ? input.displayName : JSON.stringify(Object.keys(input).sort().map(key => [key, input[key]]))).digest('hex');
    const member = publicMember;
    async function read(tx) {
      const u = await tx.get('users', ctx.userId); if (!u) fail('UNAUTHENTICATED');
      const op = await tx.get('operations', opId);
      if (op && op.payloadHash !== payloadHash) fail('CONFLICT');
      return { u, op };
    }
    const cached = await repo.runTransaction(read);
    if (cached.op) return { user: member(cached.u) };
    let accepted;
    try { accepted = await moderateText(ctx, input.displayName); }
    catch (error) { fail(error?.code === 'CONTENT_REJECTED' ? 'CONTENT_REJECTED' : 'MODERATION_UNAVAILABLE'); }
    if (accepted !== true) fail('CONTENT_REJECTED');
    if (input.avatarKey === 'native') {
      if (typeof moderateAvatar !== 'function') fail('MODERATION_UNAVAILABLE');
      try { if (await moderateAvatar(ctx, inspectJpeg(input.avatarImage).buffer) !== true) fail('CONTENT_REJECTED'); }
      catch (error) { fail(error?.code === 'CONTENT_REJECTED' ? 'CONTENT_REJECTED' : 'MODERATION_UNAVAILABLE'); }
    }
    return repo.runTransaction(async tx => {
      const { u, op } = await read(tx);
      if (op) return { user: member(u) };
      const time = now(), updated = { ...u, displayName: input.displayName, updatedAt: time };
      if (input.avatarKey) { updated.avatarKey = input.avatarKey; delete updated.avatarImage; if (input.avatarKey === 'native') updated.avatarImage = input.avatarImage; }
      await tx.set('users', ctx.userId, updated);
      await tx.set('operations', opId, { spaceId: u.currentSpaceId || '', payloadHash, createdAt: time, expiresAt: time + 7 * 86400000 });
      return { user: member(updated) };
    });
  } };
}
module.exports = { createProfileService, validateProfile, publicMember };
