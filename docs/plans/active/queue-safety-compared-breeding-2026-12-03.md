# Queue safety and compared-pair breeding, December 3, 2026

**Status:** #176 qualified, publication pending; F55 developed, actual-base qualification pending.
**Owner:** root, sole GitHub/integration and runtime-wrapper writer.
**Base:** `e87cb580c8e74079ef838213d117a5e2db37817e`.
**Issues:** [queue correction #176](https://github.com/silveralcid/Idle-Buds/issues/176), then [F55 #177](https://github.com/silveralcid/Idle-Buds/issues/177).

## Selected outcomes and limits

The renewed owner continuation first repairs a reproduced preservation defect: queue Remove/Up/Down can target a different order after command-time promotion. Require a bounded configured-work confirmation before new mutations. Preserve historical positional receipt replay without permitting new unconfirmed mutations. Keep ordinary progress, pauses, holds, pending output, limits and scheduling unchanged.

F55 then connects the exact pair inspected in Collection comparison to the existing breed command, with explicit primary direction and optional tonic intent. Nursery comparison stays read-only. No new command, genetics, timer, saved field, content, balance or broader adaptive policy. These are new decisions; completed F41–F54 remain complete. Current finite-count editing is qualified as a possible gap but is not selected.

## Exclusive lanes and integration order

| Lane | Owner and paths | Exit evidence |
| --- | --- | --- |
| #176 core | production_continuation: queue-action helper, commands/types/validation/MCP and existing caller/test migrations including Lab | Pure contract and affected callers pass; no unconfirmed new splice |
| #176 independent tests | queue_independent_tests: new unit and PostgreSQL queue-action suites | Literal expected queues, stale races, atomicity, persistence/isolation/retries and legacy receipt replay |
| #176 UI/browser | connected_continuation: ActivityQueue buttons and new browser suite | Genuine desktop/narrow race failure on baseline, then guarded actions/recovery on candidate |
| Integration/docs | root: owning docs, evidence, GitHub, branches and all wrappers | Independent review; affected actual-boundary checks; exact published tree and normal merge |
| F55 UI/browser | root owns Collection UI; connected_continuation owns six browser flows; production_continuation reviews; separate branch | Exact pair/tonic/eligibility/race/retry flows; reconcile actual #176 main before final qualification |

No agent writes another lane's files or runs a database/browser/Lab wrapper. Root serializes all fixed-port consumers with `VITEST_MAX_WORKERS=1`. Independent reviews exchange source/test authors after implementation.

## Verification and recovery

Root reproduced both wrong removal and wrong reorder through unchanged `applyCommand` at base `e87cb580`: Scrap ×1 with Fiber/Greens/Minnow waiting, submitted at 4,000ms. Fiber became current; positional removal deleted Greens and positional move swapped Greens/Minnow. Raw baseline output is ignored under `.repo-local/verification/queue-action-baseline.log`.

Use focused checks during edits, affected real PostgreSQL and actual desktop/narrow acceptance before each merge, and registered lint/types/test/build/Lab/content plus repository/docs/budget and applicable cold restore at the combined checkpoint. Preserve failures and source binding. Old positional requests need HTTP/MCP decoding for receipt replay because server decoding precedes lookup; execution must reject a new missing-confirmation request before mutation. No receipt-handler refactor is needed.

Fresh genuine interface enumeration still fails with `uv_interface_addresses`. #120 remains open; no fabricated interface or altered assertion. Human/physical observations remain separate. No Actions, deployment or spending. Rollback is a normal revert preserving saved data and historical receipts, never history rewriting.

## Current position and next action

Main remains the base above with no competing PR or writer. #176 clean candidate `4759041cbd5f1a67fcc3dd46620182622933271e`, tree `d0845204bf32d6563a65e37baf8dba6e390be48e`, passed 185 affected automated and 52 desktop/narrow browser cases, selected registered lint/types/build/Lab/content and independent review. Its [receipt](../../evidence/tests/queue-action-confirmation-2026-12-03.md) retains the four baseline browser failures, existing market-test rounding correction, type-only fixture correction and 79 helper passes on development source. Final edits are documentation only. Next: exact-tree normal #176 publication/integration. F55 development `cf0ebc446fc0984f3a7f7800e3d1408439ba8ce6` has independent source/test review but no runtime acceptance yet. Reconcile actual integrated #176 main, then affected and combined verification plus restore. No F56 is selected.
