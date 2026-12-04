# Queue-action preservation correction, December 3, 2026

## Outcome and exact source

[#176](https://github.com/silveralcid/Idle-Buds/issues/176) protects the existing Remove, Up and Down controls from acting on a different waiting order when command-time reconciliation promotes work or another session changes its configuration. Every new action carries the configured work, worker, operation and positions reviewed by the player. The authoritative command rejects a changed configuration before mutation. Ordinary progress, pause, holds, remaining counts, stock and awarded pending output do not invalidate that bounded confirmation.

| Identity | Exact source |
| --- | --- |
| Starting and integration base | `e87cb580c8e74079ef838213d117a5e2db37817e` |
| Development commit | `f88ec5ad03712e382cc880da46193ebe8e5af560` |
| Clean qualified candidate | `4759041cbd5f1a67fcc3dd46620182622933271e` |
| Qualified tree | `d0845204bf32d6563a65e37baf8dba6e390be48e` |
| Branch | `fix/queue-action-confirmation` |
| Selected registered run | `20261203T225149Z-840ce45b` |

Development and qualified application code are identical. Their only difference is a generic return-type annotation in the new unit-test request helper, preserving the move action's discriminant for TypeScript. Its body, command payloads and assertions did not change. The registered receipt binds clean, identical candidate source before and after its run, from `2026-12-03T22:51:49+00:00` to `2026-12-03T22:52:00+00:00`. Generic remote/PR fields remain `NOT_VERIFIED`; root separately fetched main and inspected live PRs. No competing change was observed. Final receipt/checkpoint updates are documentation only. #176 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final reviewed/published/merged identities and exact-tree integration confirmation.

## Contract, reuse and compatibility

`src/game/queue-actions.ts` builds and validates a bounded canonical snapshot using the existing production-intent encoding. `src/game/commands.ts` checks it before the unchanged low-level queue mutation. `src/ui/activities.tsx` captures each button's confirmation when rendering its exact displayed action. Existing command types, HTTP validation, MCP schemas, callers and the queued-batch Lab scenario receive the same contract. The scheduler and `src/game/activities.ts` are unchanged.

HTTP/MCP decoding permits an omitted confirmation only to preserve decoding of historical request payloads. New execution always refuses a missing or malformed confirmation. Existing server order remains decode, fingerprint, account transaction/lock, receipt lookup, reconciliation and execution. An exact historical same-ID/same-payload receipt therefore replays without a new splice; a new request with the old shape is rejected. No receipt framework or server ordering changed. PostgreSQL tests construct explicitly synthetic historical success/refusal receipts with literal fingerprints. They do not access or claim observation of production account receipts.

The full current order and ordered tail are bound, including finite patrol work. Continuous work, five waiting slots, explicit pauses, partial or reserve-held elapsed work and pending rewards retain their existing semantics. Identical restored configurations are intentionally indistinguishable; this adds no revision or generation framework. [Production controls](../../design/bible/production-controls.md#preserve-reviewed-queue-actions-176), [Current Release](../../project/CURRENT-RELEASE.md#conditional-continuation-queue-safety-and-f55-compared-pair-breeding) and the [completed execution plan](../../plans/completed/queue-safety-compared-breeding-2026-12-03.md) own the selected scope.

## Reproduced failures and corrections

On unchanged starting application source, a current Scrap ×1 with Fiber, Greens and Minnow waiting promoted Fiber during reconciliation at 4,000ms. Old positional removal deleted Greens; old positional movement swapped Greens and Minnow. Actual baseline browser cases then held the real click until ordinary progress promoted Capture Kit from a finite Scrap order. The four remove/move cases across desktop and narrow expected refusal but received HTTP 200, with the old action affecting the shifted tail. Only the new test file was copied to that detached baseline; application, server and tools were unchanged. These expected failures establish sensitivity to the original defect.

The first affected automated run reported 167 passes and one failure in the existing resource fill/cancel race. Its fill-winning expectation used combined coins 1,997, although the selected economy rule rounds 5% tax down: a gross-50 fill taxes 2, leaving seller 1,048 and buyer 950, total 1,998. A cancellation leaves both at 1,000. The initial unchanged-baseline random race passed because cancellation won; that was not a reproduction. A retained test-only scheduling patch on unchanged baseline forced fill first while preserving the old 1,997 assertion, reproducing expected 1,997 versus actual 1,998. The canonical [economy owner](../../design/bible/09-multiplayer-and-economy.md), `src/game/market-rules.ts` and `server/market.ts` already agree on floor rounding.

The correction changes only `tests/integration/server.test.ts`: preserve the concurrent race, correct its fill-winning expectation, assert individual balances/materials/ledger, and add deterministic fill-first and cancellation-first cases with receipt replay. It changes no tax, balance or application policy. A subsequent development-source affected run passed all 185 cases across 20 files in 80.33s.

The first candidate browser command stopped at TypeScript before running any browser cases: the unit helper returned the broad queue-command union, so a move fixture's `to` property was rejected. The one-line generic annotation in qualified commit `4759041` fixes this fixture typing. No runtime or behavioral assertion changed. The original failing logs and controlled baseline patch remain retained.

## Executed verification

Root serialized database, browser, Lab and fixed-port wrappers. Environment: Node 24.22.3, npm 11.19.1, disposable PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Browser executable: `/workspace/scratch/f2898f87c0c6/idle-buds/.repo-local/browser-package/extracted/chromium`. All application suites use `VITEST_MAX_WORKERS=1`; no external database or LAN-blocking flag is configured.

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit queue-action-confirmation.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  queue-action-confirmation.test.ts queue.test.ts \
  queued-production-quantities.test.ts queued-production-plans.test.ts \
  queued-production-setups.test.ts queued-replenishment.test.ts queued-chains.test.ts \
  finite-gathering.test.ts finite-patrol.test.ts \
  tests/integration/server.test.ts tests/tools/mcp.test.ts tests/integration/lab-mcp.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser queue-action-confirmation.spec.ts queue.spec.ts \
  queued-production-quantities.spec.ts queued-chains.spec.ts finite-patrol.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck \
  --name build --name lab --name content --execute
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

| Check | Observed result |
| --- | --- |
| Initial new unit/PostgreSQL suites | **PASS: 15/15 across two files**, 5.82s; nine pure and six real-database cases |
| Exact qualified-head affected automated | **PASS: 185/185 across 20 files**, 80.35s; real PostgreSQL/server/MCP included |
| Exact qualified-head affected browser | **PASS: 52/52**, 26 per viewport; desktop 3.4m, narrow 3.3m |
| Selected registered lint/types/build | **PASS**, 0.365s / 2.177s / 2.298s |
| Selected registered Lab | **PASS**, 5.218s; four cases and 34 assertions, zero failed/incomplete |
| Selected registered content | **PASS**, 0.365s; zero errors/warnings |
| Selected registered overall | **PASS for the five selected slots**; full test/LAN gate not selected here |
| Repository helpers/static | **PASS: 79/79**, 4.624s on development source; helper files unchanged by the subsequent type annotation |
| Final documentation/source checks | Docs, strict budget and whitespace passed; final changes affect documentation only |
| Independent review | Core/UI/receipt/MCP contracts and literal test expectations reviewed across disjoint authors; no remaining reproduced defect |

The six new browser flows per viewport cover exact remove/move actions, genuine post-click promotion refusals, second-session quantity/reorder conflicts and refreshed success, full-storage pending output, partial pause and reserve-held earned time, saved intent/unselected work, reload, and original-request retry after a committed response is lost. Pure tests independently construct snapshot expectations and literal queues, including direct mutation atomicity. Real PostgreSQL exercises isolation, concurrency, durable success/refusal retries, persistence/restart and synthetic historical receipts. Focused counts overlap and are not added together.

Root inspected the desktop paused/pending queue and the narrow stale-removal refusal and paused reserve-held screens. The refusal preserves the reconciled waiting tail and displays a clear review-again message; the held view retains its full elapsed bar and explicit Resume control. Existing discovery notices remain visible in some captures. This is inspection of automated artifacts, not human or physical-device acceptance. No browser acceptance case was skipped or retried. The unchanged minified-chunk advisory and environment color notices remain nonblocking.

## Limits and next action

Save schema 4, battle rules 2, migrations, dependencies, release content, production timing and economic rules remain unchanged. Normal rollback requires no save migration. This scoped correction has affected automated/browser acceptance and selected static/Lab checks; it does not claim a new full-gate or cold-restore result. Those checks are selected for the subsequent F55 combined checkpoint on actual integrated #176 main.

The fresh genuine interface probe still fails at `uv_interface_addresses`. A redundant standalone LAN wrapper was not run for the same absent prerequisite. The combined F55 gate must retain the genuine cases and report their actual result. [#120](https://github.com/silveralcid/Idle-Buds/issues/120), separate human/device observations, broader adaptive targets #135, broader chains #136 and deferred C05 #45 remain open or deferred as applicable. No Actions, deployment, spending, F56 or current-finite-count extension is selected.

At this receipt's qualification checkpoint, the next action was exact-tree #176 publication/integration, then actual-base F55 qualification. #176 subsequently integrated through [PR #178](https://github.com/silveralcid/Idle-Buds/pull/178) at main `2494cce7043d131bab83a4f932aee4f883970214`. The [F55 combined receipt](compared-breeding-f55-2026-12-03.md) and [canonical continuation](../../prompts/foundation-expansion-continuation.md) own the later qualification and final delivery checkpoint; this receipt's historical results remain unchanged.

## Retained artifact hashes

Raw baseline and candidate logs, failure contexts/traces and inspected screenshots remain ignored under `.repo-local/verification`; native receipt/logs remain under `.repo-local/runs/20261203T225149Z-840ce45b`. The table below binds the reviewed evidence; it does not make scratch retention durable or publish unreviewed raw account data.

| Artifact under `.repo-local/` | SHA-256 |
| --- | --- |
| `verification/queue-action-baseline.log` | `b41958d752c4b619499df6b8aba0c9e711c0656c44f7764317342bda9e187d90` |
| `verification/queue-baseline/queue-action-browser-baseline.log` | `f7e7d12158c0318af85cbb6b9a4c710a82f915f9d80c05cef162dd03afdd26fe` |
| `verification/queue-action-affected-initial.log` | `c5cfee3488d7ed1483cda2cac37ba304c2007f9aa86967c1ab07d238726f1c86` |
| `verification/queue-baseline/market-race-baseline.log` | `242bab62c0e048edc9ef1f4039c902ba255ab9e1db85d294496e75214e691d2e` |
| `verification/queue-baseline/market-race-baseline-fill-first.log` | `d9591f725fa515cf2551d20becc05403906d028a0a8727a13f8ca8d64746359f` |
| `verification/queue-baseline/market-race-baseline-fill-first.patch` | `9f49dbc1b9d285400ab6b6dfd35bccd63933a6f4f0875c3fc9ad948b2e170eff` |
| `verification/queue-action-browser-candidate.log` | `d21a90437c65bdb89fbbb107afb4bf2ffdaeed3e28ddc0a27b5893924f296578` |
| `verification/queue-action-affected-qualified.log` | `669f3627a54b805f0959733c934fdeeec8eb956e0d07acb87ebfc4cda171f47c` |
| `verification/queue-action-browser-final.log` | `ba89bf5163bf36fb1d52462d3e2c6548467c589eb28a8b591c35ffbb1bf9aaa4` |
| `runs/20261203T225149Z-840ce45b/receipt.json` | `e3fcba538cc287cba48d9411fe61dd57f645e6d06052b7752dfffa1f83719a35` |
| `verification/queue-action-helpers.log` | `b5891b4916dcf48901ca1df3b172e79f77909d590fde9a72353f5c0358cb2524` |
| `verification/queue-qualified-artifacts/desktop/queue-action-confirmation--56b0b-rewards-and-unselected-work-desktop/queue-actions-paused-pending.png` | `f9a8e553fa5aca3bc8143be57c4c703b8a504d110c8f3cf2a404c5778afd1212` |
| `verification/queue-qualified-artifacts/narrow/queue-action-confirmation--5e4d2--order-now-at-that-position-narrow/queue-remove-promotion-refused.png` | `0481ff5e45c90af4b1a1c1b34b908499f4d8e7a1829663aea190aebbe9f11678` |
| `verification/queue-qualified-artifacts/narrow/queue-action-confirmation--eb846--earned-time-or-resuming-it-narrow/queue-action-reserve-held.png` | `c94a9e52225d79c69b144efa87fd85d1f5d6e524a5aef896ec7568302d4fbf55` |
