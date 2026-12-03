# Production limit and compared-equipment action, December 3, 2026

**Status:** ACTIVE; F53 implementation and affected acceptance complete, clean-candidate qualification complete, publication pending; F54 implementation and initial-base browser acceptance complete, actual-base qualification pending.
**Owner:** root, sole Git/GitHub integration writer and runtime-wrapper owner.
**Issues/base:** [F53 #172](https://github.com/silveralcid/Idle-Buds/issues/172), then [F54 #173](https://github.com/silveralcid/Idle-Buds/issues/173); fresh main `cde4e0974c0d8fc3649b625f3e5b6bef4c49eb81`, tree `ee5800ba4f967ba6f96c5abec0fc650395f545bc`.
**Authority:** renewed owner continuation and Current Release's conditional small-capability rule. These are new December 3 decisions, not missing F41–F52 acceptance.

## Goal and accepted behavior

F53 makes the existing continuous-production intent finite without replacing the assignment. One explicit owned worker, gathering/crafting only, 1–10,000 further unawarded cycles, default one. After ordinary command reconciliation, validate a known structurally continuous current order, null remaining count, non-complete assignment, empty tail and bounded configured-work confirmation. Change only order.count and remainingCount. Preserve current deadline/time, pause/hold/status, maker, pending output, other workers and saved intent. Includes partial or reserve-held still-unawarded cycles; excludes already-awarded pending output. No automatic start/resume, execution preflight or scheduler mutation. Existing execution eligibility, storage/material recovery and finite queue progression remain authoritative. Capture later saves ordinary finite intent. Configuration snapshots intentionally exclude elapsed progress and do not introduce assignment-generation identity.

F54 adds an explicit application action to the current owned-equipment comparison. Inspecting remains local. The button submits only the selected exact instance ID or explicit null through existing equip, with current model eligibility and normal busy/retry restrictions. Missing/stale/currently equipped/ineligible selection cannot apply; ownership loss never chooses a replacement. Keep the existing selectors. No new command or stat/persistence/policy change for F54.

## Milestones, ownership and dependencies

| Phase | Exclusive ownership | Dependency | Exit evidence | Status |
| --- | --- | --- | --- | --- |
| F53 pure contract | Production agent: src/game/continuous-production.ts, then tests/e2e/continuous-production-limit.spec.ts | Selected #172 contract | Narrow mutation, real desktop/narrow flows | Implemented; affected checks pass |
| F53 independent authority tests | Restore/review agent: tests/unit/continuous-production-limit.test.ts and tests/integration/continuous-production-limit.test.ts | Named pure contract | Literal times/counts, atomicity, PostgreSQL receipts/isolation/restart | 13 unit and six PostgreSQL cases pass |
| F53 UI/contracts/docs | Root: App, shared props, assignment entrypoint/editor, types/validate/commands/MCP schema, all owning/routing docs | Selected #172 | Real accessible local review and authoritative command | Implemented; independent review complete |
| F54 independent lane | Connected agent: equipment-comparison.tsx, combat.tsx, tests/e2e/compared-equipment-action.spec.ts | Selected #173; develops from original base | Explicit exact-ID action and existing restrictions/retry | Implemented; initial 10 browser cases pass |
| F53 verification/integration | Root; independent review delegated after disjoint writers finish | F53 implementation | Affected unit/real PostgreSQL/browser, selected registered checks, exact-tree publication | 123 automated/34 browser, selected registered checks and 79 helpers pass; publication next |
| F54 reconciliation/combined qualification | Root; production/review agent independent review | Actual F53 integration | Affected checks plus full registered combined gate and separate restore | Planned |

Branches are feat/continuous-production-limit and feat/apply-compared-equipment in isolated worktrees. Agents must not run Git/GitHub mutations or database/browser/Lab wrappers. Root serializes all fixed-port wrappers with VITEST_MAX_WORKERS=1; native browser projects use their separate servers/databases. Preserve other worktrees.

## Verification and rollback

F53 independent expected outcomes include a four-second Scrap cycle limited at 1.5 seconds to two completions at four and eight seconds; normal reconciliation before limiting; paused partial work; reserve-held zero-time recovery; pending gear's exact roll retained and excluded from count; ordinary missing-input/storage recovery; subsequent queue admission/capture; invalid/stale/foreign/finite/battle/nonempty-tail refusal; online/offline partitions; real PostgreSQL persistence, concurrency, receipts and restart; actual desktop/narrow local cancel, polling, stale/race refusal, reload and same-ID lost-response recovery. Verify new HTTP/MCP validation.

F54 actual desktop/narrow tests cover command-free inspection, exact IDs among similar gear, weapon/armor/unequip, full-storage swap versus unequip, skill/patrol blocks, real ownership loss and post-click races, preservation of other assets/work/presets/defense, reload and same-ID recovery. Reuse current equipment model and database checks. Independent expected results must not call the implementation to derive themselves.

Normal code reverts require no save migration. Save schema 4, battle rules 2, eight migrations and release envelope stay unchanged. A broad scheduler rewrite, unsafe progress semantics or unavailable affected browser/database acceptance stops that packet. Genuine LAN #120 and human/device observations remain separate; never fake interfaces, weaken assertions or relabel the full result. The prior F52 988/314 acceptance remains historical, not a pass of new code.

## Current checkpoint and next action

Both gaps were independently qualified against fresh main; no competing PR/writer was found. The new Node interface probe again failed with uv_interface_addresses. F53's initial pure run passed 13 cases; its affected real PostgreSQL/unit/tool/MCP run passed 123 cases across 13 files, and actual browser acceptance passed 34 cases, 17 per viewport. Lint/typecheck and independent source/test-design review passed. These runs exercised uncommitted implementation contents subsequently committed unchanged in the clean candidate below; no full combined gate is yet claimed. Root inspected the desktop paused preview and narrow reserve-held/stale states. F54's original-base browser run passed 10 cases; a later test-only framing improvement captures tall comparisons in the actual viewport instead of stitching a fixed header over the table. Its unchanged behavior still needs qualification on actual F53 main.

Clean F53 candidate `35cd7aa572c90a726bb4c626c4b5152e31bceb3e`, tree `45e9004a35e33b9b3ede414ce18211c719024316`, passed registered lint/types/build/Lab/content and all 79 helpers. A disposable deadline-reset fault failed its targeted timing case as intended and was restored/removed. The [F53 receipt](../../evidence/tests/continuous-limit-f53-2026-12-03.md) records exact source, commands, results, artifacts and unrun coverage. Next: publish/verify/merge its exact tree, then reconcile F54 to actual main and execute the combined gate and separate cold restore. Root records exact heads, results, retained failures and next action in the existing issues/master and canonical continuation. No F55 or broader adaptive #135/#136 policy is selected; C05 remains deferred. No deployment, paid infrastructure or Actions enablement.
