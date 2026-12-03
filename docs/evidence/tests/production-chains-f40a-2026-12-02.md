# F40A bounded single-worker crafting chains

**Date:** December 2, 2026 (owner timezone). **Scope:** first slice of [#136](https://github.com/silveralcid/Idle-Buds/issues/136), which remains open for broader orchestration decisions.
**Integration base:** `9342c7e4c36109189e045ac575a1109a375c726f` (F39A integrated).
**Integrated runtime candidate:** `0121143be0f4e13c1892420bdad6c90932078936`. Isolated implementation `0127a987a368a23190c4bd99b8d3f1b198cbc945` and test follow-up `2c4aa7987237851f9dcb1ac7df79e13e5664b74c` were applied onto this base. Additive command imports, recipe controls and owner documentation conflicts were reconciled while retaining both B/C capabilities and the polling-selection correction. PR/master #6 own publication and actual merge identity.
**Integrated:** [PR #144](https://github.com/silveralcid/Idle-Buds/pull/144), main `b4f7995e6e93a5a7fbe1e4506bb476ff740be471`. The [combined continuation receipt](production-capabilities-2026-12-02.md) records final source binding and all packet merges.

## Player result and implementation

Build crafting chain turns a finite final recipe into at most six ordinary finite craft orders for one explicitly selected worker. Shared stock, repeated intermediates and rounded surplus are counted once. Leaf materials must already be held. The Tender may cross skills; a Bud must satisfy every order and stay within its current skill rules. Missing references, cycles, ambiguous alternatives without a choice, unmet prerequisites, insufficient held leaves and exceeded order limits reject the result.

The existing pure F28 accountant moves locally from `src/ui/material-plan.ts` to `src/game/material-plan.ts`; the old import path forwards exports. The new `production-chains.ts` groups required producer batches, constructs actual producer/consumer dependency edges and topologically orders them. Aggregated inspection lines are never directly treated as an execution queue. Synthetic independent fixtures cover quantity rounding, repeated branches, alternatives, cycles and six-order rejection. The canonical Tide Capture Kit chain consolidates repeated Portal Compound into two cycles so the entire dependency chain fits six orders.

Preview shows exact orders, held-stock assumptions and selected work replacement. Authoritative application reconciles elapsed work, recompiles and compares the confirmed sequence plus selected configured work. Changed quantities/sequence or replacement require refreshed confirmation. The full generated queue uses the existing private `prepareProductionPlan` preflight without modifying saved slots. Applying replaces only selected unfinished work under ordinary semantics, preserves unselected workers and pending output, and consumes inputs at ordinary completion. Other work may later spend the same inputs and cause normal blocking; there is no reservation or replanning.

Save chain as plan is separate F41 authoring with bounded selected-slot conflict checking. Saved intent contains ordinary fixed orders, not stock assumptions. UI implementation reuses F28/F29 views, existing recipe controls and native forms. No dependencies, save migration, scheduler, content or balance changes.

Primary sources: `src/game/production-chains.ts`, `src/game/material-plan.ts`, `src/ui/production-chains.tsx`, existing commands/types/validation/MCP and localized material/recipe controls.

## Fresh verification

All shared wrappers serialized with `VITEST_MAX_WORKERS=1`, real disposable PostgreSQL 18.7, Node 24.22.3 and Chromium 158. Desktop1280×800 and narrow390×844 use separate server/database instances.

| Check | Observed result | Scope |
| --- | --- | --- |
| Isolated independent unit | PASS: 14/14 | Independently expected queues/rounding, shared stock, choices/cycles/bounds, manual equivalence, full-queue rejection, unselected work, offline/online, external spending/storage, unchanged queues after extra stock |
| Isolated real PostgreSQL | PASS: 4/4 | Persist/restart, authentication/isolation, concurrent duplicate receipts, stale reconciliation/failure retry and final-prerequisite rejection |
| Isolated browser | PASS: 14 unique cases across both viewports after test-label correction | Six new chain cases plus eight existing material/plan cases |
| Integrated unit and PostgreSQL | PASS: 60/60 in7 files,22.53 seconds |41 unit cases (chain/replenishment/material) and19 real PostgreSQL cases (chain/replenishment/plans/setups), exact integrated candidate |
| Integrated affected browser | PASS: 30/30,15 desktop +15 narrow, zero skips;59.5/53.0 seconds | Chain, replenishment, materials and saved-plan workflows on the exact integrated source, including the shared polling fix |
| Typecheck, full lint and diff checks | PASS | Exact integrated source |
| Final documentation links | PASS | Final packet documentation |
| Strict documentation budget | Initially failed: production owner 10,870 estimated tokens against 10,000 | Earlier receipt/PR overstated this result; corrected in F38 with a localized owner split, preserving anchors and limits |

Integrated commands: `node tools/test.mjs unit tests/unit/production-chains.test.ts tests/unit/production-replenishment.test.ts tests/unit/material-plan.test.ts tests/integration/production-chains.test.ts tests/integration/production-replenishment.test.ts tests/integration/production-plans.test.ts tests/integration/production-setups.test.ts`, then `node tools/test.mjs browser production-chains.spec.ts production-replenishment.spec.ts material-plan.spec.ts production-plans.spec.ts`. Logs: `.repo-local/verification/f40a-integrated-unit-pg.log` and `f40a-integrated-browser.log`.

The isolated first browser run passed12/14; the two failures were test selectors using shortened Tide/Prism Kit labels instead of the canonical Capture Kit names. Only those selectors changed. Corrected desktop/narrow case passed2/2 with unchanged runtime, and the final integrated run rechecks the complete affected set. Earlier readonly synthetic-fixture typing was corrected before unit/typecheck acceptance. Narrow exact six-order confirmation and desktop stale-rejection screenshots were inspected for wrapping and scrolling; no horizontal overflow. No runtime defect was found by the independent C review; the separate B shared polling fix is retained and covered on integration.

## Limits and next action

Save schema 4 and battle rules 2 unchanged. Compilation inspects physical inventory only, excludes pending/escrow/unearned sources, does not select workers automatically, and does not gather, purchase, patrol, reserve or adapt. Broader multi-worker/gathering/adaptive execution remains open in #136; delivering F40A does not close it.

No new full registered gate, full browser sweep, Lab/restore, LAN, physical-device or human enjoyment acceptance is claimed here. The final combined continuation checkpoint owns those executed results; LAN#120 remains independently blocked by the genuine private-interface prerequisite. Next selected implementation is F38 ordinary-craft input floors with bounded earned-cycle hold and shared reserve-aware accounting.
