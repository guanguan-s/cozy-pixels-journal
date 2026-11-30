# Member identity, reference links and diary sheet

Implement inline, preserve dirty changes, no preview generation.

1. Add authenticated profile.update with displayName only, moderation, request replay, strict validation and current-user-only writes. Test identity isolation, moderation failure, retries.
2. Add native nickname input and explicit save on the current member card. Distinguish self using session.user.id, show real members with pixel avatars; mark missing partner without fake identity. Apply own profile to current session only if epoch matches. Test frontend save and late-result isolation.
3. Resolve diary author labels from current session members by authorId, falling back to stored names. Test existing entries reflect updated names.
4. Add explicit copy-reference action with clipboard success/failure feedback and instructions to open in browser. Test exact URL copying. Arbitrary embedded webpage opening is not equivalent and is not promised.
5. Remove only diary sheet top border/shadow. Run focused/full tests, typecheck, static checks, then hash-guarded sync. Deploy changed api only after local verification and inspect developer-tool compilation; do not generate preview.
