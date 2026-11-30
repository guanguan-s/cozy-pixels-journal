const crypto = require('crypto');
const { publicMember } = require('./profile');
const { canInvite, leaveSpace } = require('../domain/membership');
const { fail } = require('../lib/errors');
const { validate, requestId: validRequestId } = require('../lib/validate');
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const randomId = () => crypto.randomBytes(16).toString('hex');
function createSpaceService({ repo, now = Date.now, tokenKey, moderateText }) {
  async function user(tx, ctx) {
    if (!ctx || typeof ctx.userId !== 'string' || !ctx.userId) fail('UNAUTHENTICATED');
    return await tx.get('users', ctx.userId) || { publicId: randomId(), displayName: '空间成员', avatarKey: 'cat', currentSpaceId: null, createdAt: now(), updatedAt: now() };
  }
  async function member(tx, ctx, u, id) {
    const s = await tx.get('spaces', id);
    if (u.currentSpaceId !== id || !s || s.state !== 'open' || !s.members.includes(ctx.userId)) fail('FORBIDDEN');
    return s;
  }
  async function summary(tx, s) {
    const members = [];
    for (const id of s.members) { const u = await tx.get('users', id); if (!u) fail('INTERNAL'); members.push(publicMember(u)); }
    return { id: s.id, name: s.name, coverKey: s.coverKey, version: s.version, members, canInvite: canInvite(s) };
  }
  async function revoke(tx, s, time) {
    if (!s.inviteHash) return;
    const i = await tx.get('invites', s.inviteHash);
    if (i && !i.revokedAt) await tx.set('invites', s.inviteHash, { ...i, revokedAt: time });
    s.inviteHash = null;
  }
  async function mutate(action, ctx, input, requestId) {
    validate(action, input);
    if (!validRequestId(requestId)) fail('INVALID_INPUT');
    if (!ctx || !ctx.userId) fail('UNAUTHENTICATED');
    if (action === 'create' || action === 'update') {
      // A committed retry must resolve before a later moderation outage.
      const cached = await repo.runTransaction(async tx => {
        const u = await user(tx,ctx);
        if (action === 'update') await member(tx,ctx,u,input.spaceId);
        const op = await tx.get('operations',digest([ctx.userId,action,requestId]));
        if (!op) return null;
        const current = await member(tx,ctx,u,op.spaceId);
        if (op.payloadHash !== digest(Object.keys(input).sort().map(k => [k,input[k]]))) fail('CONFLICT');
        return { ...op.result, space: { ...op.result.space, members: (await summary(tx,current)).members } };
      });
      if (cached) return cached;
      let accepted;
      try { accepted = await moderateText(ctx, input.name); } catch (error) { fail(error && error.code === 'CONTENT_REJECTED' ? 'CONTENT_REJECTED' : 'MODERATION_UNAVAILABLE'); }
      if (accepted !== true) fail('CONTENT_REJECTED');
    }
    return repo.runTransaction(async tx => {
      const time = now(), u = await user(tx, ctx);
      const opId = digest([ctx.userId, action, requestId]), payloadHash = digest(Object.keys(input).sort().map(k => [k,input[k]]));
      const op = await tx.get('operations', opId);
      let s;
      // Current authorization is checked before cached results, including old create/accept retries.
      if (['update','invite','leave'].includes(action)) s = await member(tx,ctx,u,input.spaceId);
      if (op && ['create','accept'].includes(action)) s = await member(tx,ctx,u,op.spaceId);
      if (op) {
        if (op.payloadHash !== payloadHash) fail('CONFLICT');
        if (action === 'invite') {
          const i = await tx.get('invites',op.tokenHash);
          if (!canInvite(s) || s.inviteHash !== op.tokenHash || !i || i.revokedAt || i.consumedBy || i.expiresAt <= time) fail('INVITE_INVALID');
          return { token: deriveToken(s.id,ctx.userId,requestId), expiresAt:i.expiresAt };
        }
        return op.result?.space ? { ...op.result, space: { ...op.result.space, members: (await summary(tx,s)).members } } : op.result;
      }
      let result, tokenHash;
      if (action === 'create') {
        if (u.currentSpaceId) fail('ALREADY_IN_SPACE');
        s = { id: randomId(), ...input, members:[ctx.userId], state:'open', everPaired:false, inviteHash:null, revision:1, version:1, createdAt:time, updatedAt:time, closedAt:null, purgeAfter:null };
        u.currentSpaceId = s.id; u.updatedAt=time;
        await tx.set('users',ctx.userId,u);
        for (const [index,name] of ['美食','旅游'].entries()) await tx.set('categories',`${s.id}_${index}`,{spaceId:s.id,name,order:index,version:1,createdAt:time,updatedAt:time});
        result = {space:await summary(tx,s)};
      } else if (action === 'invite') {
        if (!canInvite(s)) fail('CANNOT_INVITE');
        const token = deriveToken(s.id,ctx.userId,requestId); tokenHash = digest(token);
        if (await tx.get('invites',tokenHash)) fail('INVITE_INVALID');
        await revoke(tx,s,time);
        s.inviteHash = tokenHash;
        const expiresAt=time+86400000;
        await tx.set('invites',tokenHash,{tokenHash,spaceId:s.id,expiresAt,createdAt:time,consumedBy:null,revokedAt:null});
        result={token,expiresAt};
      } else if (action === 'accept') {
        if (u.currentSpaceId) fail('ALREADY_IN_SPACE');
        const hash=digest(input.token), invite=await tx.get('invites',hash);
        if (!invite || invite.revokedAt || invite.consumedBy || invite.expiresAt<=time) fail('INVITE_INVALID');
        s=await tx.get('spaces',invite.spaceId);
        if (!s || !canInvite(s) || s.inviteHash!==hash || s.members.includes(ctx.userId)) fail('INVITE_INVALID');
        s.members=[...s.members,ctx.userId]; s.everPaired=true; s.inviteHash=null;
        await tx.set('invites',hash,{...invite,consumedBy:ctx.userId,consumedAt:time});
        u.currentSpaceId=s.id; u.updatedAt=time; await tx.set('users',ctx.userId,u);
        s.version++; result={space:await summary(tx,s)};
      } else if (action === 'leave') {
        await revoke(tx,s,time); s=leaveSpace(s,ctx.userId,time); s.version++;
        u.currentSpaceId=null; u.updatedAt=time; await tx.set('users',ctx.userId,u); result={left:true};
      } else {
        if(s.version!==input.expectedVersion) fail('CONFLICT');
        s.name=input.name; s.coverKey=input.coverKey; s.version++;
        result={space:await summary(tx,s)};
      }
      s.revision++; s.updatedAt=time;
      await tx.set('spaces',s.id,s);
      // Invite results are reconstructed from the key; no token in operations.
      const storedResult = result?.space ? { ...result, space: { ...result.space, members: result.space.members.map(({ avatarImage, ...member }) => member) } } : result;
      await tx.set('operations',opId,{spaceId:s.id,payloadHash,...(action==='invite'?{tokenHash}:{result:storedResult}),createdAt:time,expiresAt:time+7*86400000});
      return result;
    });
  }
  function deriveToken(spaceId,userId,requestId) {
    if (typeof tokenKey !== 'string' || Buffer.byteLength(tokenKey)<32) fail('INTERNAL');
    return crypto.createHmac('sha256',tokenKey).update(digest([spaceId,userId,requestId])).digest('hex');
  }
  return {
    invitation: (ctx, input) => {
      validate('invitation', input);
      if (!ctx?.userId) fail('UNAUTHENTICATED');
      return repo.runTransaction(async tx => {
        const hash = digest(input.token), invite = await tx.get('invites', hash);
        if (!invite) fail('INVITE_INVALID');
        const u = await tx.get('users', ctx.userId), s = await tx.get('spaces', invite.spaceId);
        if (s && s.state === 'open' && u?.currentSpaceId === s.id && s.members.includes(ctx.userId)) return { inviterName: '', joined: true };
        if (invite.revokedAt || invite.consumedBy || invite.expiresAt <= now()) fail('INVITE_INVALID');
        if (!s || !canInvite(s) || s.inviteHash !== hash) fail('INVITE_INVALID');
        const inviter = await tx.get('users', s.members[0]);
        if (!inviter || inviter.currentSpaceId !== s.id) fail('INVITE_INVALID');
        return { inviterName: inviter.displayName === '空间成员' ? '' : inviter.displayName };
      });
    },
    getSession: ctx => repo.runTransaction(async tx => {
      const u=await user(tx,ctx); await tx.set('users',ctx.userId,u);
      const s=u.currentSpaceId ? await member(tx,ctx,u,u.currentSpaceId) : null;
      return {user:publicMember(u),currentSpace:s ? await summary(tx,s) : null};
    }),
    ...Object.fromEntries(['create','invite','accept','leave','update'].map(action=>[action,(ctx,input,id)=>mutate(action,ctx,input,id)]))
  };
}
module.exports={createSpaceService};
