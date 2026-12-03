# F48 execution: direct finite gathering

**Status:** implementation, independent review and affected acceptance complete; #160/#6 own exact publication and integration.
**Owner:** root, sole integration writer.
**Issue / branch:** [#160](https://github.com/silveralcid/Idle-Buds/issues/160), `prod/f48-finite-gathering`.
**Starting main:** `6ff42fc6c63dfbae7d264fdd7f2617dd63d991da`; live reconciliation found no open PR or competing writer. Historical worktrees are preserved.

## Scope and reuse

Expose an existing ordinary action: explicitly prepare a canonical gathering node, owned worker and 1–10,000 finite cycles, then start/replace or append without a saved-plan slot. One-click continuous gathering remains. Local preparation and cancellation send no commands; polling retains choices. Worker comparison explains ordinary eligibility, replacement/displacement or preservation and five waiting-slot limits. Cycles are not a guaranteed item quantity; existing food/tools/bonuses/storage remain authoritative.

Adapt `productionOptions`, `compareProductionWorker`, `WorkerComparison`, `Modal` and existing start/queue commands. This small UI consumer needs no external dependency or new model. No command, saved shape, scheduler, content, balance, reservation, target condition or gathering-chain compilation is introduced. Ordinary manual-command semantics remain; no new authoritative stale-confirmation protocol is claimed.

## Exclusive lanes

| Owner | Responsibility |
| --- | --- |
| root | Owning docs/evidence, runtime verification, independent diff review and all Git/GitHub integration |
| next_production_gap | `src/ui/activities.tsx` and focused finite-gathering component |
| finite_gather_tests | New meaningful unit/PostgreSQL/browser acceptance files; independent expected results |
| next_connected_gap | Separate F49 core in its own worktree; no F48 edits |

Root serializes database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`. F49 #161 is separately selected independent preset authoring; it must reconcile actual F48 main before acceptance. No additional packet is selected.

## Acceptance and checkpoints

1. Confirm read-only node/worker/count/placement selection and cancellation, polling stability and explicit unavailable-worker handling.
2. Exercise literal expected finite orders/completion, ordinary output rules, Tender and eligible Bud start/append, partial/pause/pending/unselected/saved preservation and continuous/full/locked/skill refusal.
3. Obtain real PostgreSQL persistence, account isolation and duplicate-command receipts, plus actual desktop/narrow configuration/start/queue/reload and existing continuous/crafting regressions.
4. Freeze exact source; run applicable registered static/Lab/content, helper/docs/budget checks; review actual diff and evidence independently.
5. Publish exact reviewed tree, fetch/compare branch and actual base, normal merge, confirm main and update #160/#6 plus the canonical continuation.

The [F48 receipt](../../evidence/tests/finite-gathering-f48-2026-12-03.md) records 103 affected unit/real PostgreSQL passes, 50 desktop/narrow browser passes, all five selected registered static/Lab/content checks passing and 79 helper passes. Final application/browser source is `92795f3681d5da5400fecba137580da66a1a0979`, tree `0706e7c4f487ee15c819a0b2c579fe7bd3d13562`; the receipt retains initial test expectation/interaction failures and their test-only corrections. Final documentation changes preserve that tested runtime and tests. F49 must reconcile actual F48 main before its own acceptance and the next combined gate.

LAN #120 retains its genuine interface prerequisite failure; physical/human observations remain separate. A normal revert removes the preparation control while already-created ordinary finite orders remain fully compatible.
