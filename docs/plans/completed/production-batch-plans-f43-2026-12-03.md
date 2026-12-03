# F43 execution: save replenishment batches

**Status:** implementation and affected acceptance complete; [#150](https://github.com/silveralcid/Idle-Buds/issues/150) owns publication and integration status.
**Owner:** root, sole integration writer.
**Issue / branch / base:** [#150](https://github.com/silveralcid/Idle-Buds/issues/150), `prod/f43-saved-replenishment`, `fd5b994b605e16fc3198d65722a2d6ee60a2d51e`.

## Scope and reuse

The December 3 continuation selects the [bounded F43 scope](../../project/CURRENT-RELEASE.md#conditional-continuation-f43-save-replenishment-batches). Save the exact reviewed positive replenishment batch through existing F41 authoring without starting it. Keep save review detached from polling and older application confirmation. Existing plan-slot conflict checks, limits and structural/application separation remain authoritative. Reuse the existing chain save form only where both concrete consumers share it; no new command, persisted target, scheduler, dependency, content or balance change.

## Lanes and dependency order

| Phase / owner | Exclusive paths | Exit evidence | Status |
| --- | --- | --- | --- |
| UI / next_capability | Replenishment, chain and one small shared save component under `src/ui/` | Frozen reviewed implementation at `4015af6` | Complete |
| Browser / checkpoint_review | `tests/e2e/production-replenishment-plans.spec.ts` | Five new cases per viewport; all 44 affected browser cases pass | Complete |
| Integration / root | Owning docs, evidence, GitHub and all runtime wrappers | 65 affected unit/PostgreSQL,44 browser and registered static pass; independent review complete | Publish exact reviewed tree |

Root serializes database, browser and fixed-port tools with `VITEST_MAX_WORKERS=1`. Agents do not run wrappers or commit. A separate reviewer checks the actual frozen diff before integration.

## Acceptance and rollback

Prove positive save before application, exact fixed count, stable review/name across polling, stale application versus fresh save review, competing slot edits, zero/invalid refusal, locked future intent, read-only cancel/back, reload and separate application. Preserve paused partial work, other workers, inventory, pending output and other saved slots. Reuse existing real PostgreSQL authoring/replenishment tests for persistence, isolation, retries and idempotency; exercise existing chain saving after extraction. Use normal revert if needed; no persisted shape changes require migration.

## Current position

Locked dependencies were restored with `npm ci`. Standard Playwright browser download failed with CDN 403; the previously documented Chromium 158 package was fetched through npm, integrity-verified and launch-qualified with default Playwright settings. The [F43 receipt](../../evidence/tests/production-batch-plans-f43-2026-12-03.md) binds the passing affected application checks to clean `4015af6`; later edits are documentation only. LAN #120 remains independently blocked by its genuine private-interface prerequisite; no LAN test is weakened or skipped through configuration. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) remains the handoff owner.
