# F50 execution: prepare finite patrol encounters

**Status:** implementation, independent review and affected qualification complete; #164/#6 own exact publication and integration.
**Owner:** root, sole integration writer.
**Issue / branch:** [#164](https://github.com/silveralcid/Idle-Buds/issues/164), `prod/f50-finite-patrols`.
**Starting main:** `9c734ca20b0a4f2b07c9f09d18d5f64ddc419d12`, tree `6f165bdaf88b4ca7684c9f29891fdd95d49703de`.

## Scope and reuse

Expose existing finite battle orders through optional Prepare patrol: one canonical zone, 1–10,000 encounters and explicit start/replace or queue for the Tender. An encounter counts whether won or lost. Preserve continuous patrol controls. Preview and Cancel are local; choices survive polling. Show current work/tail, replacement consequences or queue preservation, ordinary requirements and five waiting slots. Formation, equipment and capture settings apply when the encounter resolves, with no preset binding or reward prediction.

Adapt ordinary startActivity/queueActivity, one deterministic scheduler, transactions/receipts, Modal and existing activity queue controls. No new command, saved shape, dependency, content, balance or battle-rules version. Combat shows remaining encounters and waiting work, and does not offer Resume for completed finite patrols. An independent fixture reproduced a completed-output/pause defect: Resume scheduled an already completed order instead of promoting its tail after pending output cleared. A localized zero-count branch now reuses finishOrContinue, preserving ordinary event ordering and earned rewards. The initial two invalid equipment-change fixtures were corrected to legal Eat recovery before reproduction.

## Exclusive lanes

| Owner | Responsibility |
| --- | --- |
| root | Scope/docs/evidence, independent review, all runtime wrappers and Git/GitHub integration |
| next_connected_gap | Finite patrol UI/model and localized queue presentation reuse; subsequent independent F51 core review |
| finite_gather_tests | Independent unit, real PostgreSQL and desktop/narrow browser fixtures |
| next_production_gap | Disjoint F51 core; independent F50 source review after its freeze |

Root serializes database/browser/fixed-port suites, always with `VITEST_MAX_WORKERS=1`. F51 [#165](https://github.com/silveralcid/Idle-Buds/issues/165) must normally reconcile actual F50 main before its qualification. No packet beyond these two is selected.

## Acceptance and delivery

Prove literal finite counts including defeats, mixed Tender transitions, unchanged ordinary rewards/capture and online/offline execution; preserve partial progress, pause, reserve holds, pending output, unselected work and saved intent when queueing. Reject invalid, locked, continuous-current, full, idle and non-Tender requests atomically. Real PostgreSQL covers persistence, isolation and duplicate requests. Actual desktop/narrow flows configure/preview/cancel/start/queue, retain choices across polling, recover pause/pending conditions and lost responses, and retain continuous patrol/replay/preset behavior.

Run affected unit/database/browser checks, selected registered static/Lab/content and repository documentation/helpers on frozen source. Record failures and corrections. Independently review actual diff, bind evidence to exact tested source, publish an identical tree, fetch/compare head and integration base, normally merge and verify main. The later F51 checkpoint runs the combined registered gate. LAN remains a genuine prerequisite block; do not claim its acceptance from unrelated production checks.

## Qualified source and next action

Clean source `0f18303671681a9c575bb1ff29baa4a0eb4c4ed0`, tree `1b924843cb06323393983bd067e78cebb234aa4a`, passed 147 affected unit/real PostgreSQL/server tests and 34 actual desktop/narrow browser cases. Registered run `20261203T173321Z-e393aa1b` passed lint/typecheck/build/Lab/content; Lab four cases/34 assertions, content zero errors/warnings. Helpers passed 79/79. The [F50 receipt](../../evidence/tests/finite-patrols-f50-2026-12-03.md) preserves initial fixture failures, reproduced resume defect, generic crafting regression, final full-width layout correction and exact sources. Final documentation changes leave application/tests unchanged.

Publish the exact reviewed tree, fetch/compare head and base, normally merge and verify main; record identities in #164/#6. Then normally merge actual F50 main into F51 and qualify its complete authority/editor/tests. The combined registered gate belongs to that next checkpoint. No further packet is selected; LAN and human/device acceptance remain separate.
