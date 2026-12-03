# F47 execution: queue compiled crafting chains

**Status:** implementation, independent review and affected acceptance complete; combined qualification is recorded with its separate LAN failures. Final exact-tree publication/integration is tracked in #157/#6. Clean reconciled candidate `2f95874bb91479bc2ee785883718cb0756f216e1`, tree `1e0c906c11287b6cada2ae039f9ef5f4ce340f19`, passed 162 affected automated tests and 60 actual desktop/narrow browser cases.
**Owner:** root, sole integration writer.
**Issue / branch:** [#157](https://github.com/silveralcid/Idle-Buds/issues/157), `prod/f47-queued-chains`.
**Dependency satisfied:** development began from frozen F46 implementation `074f4a4694e58c5c86d252b28c1f5c79eae7d7cb`, based on then-main `135521cd3d88a042abf19cf0b1dbb258eafd2e4a`. F46 #156 integrated first and root normally reconciled its actual merged main before F47 application acceptance.

**Actual integration base:** F46 merged through [PR #158](https://github.com/silveralcid/Idle-Buds/pull/158), reaching `13fc7414448a967ced95749e50d4869d01148ede`, tree `1813753c3ef289bb1645883d2a4990c65f0bbd63`. Root normally merged this actual main before application acceptance, preserving frozen F47 runtime and tests while resolving owning-document conflicts. Independent review caught an obsolete active F46 plan restored by that merge; it was removed before combined qualification, retaining the authoritative completed copy.

Combined registered source: `1fd6b71af54c77733786af62c8c940861c2dffb0`, tree `d71de7ed69839f18cba22bc97f695fb47f1cc970`. The [F47 receipt](../../evidence/tests/queued-chains-f47-2026-12-03.md) records **898 automated and 246 ordinary browser passes**, two unchanged LAN prerequisite failures, all other selected registered checks passing, and source-bound affected evidence. Overall remains **FAIL_OR_BLOCKED**. Final changes are documentation only.

## Scope and reuse

Append a compiled one-worker finite chain directly without replacing active work or using a saved slot. Keep F40A's compiler/material accounting unchanged: current physical stock, held leaf inputs, explicit alternatives, dependency order and existing input floors. No future-prefix output or consumption forecast, reservation or adaptive replanning. Earlier work may spend shown inputs before the chain starts and cause ordinary waits; the review explains that possibility.

Reuse the existing private plan-queue rehearsal through a narrow export from `production-plans.ts`. The whole sequence must fit five waiting slots after the existing tail and pass ordinary queue admission before only that tail is committed. Six-order replacement chains refuse queueing. Existing work, pauses/holds, pending output, saved slots and unselected workers are preserved. New `queueProductionChain` fields match `applyProductionChain`: root, explicit worker, alternatives and expected confirmation. `queuedProductionChainPreview` reuses compilation and the existing exact-order/configured-work confirmation. No saved shape or rule-engine change.

## Exclusive lanes

| Owner | Paths and responsibility |
| --- | --- |
| root | Chain authority, narrow queue-helper export, shared command/MCP contracts, owning docs/evidence, all wrappers and Git/GitHub integration |
| f43_review | `src/ui/production-chains.tsx` only, reusing F46's completed queue comparison |
| checkpoint_review | New queued-chain unit/PostgreSQL/browser files after F46 tests are frozen |
| f44_review | Independent actual source/test/evidence review, read-only |

Root serializes DB/browser/fixed-port checks across both worktrees with `VITEST_MAX_WORKERS=1`. Lanes do not run wrappers, commit or publish. The [selected scope](../../project/CURRENT-RELEASE.md#conditional-continuation-f47-queue-crafting-chains) and [production-controls owner](../../design/bible/production-controls.md#queue-compiled-crafting-chains-f47) remain canonical.

## Acceptance and rollback

Independent exact queues/manual equivalence; all saved slots and current partial/paused/reserve-held work preserved; final generated-order atomic refusal through direct dispatch and real PostgreSQL; queue/capacity/skill boundaries; reserve-aware intermediate quantities; authoritative stock/floor/work changes versus ordinary elapsed progress. Exercise the held-compound/prefix-Prism-Kit/tuner-only fixture through normal missing-input recovery without inserting new orders, plus storage recovery and online/offline equivalence.

Real PostgreSQL persistence/restart, isolation, duplicate/competing confirmations and rejection/reconciliation receipts. Actual desktop/narrow placement, read-only material/worker review/cancel, complete append, stale authoritative rejection and committed-but-lost-response same-ID Retry. Existing replacement, chain saving and saved-plan/setup/batch queue flows remain regressions. Obtain source-matched affected acceptance on actual merged base, applicable registered checks, independent review and exact-tree normal integration. A normal revert removes the new action while ordinary appended orders remain compatible. LAN/physical acceptance, broader #135/#136 and deferred C05 remain separate.
