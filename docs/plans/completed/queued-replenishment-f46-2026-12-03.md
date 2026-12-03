# F46 execution: queue fixed replenishment batches

**Status:** implementation, independent review and affected acceptance complete; final publication/integration tracked in #156/#6.
**Owner:** root, sole integration writer.
**Issue / branch:** [#156](https://github.com/silveralcid/Idle-Buds/issues/156), `prod/f46-queued-replenishment`.
**Starting main:** `135521cd3d88a042abf19cf0b1dbb258eafd2e4a`, F45 through PR #155. Live main was fetched clean with no competing PR. Prior worktrees remain preserved.

Clean final application/browser source: `5145555bd6ae45e41823f7c48c6adeeb0b8f7831`, tree `eaf21c235119a0e027ed29fdc1f596afc4dbe88f`. The [F46 receipt](../../evidence/tests/queued-replenishment-f46-2026-12-03.md) records **137 affected automated and 54 desktop/narrow browser passes**, registered lint/types/build/Lab/content, source binding and both test-fixture corrections. Final changes are documentation only.

## Scope and reuse

Directly queue one confirmed replenishment batch after an explicit worker's current finite work/tail, preserving current progress and every saved slot. Existing replacement stays the default separate choice; switching placement invalidates review. Reuse the unchanged earned-stock calculation, bounded configured-work snapshot, ordinary queue admission and authenticated receipts. Positive changes require refresh; satisfied authoritative stock retains F39A's strict validated no-op. No future-output credit, target persistence/adaptation, automatic restart, new scheduler, migration, content or balance policy.

The [Current Release](../../project/CURRENT-RELEASE.md#conditional-continuation-f46-queue-replenishment-batches) and [production-controls owner](../../design/bible/production-controls.md#queue-fixed-replenishment-batches-f46) own exact semantics. New `queueReplenishment` fields match existing `replenishProduction`: explicit recipe/worker/desired stock/confirmed cycles/work snapshot. `queuedReplenishmentPreview` rehearses ordinary queue admission privately. Only the selected queue is committed after success. Truthful worker comparison must use queue admission rather than replacement eligibility.

## Exclusive lanes

| Owner | Paths and responsibility |
| --- | --- |
| root | Game replenishment, command types/validation/dispatch, MCP schema, one API receipt-notice predicate, owning docs/evidence, all runtime wrappers and Git/GitHub integration |
| f43_review | Replenishment editor and localized worker-comparison/model queue mode |
| checkpoint_review | Three new queued-replenishment unit/PostgreSQL/browser files, with independent literal outcomes |
| f44_review | Independent source/scope, actual diff and source-bound evidence review; read-only |

Root serializes database/browser/fixed-port checks with `VITEST_MAX_WORKERS=1`. Other lanes do not run wrappers, commit or write GitHub. New feature qualification is separate from the earlier F45 evidence. The current runtime/dependencies/Chromium are present; the genuine-interface probe still fails `uv_interface_addresses`, so LAN #120 remains separate.

## Acceptance and rollback

Require literal queue/manual equivalence; finite-prefix/capacity/worker restrictions; partial/paused/reserve-held and unselected/pending/saved preservation; strict invalid-command and stale positive rejection; authoritative satisfied no-op; unearned-prefix exclusion; ordinary fixed execution, blocking/recovery and online/offline parity. Real PostgreSQL covers persistence/restart, isolation, duplicate/competing requests and reconciliation/rejection receipts. Actual desktop/narrow flows cover placement, read-only review/cancel/worker inspection, explicit append, stale races and committed-but-lost-response same-ID Retry. Existing replacement, saving and saved-plan/setup queue flows remain regression consumers.

Obtain affected application acceptance on frozen source/current base, appropriate registered static/Lab/content and helper/docs/budget checks, independent review, then exact-tree connector publication if ordinary push remains unavailable. Verify fetched published tree, exact PR head/base and normal merged tree. A normal revert removes the entrypoint/command while already appended ordinary orders remain compatible. Broader #135/#136 and C05 retain their status. The existing canonical continuation and #156/#6 own handoff; no competing backlog is created.
