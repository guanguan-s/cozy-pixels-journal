function createSessionService(space) {
  return { get: ctx => space.getSession(ctx) };
}
module.exports = { createSessionService };
