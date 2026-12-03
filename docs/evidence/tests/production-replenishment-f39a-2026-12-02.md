# F39A fixed replenishment batches

**Date:** December 2, 2026 (owner timezone). **Scope:** bounded first slice of [#135](https://github.com/silveralcid/Idle-Buds/issues/135), which remains open for adaptive target decisions.
**Integration base:** `876590bfb6f575b26fd14c5bec57ef8e218560e7` (F41 integrated).
**Local integration runtime:** `1639a390a73ccac07a3cda5d634db3a59856365c`. It is byte-identical in `src`, `server`, `tests`, `tools` and build/dependency configuration to the tested lane head `bdb6f07ad8d50d236319342928f68e0a5beb2dce`; the base difference is qualified F41 documentation and commit identity. PR/master #6 own published and actual merged SHAs.
**Integrated:** [PR #143](https://github.com/silveralcid/Idle-Buds/pull/143), main `9342c7e4c36109189e045ac575a1109a375c726f`. The [combined continuation receipt](production-capabilities-2026-12-02.md) records final source binding and all packet merges.

## Delivered behavior and reuse

Replenish stock is available for existing fungible-item recipes. Choose an explicit worker and desired stock, preview exact cycles/output and replacement consequences, then confirm. Count physical inventory plus awarded pending items across every lane once, excluding escrow, future production, equipment rolls and other accounts. Server-side ordinary reconciliation precedes calculation. Positive batches must match confirmed cycles and configured selected work; stale requests reject atomically and require refresh. A newly satisfied target returns a visible authoritative no-op receipt and keeps current work.

The ordinary finite order never grows after spending, shrinks after acquisitions or restarts automatically, and does not guarantee final inventory balance. Saved intent captures those ordinary cycles. Reuse `prepareProductionPlan`, existing inventory/pending representations, authenticated transactions/receipts, current recipe controls and F28/F29 inspection. The single-command success notice uses the existing notice owner. No dependency, schema, migration, balance or scheduler change.

Primary sources: `src/game/production-replenishment.ts`, `src/ui/production-replenishment.tsx`, existing command/validation/MCP shapes, `src/ui/api.ts` and `src/ui/activities.tsx`. The latter now initializes the selected recipe once so ordinary polling cannot replace a local dialog when current work advances.

## Fresh source-bound verification

Node 24.22.3, PostgreSQL 18.7 and Chromium 158. Browser projects use separate disposable databases, desktop1280×800 and narrow390×844; wrappers/fixed ports serialized, `VITEST_MAX_WORKERS=1`.

| Check | Result | Evidence boundary |
| --- | --- | --- |
| Independent quantity/behavior unit suite | PASS: 18/18 | Synthetic output3 rounding, all pending lanes/transfer, bounds, escrow representation, no-op reconciliation, stale confirmation, fixed counts and manual equivalence |
| Real PostgreSQL replenishment plus plans/setups | PASS: 15/15 in3 files; feature7 plus existing8 | Authentication, account isolation, persisted/restarted state, concurrent duplicate/retry receipts, real escrow, stock changes, pending transfer, stale/rejected commands and original whole-plan/setup atomicity |
| Final actual browser | PASS: 16/16,8 desktop +8 narrow, zero skips | Configure/preview/cancel/save fixed intent/apply, authoritative no-op, pending stock, stale stock/work rejection/refresh, bounds/gear exclusion and polling through a queued recipe transition |
| Typecheck, scoped lint, fresh browser build and diff checks | PASS | Source/build checks; existing large-chunk advisory remains |
| Documentation links | PASS | Final packet documentation |
| Strict documentation budget | Initially failed: production owner 10,222 estimated tokens against 10,000 | Earlier receipt/PR overstated this result; corrected in F38 with a localized owner split, preserving anchors and limits |

Initial browser14/14 passed on `8fd4350`. Independent review then identified local-dialog loss when an unfocused production page followed the Tender into the next recipe. A new actual browser regression failed2/2 on that source, because the modal disappeared. The narrow recipe-selection fix passed the final16/16. Logs: `.repo-local/f39a-polling-before.log`, `.repo-local/f39a-browser-final.log`; initial regression traces preserved. Final desktop/narrow confirmation screenshots were visually inspected for wrapping, scrollability and no horizontal overflow.

First unit run passed17/18 because one fixture omitted the required seed; the corrected independent fixture passed18/18. First PostgreSQL run passed14/15. The only failure was a test cleanup trying to sell beyond ordinary store buyback capacity; the actual stock/escrow/production assertions had passed. The fixture now uses another ordinary marketplace listing. Rerun15/15 passed; no store rule was weakened.

Independent source review found no further arithmetic, earned-pending, no-op, configured-snapshot or whole-plan-preflight defects. This receipt does not claim a new full registered gate, full browser sweep, Lab/restore, LAN, physical-device or human gameplay result. Those final continuation checks are separate; the historical and F41 counts are not fresh acceptance of this feature. LAN #120 still has the genuine interface prerequisite blocker.

## Compatibility and remaining proposal

Save schema 4 and battle rules 2 unchanged. Invalid requests preserve state under existing transaction rules; successful commands retain ordinary elapsed reconciliation. Unselected workers and pending output are preserved. Later stock changes do not alter configured batch counts. Inputs are consumed at completion only.

F39A is delivered only as a fixed replenishment batch. Adaptive target maintenance, restart behavior, multi-worker coordination and their policy decisions remain outside this slice and open in #135. Next selected packet: F40A bounded one-worker crafting chains, followed by F38 ordinary-craft reserve floors.
