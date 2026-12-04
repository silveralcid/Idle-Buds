# Production dialog recovery and watched-market focus, December 4, 2026

**Status:** implementation, applicable qualification and independent review complete. #188 is integrated; #189/#6 own final F58 publication and integration identities.
**Base:** `a0a32f19d41c0d7dbce7ceb671bb0bcb4de06ac1`.
**Order:** [production dialog recovery #188](https://github.com/silveralcid/Idle-Buds/issues/188), then [F58 #189](https://github.com/silveralcid/Idle-Buds/issues/189).
**Integrator:** root alone owns Git/GitHub, documentation, evidence and runtime wrappers.

## Outcomes and bounds

#188 restores visible local Cancel after an unconfirmed production author/capture/rename response. The native modal currently leaves Retry behind a disabled visible Cancel; keyboard Escape remains available. Reproduce against unchanged application source first, then change only the four local dismissal controls. Save/gameplay disabling, original UUID/payload recovery, authoring conflict checks and current capture/rename semantics remain unchanged.

F58 carries a watched supply/equipment definition into the existing Market Listings view. Reuse canonical watch target keys, the current route focus, loaded world snapshot, listing cards and commands. Match exact item or offered gear definition, retain ordinary side/own filters, handle same-target return from Watchlist, and provide explicit clear. Invalid and unavailable targets/data cannot substitute unrelated or stale offers; empty matches do not establish global absence. Correct the existing tax explanation to the already-implemented floor rounding without changing arithmetic.

Save schema 4, battle rules 2, dependencies, migrations, scheduler, content/balance and broader #135/#136 remain unchanged. C05 remains deferred; LAN #120 and physical/human play are separate. No deployment, spending or Actions.

## Exclusive lanes

| Lane | Worktree / owner | Paths |
| --- | --- | --- |
| #188 browser regression | `Idle-Buds-production-recovery`, deletion_acceptance | `tests/e2e/production-dialog-recovery.spec.ts` |
| #188 local dismissal fix | same worktree, continuation_preservation after baseline reproduction | Four Cancel controls in `src/ui/production-plans.tsx` and `src/ui/production-setups.tsx` |
| F58 implementation/unit | `Idle-Buds-market-focus`, continuation_opportunity | `src/App.tsx`, `src/ui/market.tsx`, `src/ui/acquisition.tsx`, `src/ui/acquisition-model.ts`, `tests/unit/market-focus.test.ts` |
| Integration and F58 browser acceptance | root | New F58 browser suite, docs/evidence, all Git/GitHub and service operations |

The F58 lane starts from the recorded base and normally merges actual #188 main before final qualification. Root serializes database/browser/Lab wrappers with `VITEST_MAX_WORKERS=1`.

## Checkpoints

1. Reconcile live main/issues and preserve the fresh genuine LAN prerequisite result.
2. Reproduce #188 with actual authenticated browser flows on unchanged application code. Preserve failing cases and any separate Escape recovery control.
3. Apply the four-control correction, run affected desktop/narrow acceptance and relevant registered checks, independently review source/evidence, publish the exact tree and normally integrate.
4. Implement F58 with pure independent matching expectations and real two-account browser acceptance. Qualify exact routes, same-target navigation, loaded-snapshot limits, invalid/unavailable states, live removal and unchanged explicit trade identity.
5. Normally reconcile actual #188 main, run affected integration/browser/static checks, independently review source/evidence/images and finish owning docs.
6. Publish/fetch matching reviewed trees, merge normally, verify clean main and update #188/#189/#6/#120. Move this plan to completed.

No broad suite rerun is needed to rediscover the missing LAN interface. Failed attempts remain failed with separate source-bound corrections. Stop after these selected outcomes and executable acceptance; no F59 is selected.

## #188 qualification checkpoint

Unchanged-application `abd8037` reproduced 12 disabled-Cancel failures with two passing Escape controls. Clean corrected `1d37aeb` passed 104 affected browser cases (52 per viewport) and selected lint/typecheck/build/Lab/content; Lab passed four cases/34 assertions and content had no errors/warnings. Independent source/acceptance review found no blocker. The [#188 receipt](../../evidence/tests/production-dialog-recovery-2026-12-04.md) owns commands, preservation assertions, retained baseline failure and hashes. PR #190 integrated #188 at `ef71512f4c5c858740e5c19731a5176c8302b3de`, with reviewed/published/merged tree `7c1a1161d39feea24fad7e384e48bf3be4c816e9` and verified normal parents. F58 normally reconciled that actual main without conflicts.

## F58 qualification checkpoint

Actual-base `54a3f44` passed 64 affected automated cases across six files. Its first browser attempt retained 32 passes/six failures, corrected only in test selectors/fixture identities. Clean `0b0655f` passed all 38 affected browser cases, 19 per viewport, plus types/build/Lab/content; the same registered receipt remains FAIL_OR_BLOCKED for two accessibility markup warnings. Final runtime `e42f8c5` changes only those two status tags, passes eight dedicated browser cases and the selected lint/typecheck/build subset. No counts are added across sources. Independent review verified all 23 artifact hashes, including eight native logs, and all eight final screenshots with their stated limits. The [F58 receipt](../../evidence/tests/watched-market-focus-f58-2026-12-04.md) owns commands, artifact hashes and the retained failures.

Canonical owners, START-HERE and continuation point to this completed implementation plan. Issues #188/#189/#6 own live exact-tree integration identities. No F59 is selected. Remaining acceptance is capable-host LAN followed by separate physical/human play; broader #135/#136 and deferred C05 keep their status.
