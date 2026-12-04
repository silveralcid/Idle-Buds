# Visible production dialog recovery, December 4, 2026

**Issue:** [#188](https://github.com/silveralcid/Idle-Buds/issues/188). **Base:** `a0a32f19d41c0d7dbce7ceb671bb0bcb4de06ac1`.
**Outcome:** reproduced, narrowly corrected, qualified and integrated through [PR #190](https://github.com/silveralcid/Idle-Buds/pull/190) at `ef71512f4c5c858740e5c19731a5176c8302b3de`. Reviewed/published/merged tree `7c1a1161d39feea24fad7e384e48bf3be4c816e9` matched exactly; #188/#6 own full identities. F58 follows on actual merged main.

## Failure and correction

Plan/setup authoring, current-work capture and rename use four modal components. Their Cancel buttons inherited global gameplay disabling. After an authenticated save committed but its response was lost, the pending original request disabled those buttons and the native modal blocked pointer/touch access to Retry behind it. Keyboard Escape still worked. The claim is visible dismissal/recovery, not loss of all keyboard or controller recovery.

Only four `disabled={disabled}` props were removed, in `src/ui/production-plans.tsx` and `src/ui/production-setups.tsx`. Each Cancel remains a local `type="button"` dismissal. Save guards, command construction, authoring conflict checks, capture/rename semantics, native Modal and immutable pending-request ownership remain unchanged. Closing does not undo or cancel a submitted request. Existing Retry recovers its original success/refusal receipt.

## Source-bound verification

Baseline **`abd80371750d4771151b982b575ade7d5ea59f26`**, tree `41382a7cebf162f7a49a7a222e121644c84b3915`, adds only selection documentation and the new browser regression. Its application/server/tool/dependency/configuration diff from main is empty. Actual baseline results were **12 failed / two passed**: authoring, capture and rename for both object types fail the settled disabled-Cancel assertion in each viewport; the lost-409 Escape control passes in each. Failed screenshots/traces remain archived in `.repo-local/verification/production-recovery-baseline-artifacts/` and are not overwritten or relabeled.

Corrected clean source **`1d37aeb53284ca3fb532ab7ec0824636696b13d3`**, tree **`4ba7105b5613f8a900490e30c013da85dea7dbc9`**, passed the following. Subsequent closeout edits are documentation only.

| Check | Observed result |
| --- | --- |
| Affected real browser/server/PostgreSQL acceptance | **104 passed**, 52 per viewport, eight discovered files; desktop 2.8m, narrow 2.6m; no skips/retries |
| Registered lint | PASS, 0.627s |
| Registered typecheck | PASS, 2.291s |
| Registered build | PASS, 2.143s; existing large-chunk advisory retained |
| Registered Experiment Lab smoke | PASS, four cases / 34 assertions, 5.048s |
| Registered content validation | PASS, no errors or warnings, 0.365s |
| Final documentation links, strict context budgets and whitespace | PASS on documentation-complete candidate; configured limits unchanged |

The six explicit browser filename arguments also discover queued-production-plans/setups through the existing substring selection. The 104 total includes 14 new recovery cases plus authoring, plan/setup capture/application, queueing and saved-deletion coverage; these are not independent totals to add together. No new full `npm test`, full unit suite, cold restore, helper suite or security audit is claimed for this four-button correction. No server/rules/dependency/schema code changed.

Runtime: Node 24.22.3, npm 11.19.1, disposable real PostgreSQL 18.7 and previously qualified task-local Chromium 158.0.8127.0. The existing wrapper isolates each viewport's database/server. Root serialized service-owning wrappers.

```bash
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser production-dialog-recovery.spec.ts

VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium \
node tools/test.mjs browser production-dialog-recovery.spec.ts production-authoring.spec.ts \
  production-plans.spec.ts production-setups.spec.ts \
  production-application-confirmation.spec.ts saved-deletion-confirmation.spec.ts
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run \
  --name lint --name typecheck --name build --name lab --name content --execute
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

Registered receipt `.repo-local/runs/20261204T125628Z-1ff4cd69/receipt.json` records clean corrected source/tree before and after all five checks. Raw native logs establish the Lab/content counts; receipt PASS alone is not the behavioral claim.

## Acceptance strength and review

Fresh accounts and ordinary authenticated commands establish paused Tender Scrap ×12 with Fiber ×5 queued, three saved plans and three saved setups. Slot 3 is the explicit target. No direct database fixture writes are used in the new suite. Each success case commits a real command, drops only delivery, waits for the exact unconfirmed notice and disabled Save, then requires enabled visible Cancel. Literal expected snapshots/payloads are independent of the production snapshot helper.

An authenticated later rename changes the saved target before the browser dismisses and retries. Cancel sends no new command. Retry must send the identical UUID/payload and return the complete original success receipt, while current UI and authoritative state retain the later rename. Whole `PlayerView` comparisons allow only ordinary reconciliation time and the explicitly intended saved-slot change, protecting other slots, the opposite saved collection, current work/queue, inventory and all remaining state.

The refusal control races a stale authoring request against a real winning edit, loses the actual 409 response, makes a later rename, closes with Escape and recovers the exact original refusal. It preserves the winning/current source. This control passed both before and after the fix.

Independent review found no blocker in the four-line runtime diff, global request ownership, retained guards or regression expectations. Root inspected desktop plan and narrow setup pending-dialog screenshots: visible Cancel remains readable/reachable alongside disabled Save, with scrolling retaining the controls. Screenshot inspection and browser input do not establish actual phone/controller or human gameplay acceptance.

## Compatibility and outstanding acceptance

Save schema 4, battle rules 2, migrations, dependencies, scheduler, content/balance and broader #135/#136 are unchanged. A normal code rollback needs no save migration. C05 stays deferred. F58 is a separately qualified subsequent packet; no F59 is selected.

The fresh genuine interface probe still failed with `ERR_SYSTEM_ERROR` / `uv_interface_addresses` before any LAN gameplay assertion. No new LAN suite run is claimed. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open. On an independently authorized capable host, run `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts` against then-current main, followed by the separate [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md).

## Retained artifact integrity

Raw artifacts remain ignored. Paths below are relative to this qualification worktree; native-check log hashes are also recorded in the registered receipt.

| Artifact | SHA-256 |
| --- | --- |
| `.repo-local/verification/production-recovery-baseline.log` | `a29a44477f276f1852a461a7e06f729c4e7bdefa29f6377ee9d195d9454432b2` |
| `.repo-local/verification/production-recovery-corrected-browser.log` | `dfc86419d125e2078b790e55bce6ffd561bf9d65af6bd0260a6a09ad68ac2367` |
| `.repo-local/verification/lan-interface-preflight.log` | `8c3ecad9f35f0f3ffbc7b10418f74888c5fd52e3f50a20dc131918cda2383e18` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/receipt.json` | `dae1cc27ed994f66647703b7c386f03afe6d1e3117d951a423e9ce6643f6fa4c` |
| `.repo-local/playwright-results/desktop/production-dialog-recovery-2076a--committed-response-is-lost-desktop/plan-pending-cancel.png` | `5bf2ebad948a61524c7c6a606e3245a21acb32f4c72e78741d4479709b451d11` |
| `.repo-local/playwright-results/desktop/production-dialog-recovery-fe7b0--committed-response-is-lost-desktop/setup-pending-cancel.png` | `144220b31fb3c2b04776c6eb96dd35cc0f5b95a8008372495901bb3afdcb6d7b` |
| `.repo-local/playwright-results/narrow/production-dialog-recovery-2076a--committed-response-is-lost-narrow/plan-pending-cancel.png` | `2a32023555f5e15dd6f7b5b383bc62206faa6e5de9288bdacb1c5c40ea93c2b0` |
| `.repo-local/playwright-results/narrow/production-dialog-recovery-fe7b0--committed-response-is-lost-narrow/setup-pending-cancel.png` | `99c1adf92ee435531c7e80e68d45beab41afd4a1012ba3891135facc9296dec2` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/03.log` | `8804accde7ca98fd800ab24dcd074bfce6ddb4d0f6482e89c95606954d78d0d8` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/04.log` | `41f0f812b9763eb141024f11a9ba5660f728199f6104362414e0aaf956caa553` |
| `.repo-local/runs/20261204T125628Z-1ff4cd69/05.log` | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
