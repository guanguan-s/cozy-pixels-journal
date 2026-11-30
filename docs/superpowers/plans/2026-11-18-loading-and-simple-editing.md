# Loading and simpler editing

Execute inline as explicitly requested. Preserve existing changes; no commit.

1. Add opt-in short-lived confirmed session reuse and concurrent read coalescing; manual refresh stays authoritative. Test request counts and invalidation.
2. Run independent calendar and inspiration reads concurrently; opt-in short-lived list reuse, invalidated by mutations and bypassed by manual refresh. Test with deferred responses.
3. Apply category mutation responses directly to category list. Test no extra fetches or card clearing.
4. Remove unsaved editor retention, recovery, labels and reload controls. Keep only frozen payloads of submitted unresolved operations for safe retries. Test close/reopen discards unsaved input and retry remains idempotent.
5. Return after successful scheduling and event creation. Remove confirmation intermediate screen. Test success returns once and failure stays editable.
6. Run focused tests, full suite, typecheck and static checks. Sync changed files only after baseline hashes match; inspect WeChat compilation and distinguish from device timing.
