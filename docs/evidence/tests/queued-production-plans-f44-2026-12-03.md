# F44: queue saved finite production plans

Date: December 3, 2026, America/New_York. Raw receipts use UTC. [F44 #152](https://github.com/silveralcid/Idle-Buds/issues/152) and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own actual publication and integration identity. This is a newly selected conditional connection after F43, not unfinished acceptance of the original four-packet program.

## Source and player behavior

Starting main: `4ac1354390510fa798c8348413c9b7505e9fed67`. Branch: `prod/f44-queue-saved-plans`. Root is the sole integration writer. Live main was fetched during qualification and remained at that base, with no competing PR open.

`Queue plan` appends the whole saved finite plan after one explicit worker's existing waiting tail. It preserves current partial progress, timing, remaining count, explicit pause and reserve/material/storage holds after ordinary reconciliation. Existing waiting orders stay first. Other workers, earned/pending output, inventory and saved intent remain outside this mutation. Replacement application remains a separate action.

Every saved order must fit the existing five waiting slots and satisfy ordinary `queueActivity` admission. Continuous, idle/completed, malformed/retired or ineligible work rejects atomically; a six-order saved plan cannot append even to an empty tail. Bud skill/aptitude/commitment rules and the Tender's cross-skill/finite-battle-prefix rules remain unchanged. Inputs, reserves and storage retain their ordinary future execution waits.

The local review captures source, explicit worker, configured current order and tail, excluding elapsed progress. Source/work changes require refresh; ordinary ticking alone remains confirmable. Preview, refresh and cancel send no gameplay commands. The authoritative `queueProductionPlan` handler rehearses all orders on a private candidate and commits only the selected queue after every order succeeds. Existing authenticated transactions and receipts provide persistence, account isolation and idempotent retries.

Primary runtime paths: `src/game/production-plans.ts`, `src/ui/production-plans.tsx`, shared command types/validation/dispatch and `tools/mcp-schemas.ts`. Reuse includes `queueActivity`, existing order/plan shapes, canonical bounded snapshots, material inspection and the existing modal/command-retry flow. No scheduler, saved field, migration, dependency, content or balance change.

## Exact qualification sequence

| Candidate | Observed result |
| --- | --- |
| `ca6a62f1bb00b48d5d35ec9d15592499ba5c581a`, tree `28772fc7104e6fe426c7cc50e1f3288765752d28` | Initial implementation: **52/52 focused unit/real PostgreSQL tests passed**, five files, 10.84 seconds. A targeted real lost-response browser regression **failed in both viewports** because visible Cancel was disabled after the command committed. |
| `6f923138dab7a4caf73eea0118e529b68f71e1a2`, tree `e4d41a84373deef1ff902f4823fca1555f25e9d9` | One-line Cancel correction. New-browser run **8/12 passed**; remaining failures were two test selector/navigation mistakes repeated across viewports. Lost-response recovery passed. |
| `ae8a523fe15f81d33c4239249b816f6191a0aa80`, tree `16f34af95f8bd0f132240d541c2f07ef0e7ccf94` | Test-only selector/navigation correction: **12/12 new browser cases passed**, six per viewport, zero skips/retries. Clean source for the broader registered gate below, unchanged before/after. |
| `626615e2f899665f9571e592b28b6b7fbed5e2ca`, tree `f781712033ca168d7ce29900735d36f4322c82d7` | Eight-line correction to an existing pinned-objectives browser test after a reproduced readiness race: **6/6 pinned-objectives browser cases passed**, three per viewport. All application/server/tool/dependency files are identical to the broader-gate candidate. |

Subsequent changes are documentation only. Publication must assert the final reviewed local tree equals the connector-created tree, fetch/compare the published branch, verify exact PR head/base, then confirm the merged tree. #152/#6 record those final identities without a self-referential commit in this file.

## Broader registered checkpoint

Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1, task-local Chromium 158.0.8127.0. The [F43 receipt](production-batch-plans-f43-2026-12-03.md#environment-failure-and-review) records the integrity-verified browser fallback. Normal Playwright launch arguments were used. Desktop 1280×800 and narrow 390×844 had separate servers/databases. Root serialized all database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`; no external player database was used.

Registered run `20261203T132425Z-5f69e2f1` ran from 13:24:25 to 13:43:31 UTC on clean `ae8a523`, unchanged before/after. Its test slot completed within the existing 1,200-second limit in 1,136.04 seconds.

| Check | Actual result | Interpretation |
| --- | --- | --- |
| Full automated rules/database/tool suite | **843/843 passed**, 77 files, 347.27 seconds | No automated failures or skips |
| Ordinary browser cases | **213 passed**, 106 desktop + 107 narrow | One additional desktop pin-readiness failure, addressed separately below; no skipped/retried cases |
| Unchanged LAN cases | **2 failed before gameplay assertions** | Genuine-interface enumeration fails with `uv_interface_addresses`; no LAN pass |
| Pinned-upgrade desktop case | **1 failed**, 240-second timeout | Existing optional visibility check ran before loaded guidance; baseline reproduction and corrected six-case follow-up below |
| Registered overall | **FAIL_OR_BLOCKED** | Test slot FAIL; five other selected slots PASS. Later focused passes do not change this recorded outcome. |
| Lint / typecheck / production build | **PASS** | Existing Vite bundle-size advisory remains |
| Default Lab smoke | **PASS: 4 cases / 34 assertions** | Existing production recovery, inventory recovery, activity replacement and offline return scenarios; synthetic evidence |
| Content validation | **PASS**, zero errors/warnings | Existing canonical references, values and material/prerequisite graphs |

The LAN skip flag was unset. LAN source/configuration is unchanged; no interface was fabricated. Security audit, source-migration integrity and cold restore were not rerun for this packet: dependencies, migrations and saved shapes are unchanged, while the affected PostgreSQL persistence/restart boundary and full automated/tool suite ran. Earlier restore/security results remain source-bound historical evidence. Physical-device and human gameplay acceptance remain unobserved.

Repository helper verification passed **79/79 tests**. Documentation links/routes, strict documentation budgets and `git diff --check` also passed. These establish repository/documentation contracts separately from the application results above; their ignored logs are `f44-helpers.log`, `f44-docs.log` and `f44-budget.json` under `.repo-local/verification/`.

## Corrections, sensitivity and review

Independent review identified the lost-response defect: after a committed queue request lost its response, the UI disabled Cancel while global Retry was behind the modal. The regression sends the real request through PostgreSQL using `route.fetch()`, then aborts response delivery. Both initial browser cases reached and failed the disabled-Cancel assertion. Removing only that dialog's Cancel disabled prop restores local dismissal; Confirm/Refresh remain guarded. Corrected tests verify the same command ID and payload on Retry and exactly one append.

The first full new-browser run also exposed an exact-label lookup that did not match the accessible worker combobox, and a progress lookup on Crafting while the fixture's running Scrap order belongs to Mining. The corrected test selects the existing accessible combobox and navigates to Mining before reading the cycle. Preservation, polling and original deadline-cadence assertions remain unchanged. Independent review inspected both failures and the corrected 12/12 result.

The broader gate's desktop pinned-upgrade failure was investigated separately. Its error snapshot showed First expedition still visible and Next goals absent. The unchanged test checked optional visibility immediately after reload, before React received its first state. An isolated worktree at exact starting main `4ac1354` copied that test and delayed delivery of just one real `/api/state` response by 300 ms. With a short 10-second diagnostic timeout, **both viewports reproduced the same missing Pin Storage Racks control**, establishing the baseline race rather than assuming it was inherited.

The final test correction waits for the loaded Your outpost heading before inspecting onboarding, then waits for Next goals before inspecting its optional expansion control. The single delayed real response remains as regression input; readiness uses observable conditions, not the delay. All pin, purchase, persistence and command-count assertions remain. The whole pinned-objectives file then passed **6/6**, desktop 13.1 seconds and narrow 11.7 seconds. No runtime change or full-sweep rerun followed. These overlapping focused results are not added to a fictitious all-green full-run total.

New acceptance files are `tests/unit/queued-production-plans.test.ts`, `tests/integration/queued-production-plans.test.ts` and `tests/e2e/queued-production-plans.spec.ts`. They use literal queues, manual/online/offline equivalence, direct mutating-dispatcher late rejection, genuine partial/pause/reserve holds, pending/unselected/saved preservation, capacity/eligibility boundaries, stale source/tail/advancement and elapsed-only validity. Real PostgreSQL exercises restart, isolation, concurrent duplicates/competing confirmations and rejection receipts. Actual browser flows cover read-only review/refresh/cancel, explicit workers, success, server-stale races, running-cycle cadence and lost-response recovery. Independent actual diff/test review found no remaining substantive issue. Desktop/narrow captured reviews were inspected, with no observed defect at the captured positions; exercised flows assert no horizontal overflow.

## Commands and raw evidence

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/queued-production-plans.test.ts tests/integration/queued-production-plans.test.ts tests/unit/queue.test.ts tests/unit/production-plans.test.ts tests/integration/production-plans.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs browser queued-production-plans.spec.ts
VITEST_MAX_WORKERS=1 python tools/repo.py verify run --name lint --name typecheck --name build --name test --name lab --name content --execute
VITEST_MAX_WORKERS=1 node tools/test.mjs browser pinned-objectives.spec.ts
```

Browser/gate commands supplied the verified executable through `PLAYWRIGHT_EXECUTABLE_PATH`. The baseline diagnostic used `browser pinned-objectives-readiness-probe.spec.ts --grep 'a pinned upgrade' --timeout=10000` in the isolated `idle-buds-pin-probe` worktree. The probe is an untracked diagnostic copy, not production source.

Ignored logs: `.repo-local/verification/f44-focused-unit-database.log`, `f44-cancel-negative.log`, `f44-browser-focused.log`, `f44-browser-corrected.log`, `f44-registered-gate.log`, `f44-pins-corrected.log`; full registered native logs/receipt are `.repo-local/runs/20261203T132425Z-5f69e2f1/`. Original browser failures/screenshots are retained under `.repo-local/verification/f44-cancel-negative-results/`, `f44-browser-first-results/` and `f44-full-browser-results/`. The baseline probe owns `.repo-local/verification/pinned-readiness-negative.log`. These are local artifacts, not public downloadable evidence.

| Log | SHA-256 |
| --- | --- |
| Focused unit/PostgreSQL | `415604e590f45ca3f18fd302b9fef4a9a923670d6a54d1318bb109fae2a314af` |
| Corrected new browser cases | `f3a57c74f5ae9fb7f599b6a02d4f9f2f6fe21c891c9e2798dcf6ef460fb91388` |
| Full automated/browser test slot | `4318b1fb7c26378d95cb93f2d00683b1ee96eadd169821278fbf6f01aac850dd` |
| Baseline pin-readiness negative | `1436d5b134eeb608e24370e2c02b65b6113f020b8e8cbd2d16e5c3e485294101` |
| Corrected pinned-objectives file | `858a726e16674283a43164cd9c8e2c64f617135461071eb7aa17cc7777d00e3b` |

## Compatibility and continuation

Save schema 4 and battle rules 2 remain. Appended orders are ordinary fixed intent, so existing saves and queued work need no migration; a normal revert can remove the new entrypoint without invalidating already appended orders. Existing plan replacement retains its explicit normal unfinished-cycle consequences. No worker is silently selected, resumed or started, and no material is reserved.

Broader adaptive targets #135, multi-worker/gathering/adaptive chains #136 and deferred C05 #45 retain their status. LAN #120 stays open with a fresh genuine-interface failure. The next selected connection is [F45 #153](https://github.com/silveralcid/Idle-Buds/issues/153), an explicit atomic saved-setup append with independent worker execution. Its separate worktree must reconcile to F44's actual merged base and obtain its own acceptance before publication. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) owns that next action. No public deployment, paid infrastructure, Actions enablement or human acceptance is implied.
