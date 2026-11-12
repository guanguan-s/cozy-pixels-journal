function canInvite(space) {
  return space.state === 'open' && space.members.length === 1 && !space.everPaired;
}
function leaveSpace(space, userId, now) {
  const members = space.members.filter(id => id !== userId);
  const closed = members.length === 0;
  return { ...space, members, state: closed ? 'closed' : 'open', closedAt: closed ? now : null, purgeAfter: closed ? now + 30 * 86400000 : null };
}
module.exports = { canInvite, leaveSpace };
