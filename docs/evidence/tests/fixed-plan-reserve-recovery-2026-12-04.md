# Fixed-plan and production-floor recovery, December 4, 2026

## Claim and source boundary

[#192](https://github.com/silveralcid/Idle-Buds/issues/192) restores visible local Cancel after an unconfirmed fixed batch/chain plan save or production-floor edit. The shared fixed-plan form supplies two entrypoints; the floor editor is the second changed component. Completed #188's four controls remain complete. Dismissal does not undo the submitted write: it exposes existing original-request Retry.

| Boundary | Commit | Tree |
| --- | --- | --- |
| Integrated starting main | `baa2c2666d0f67ba66a9f85c6786e4b94cdd82a4` | `aef24c0e3b47de4627389d9e7b306875b6f204e2` |
| Clean unchanged-application reproduction | `c456fec6d88a70d416b9258e9c9cb19ee28b10a0` | `f21e6394cb6b06c74a2870cbdfcea218620b59b7` |
| Clean corrected qualification | `198d597fb1dc0115888482ac793c27e2adf7eecc` | `e539dca6854bbff31f7f058c0a7fe495505f77b6` |

The reproduction changes only documentation and `tests/e2e/fixed-plan-reserve-recovery.spec.ts`. A complete diff against starting main confirmed identical application/server/tools/dependencies/verification configuration. The correction removes exactly two `disabled={disabled}` bindings from Cancel in `src/ui/fixed-production-plan-save.tsx` and `src/ui/production-reserves.tsx`; test source stays identical. Final documentation preserves qualified runtime/tests/tools. Its initial whitespace check found an extra blank line at EOF; that documentation-only formatting issue was corrected before publication. #192/#6 own final local/published/merged identities and exact-tree integration verification.

## Environment and commands

Linux x86_64, Node 24.22.3, npm 11.19.1, the repository's real disposable PostgreSQL wrapper and qualified task-local Chromium. Browser projects use desktop 1280×800 and narrow 390×844. Each project owns an isolated database/server; root serializes wrappers across worktrees. No production database, deployment or hosted Actions was used.

Baseline, exit 1:

```bash
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium node tools/test.mjs browser fixed-plan-reserve-recovery.spec.ts
```

**Six failures, four passes:** each viewport failed all three settled Cancel-enabled assertions, receiving disabled, while both Escape controls passed. Desktop completed in 33.7s; narrow in 31.5s. Every failure reached a real successful write and the settled unconfirmed notice. This establishes the visible dismissal defect, not missing keyboard recovery. The 26-file failed artifact directory was retained before the corrected wrapper ran.

Corrected source, exit 0:

```bash
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium node tools/test.mjs browser fixed-plan-reserve-recovery.spec.ts production-replenishment-plans.spec.ts production-chains.spec.ts production-reserves.spec.ts production-dialog-recovery.spec.ts
```

**50 passed, 25 per viewport, five files.** Native summaries report desktop 1.4m and narrow 1.2m. This includes the ten new cases plus existing fixed-batch, chain, reserve and prior dialog-recovery behavior. These totals are not added to the failing baseline.

```bash
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run --name lint --name typecheck --name build --execute
```

Registered `20261204T163256Z-677ee9e0` is **PASS** for those three selected slots on clean `198d597`, unchanged before/after: lint 0.370s, typecheck 2.243s, build 2.308s, all exit 0. The build retains its nonblocking large-bundle notice. A selected process pass is not a full-suite, security, Lab, content or restore claim.

## Behavior and preservation

The new matrix covers batch save, compiled-chain save and floor editing with Cancel, plus batch/floor Escape controls. Registration and configured work, saved-slot and floor setup use ordinary authenticated commands. Only chain unlock/stock setup uses the existing guarded progressed fixture in disposable PostgreSQL; this is controlled progressed-state acceptance, not a fresh acquisition journey.

Accounts retain paused Tender work, its Fiber tail, three saved plans and two reserve floors. Expected commands and canonical saved-slot text are independent literals. Batch saving writes three Capture Kit cycles. Chain saving writes one Portal Compound cycle followed by two maker-signed Portal Tuner cycles. Floor editing changes Scrap from one to five, retaining Fiber two.

The intercepted request executes against the real server with `route.fetch()`; only delivery of its successful response is aborted once. Assertions wait for the settled unconfirmed notice and verify Save/fields and fixed-plan Back remain disabled. Corrected Cancel is visible, in the viewport and enabled. Closing sends no command. A later authenticated rename or Scrap-floor-seven edit makes accidental re-execution observable: Retry sends the identical original UUID/payload, returns the entire original receipt and refreshes to the later saved state. Complete `PlayerView` comparisons allow only reconciliation time and the designated saved plan/floor to differ. Other work/tail, saved intent, stock and ownership remain equal.

Six corrected pending-dialog images were inspected, one per affected entrypoint/viewport, plus two baseline examples. Cancel is visible and distinct from disabled mutation controls. The narrow batch image is intentionally scrolled to the action row and clips its top heading; it does not establish simultaneous visibility of the entire dialog. Actual pointer dismissal and receipt recovery are browser assertions. No physical touch/controller or human-play acceptance is implied.

Independent source/test review found no blocker and checked literal expectations, fixture inputs, later-edit preservation and the unchanged pending-request owner. Final independent review verified all 16 artifact hashes, the three included native-log hashes against receipt metadata, source/tree boundaries, raw browser totals and owning-document consistency. It separately inspected corrected/baseline narrow batch captures and confirmed the documented clipping. No new test execution was claimed by review.

## Compatibility and limits

Back, Save, draft restrictions, authoring conflicts, modal behavior, commands and receipts are unchanged. Save schema 4, battle rules 2, migrations, dependencies, scheduler, content/balance and release limits are unchanged; normal rollback needs no save migration.

Fresh genuine interface enumeration on starting main returned `ERR_SYSTEM_ERROR` at `uv_interface_addresses`. No targeted LAN suite was run after that prerequisite failure, and no interface mock/bypass was used. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120), separate [physical-play acceptance](../manual-qa/physical-play-packet-2026-12-01.md), broad #135/#136 semantics and deferred C05 retain their status. No new full unit/browser suite, Lab/content, helper test, security audit or cold restore result is claimed for this correction.

