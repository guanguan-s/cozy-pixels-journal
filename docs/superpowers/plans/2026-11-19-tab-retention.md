# Tab retention and progressive calendar loading

The user approved the five adjustments from the preceding investigation. Use minimal frontend changes and preserve the existing 10-second cache freshness check; no backend deployment or new timers.

Success criteria: switching tabs preserves same-space content; cache hits issue no requests; expired reads run behind existing content; writes still invalidate their resources; space changes, departure and permission denial clear previous content; calendar sections display independently.

- [x] Add failing regressions for preserved tab state, progressive calendar reads, refresh failure, month changes and revoked access.
- [x] Preserve activity lists and home anniversaries; show full-page loading only before content exists. Keep manual refresh and cache invalidation.
- [x] Display calendar shell after session validation and apply each section independently. Retain same-month content; reset old-month resources. Preserve view-generation and space-context guards.
- [x] Run regression suite, full tests, typecheck and static verification; review exact changes against the copied baseline.
- [x] Compare original files with baseline hashes, sync only changed files, update HANDOFF and verify the actual directory.

Work in a temporary copy including all existing uncommitted work. Do not generate previews, deploy, publish, commit or push. Phone timings and WeChat compilation are separate acceptance checks.
