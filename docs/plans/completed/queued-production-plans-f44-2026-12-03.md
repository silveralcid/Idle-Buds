# F44 execution: queue saved finite plans

**Status:** implementation, independent review and affected application acceptance complete. #152 owns final publication/integration identity.
**Owner:** root, sole integration writer.
**Issue / branch / base:** [#152](https://github.com/silveralcid/Idle-Buds/issues/152), `prod/f44-queue-saved-plans`, `4ac1354390510fa798c8348413c9b7505e9fed67`.

## Scope and existing rules

Append one saved finite individual plan to one explicit worker's existing finite queue. Reuse ordinary `queueActivity` admission/execution on a private candidate, then commit only the selected queue. Preserve current progress, pause/holds, existing tail, other workers and saved intent after ordinary reconciliation. Keep five waiting slots, current eligibility and Tender/Bud rules, including an already-legal finite battle prefix. No replacement, automatic start/resume, truncation, coalescing, reservation or new scheduler/persistence/content/balance.

A bounded snapshot covers source plan, selected worker and configured current order/queue, excluding ordinary elapsed progress. Preview/refresh/cancel are read-only; changed source/work requires refreshed confirmation. One atomic authenticated `queueProductionPlan` command prevents partial append on a later failure. #152 owns full acceptance and limits.

## Exclusive lanes and dependency order

| Owner | Paths | Exit evidence |
| --- | --- | --- |
| next_capability | Game production-plan helper/command/types/validation/index and MCP schema | Frozen atomic implementation and published interface contract |
| f43_review | `src/ui/production-plans.tsx` only | Separate Queue plan review, stale handling and preserved replacement flow |
| checkpoint_review | New queued-plan unit/PostgreSQL/browser tests | Literal queues, preservation/rejection, actual desktop/narrow flow |
| root | Owning docs, evidence, runtime wrappers and GitHub/Git | Affected plus appropriate integration checks, independent review, exact-tree normal merge |

Agreed helper names: `productionPlanQueueSnapshot`, `productionPlanQueuePreview`, `queueProductionPlan`; command fields `slot`, `workerId`, `expected`. The preview provides `plan`, candidate `activity`, `expected` and optional `error`. Core/UI/test owners coordinate exact types before dependent edits. No lane runs database/browser/fixed-port wrappers or commits; root serializes them with `VITEST_MAX_WORKERS=1`.

## Verification and rollback

Require manual/online/offline equivalence, exact tail ordering/counts/maker intent, genuine partial/pause/reserve preservation, late-order atomic rejection, current capacity/eligibility, stale confirmations, real PostgreSQL persistence/isolation/retry/idempotency, and actual desktop/narrow success/refusal. Recheck existing queue/replacement and affected command/MCP callers. Read-only independent review follows the frozen candidate. Normal revert restores the old UI/command availability; ordinary queued orders need no save migration.

## Current checkpoint

F43 is merged through #151 at the base above. F44 passed 52 focused unit/PostgreSQL and 12 new browser cases. The clean registered checkpoint on `ae8a523` passed 843 automated and 213 ordinary browser cases, with two LAN prerequisite failures and one reproduced pin-test readiness failure; lint/types/build/Lab/content passed. Test-only `626615e` corrected that race and passed all six pinned-objectives browser cases without changing runtime source. The [F44 receipt](../../evidence/tests/queued-production-plans-f44-2026-12-03.md) preserves exact sources, failures and limits. The original registered result stays FAIL_OR_BLOCKED. F45 #153 is separately selected and must reconcile to the actual F44 merge before acceptance. This completed plan records lanes; the canonical continuation and GitHub own live handoff/integration status.
