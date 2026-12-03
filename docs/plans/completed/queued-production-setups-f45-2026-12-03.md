# F45 execution: queue saved production setups

**Status:** implementation, independent review and affected acceptance complete; final publication/integration tracked in #153/#6.
**Owner:** root, sole integration writer.
**Issue / branch:** [#153](https://github.com/silveralcid/Idle-Buds/issues/153), `prod/f45-queue-saved-setups`.
**Integration base:** F44 #152 merged through [PR #154](https://github.com/silveralcid/Idle-Buds/pull/154), reaching `6c8595d8c535539b024622c1a98b1dcc5c84bd90`. Development began from frozen `ae8a523`; root then normally merged actual F44 main into this isolated branch before acceptance. Clean qualified source is `7d3fc960f44b8644c629752ebb5bb0e59b95e796`, tree `1e873750f4730eb281b4f50a791629aae1577416`. The [F45 receipt](../../evidence/tests/queued-production-setups-f45-2026-12-03.md) records **151/151 affected unit/real PostgreSQL/server/MCP tests and 54/54 desktop/narrow browser cases**, plus registered lint/typecheck/build/Lab/content. Final documentation and exact-tree delivery follow without application/test changes.

## Scope and existing rules

Append the ordinary finite orders of one saved setup to one to four explicitly mapped distinct workers. Keep their current finite work and waiting tails, and reject the entire command when any entry cannot fit or satisfy existing queue admission. Only selected queue arrays change after ordinary reconciliation. Preserve genuine partial cycles, deadlines, remaining counts, pause/holds, pending output, inventory, unselected workers and saved intent. Five waiting slots, existing eligibility and Tender/Bud rules remain.

This is explicit atomic configuration. Workers continue independently; no cross-worker completion order, material reservation, adaptive planning or automatic start/resume is introduced. Broader #135/#136 decisions remain open. No save migration, scheduler, content, balance or dependency change.

## Exclusive lanes

| Owner | Paths | Exit evidence |
| --- | --- | --- |
| f45_core | Setup helpers, command types/validation/dispatch, MCP schema; minimal demonstrated plan-helper reuse if needed | Whole-setup atomic append and bounded source/mapping/work snapshot |
| f43_review | `src/ui/production-setups.tsx` | Explicit mapping, frozen read-only review/refresh, separate append/replacement, visible retry recovery |
| checkpoint_review | New queued-setup unit, PostgreSQL and browser suites | Literal queues, last-worker rejection, preservation, concurrency and actual desktop/narrow flows |
| root | Owning docs/evidence, runtime wrappers, Git/GitHub | Base reconciliation, source-matched qualification, independent review and exact-tree normal integration |

Contract: `queueProductionSetup` carries `slot`, `workerIds`, `expected`. Helpers are `productionSetupQueueSnapshot` and `productionSetupQueuePreview`, whose result exposes optional `setup`, `activities`, `expected`, `error`. Lanes coordinate dependent types/selectors directly. No lane runs wrappers or commits; root serializes database/browser/fixed-port suites with `VITEST_MAX_WORKERS=1`.

## Verification and rollback

Require exact manual-queue equivalence, online/offline behavior, atomic late-order/final-worker refusal, ownership/remapping/capacity limits, genuine partial/paused/reserve preservation, stale configured-work/source/mapping rejection with elapsed-only validity, and real PostgreSQL persistence/isolation/retry receipts. Exercise desktop/narrow mapping, command-free inspection/cancel/refresh, whole append, stale server race and committed-but-lost-response same-ID Retry. Recheck F44 plan append, setup replacement and authoring/reuse. Independent actual diff/evidence review precedes publication.

A normal revert removes the new action/command; already appended ordinary orders remain compatible without migration. LAN and physical/human acceptance keep their separate observed status. #153 and the existing canonical continuation own live handoff details; this file coordinates the selected implementation rather than creating another backlog.