#192 subsequently integrated through [PR #194](https://github.com/silveralcid/Idle-Buds/pull/194) at main `b2120e7e264424fa04bbe82bb06d5137b92ff2cb`. Reviewed local `ee311d80c6cbfe0b3827b4b525f848b57819cfb9`, published/fetched `b43306f21a0ab9b8cf75f5e0cf352a2e3aceeab6` and merge share tree `7cae9cd84278532584330721cd44d0a9d2c14a98`; complete equality, normal parents and clean primary main were verified. [F59 #193](https://github.com/silveralcid/Idle-Buds/issues/193) normally reconciled that actual base before its separate qualification. The [completed plan](../../plans/completed/fixed-recovery-acquisition-handoff-2026-12-04.md) owns lanes and order.

## Artifact integrity

Raw evidence stays in ignored local paths. These **16 artifacts include the three native check logs**, not an additional three. SHA-256 binds the observed files; the receipt records source/check boundaries and the browser source retains the assertions.

| Artifact | SHA-256 |
| --- | --- |
| `.repo-local/verification/fixed-recovery-baseline-browser.log` | `365f576afd7f3ec063206454f2a6d4b8835006aeb94480342fd45721b32457e4` |
| `.repo-local/verification/fixed-recovery-affected-browser.log` | `6eab44701c557536bdb59cf0812a2a17c150975c46e207f6efb37a246e7e5fff` |
| `.repo-local/verification/fixed-recovery-static.log` | `90b2668229c27fda465bdaa277c8b51e54b2f650fad2a3b657fe372bdeda556f` |
| `.repo-local/verification/lan-interface-preflight-baa2c26.log` | `8c3ecad9f35f0f3ffbc7b10418f74888c5fd52e3f50a20dc131918cda2383e18` |
| `.repo-local/runs/20261204T163256Z-677ee9e0/receipt.json` | `2ca5f909ae7a15c808d728392b50dc1b16a57a634d79ff747f1ab8daf399fed7` |
| `.repo-local/runs/20261204T163256Z-677ee9e0/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `.repo-local/runs/20261204T163256Z-677ee9e0/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T163256Z-677ee9e0/03.log` | `e005bebb4b88d59e214329aa324b8324024cf3b37e7c8ed1e1e958d5c535548e` |
| `.repo-local/playwright-results/desktop/fixed-plan-reserve-recover-17e45-riting-a-later-saved-change-desktop/batch-pending-cancel.png` | `84b3243548c2c041436c5a0d3fddd712f3129b2301fa12d86f203921aca41f6d` |
| `.repo-local/playwright-results/desktop/fixed-plan-reserve-recover-41ed4-riting-a-later-saved-change-desktop/reserve-pending-cancel.png` | `4c61de094b17996f5b1c55c208a9890b7095b6327155043fee0fb08ad69518ce` |
| `.repo-local/playwright-results/desktop/fixed-plan-reserve-recover-85044-riting-a-later-saved-change-desktop/chain-pending-cancel.png` | `b2aca1726db68d7ba53e43e3a784b145d5e82a51105849a4155aad32b6cf1a50` |
| `.repo-local/playwright-results/narrow/fixed-plan-reserve-recover-17e45-riting-a-later-saved-change-narrow/batch-pending-cancel.png` | `7ee0864d77ebbdbe4c060b9b63bdc36cb8039fbef2d91c3c892b899396977d51` |
| `.repo-local/playwright-results/narrow/fixed-plan-reserve-recover-41ed4-riting-a-later-saved-change-narrow/reserve-pending-cancel.png` | `436de28fa8d6e662196690422b2e736cec68a7a30efe6374d3f7f3c6f9e63d11` |
| `.repo-local/playwright-results/narrow/fixed-plan-reserve-recover-85044-riting-a-later-saved-change-narrow/chain-pending-cancel.png` | `c56c231e16adc9f2248014f10500fe1e87b15ebd1a2d7fce788d617e4285e69d` |
| `.repo-local/verification/fixed-recovery-baseline-c456fec-artifacts/narrow/fixed-plan-reserve-recover-17e45-riting-a-later-saved-change-narrow/batch-pending-cancel.png` | `5420c9df1222501bf189498c41d45aa4a10208d14280a42d9f7ece3da0be602c` |
| `.repo-local/verification/fixed-recovery-baseline-c456fec-artifacts/desktop/fixed-plan-reserve-recover-41ed4-riting-a-later-saved-change-desktop/reserve-pending-cancel.png` | `10a0a896739dfa764f8838f564ae9071bc430558c0297ad0c1b061782f1fec7b` |
