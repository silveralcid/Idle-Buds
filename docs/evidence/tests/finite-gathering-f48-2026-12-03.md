# F48 verification: direct finite gathering

**Scope:** [F48 #160](https://github.com/silveralcid/Idle-Buds/issues/160), a newly selected conditional connection after F47. Root is the sole integration writer. This record covers local automated verification, real disposable PostgreSQL and actual desktop/narrow Chromium interaction. It does not establish LAN, physical-device or human gameplay acceptance.

## Player outcome and reused authority

Gathering pages now offer **Prepare gathering** without first starting live work or using a saved-plan slot. Choose a canonical node in the current skill, explicit Tender/owned Bud and 1–10,000 cycles, then start/replace or append after current work. The preview distinguishes normal unfinished-progress replacement and Bud displacement from queue preservation. Local edits, comparison and cancellation are read-only and survive polling; ownership loss remains visible until explicitly remapped. Existing one-click continuous gathering remains.

The UI reuses production options, actual-order worker comparison, Modal, and unchanged `startActivity`/`queueActivity` authority. Counts are cycles, not guaranteed items or desired-stock conditions. Existing output bonuses, food/tools, storage, queue/worker restrictions, receipts and deterministic scheduling remain. No runtime dependency, save shape, migration, content, balance or battle-rule change.

## Exact source and environment

| Checkpoint | Source |
| --- | --- |
| Starting and integration base | `6ff42fc6c63dfbae7d264fdd7f2617dd63d991da` |
| Initial implementation/test source | `e62499120e1afd51a138d8e43468aa8e06279810`, tree `a784d122f0fec46ab550e43cbcd0db0cd36acabf` |
| Corrected affected automated source | `24d2cffbfe26511a9a8ef041c6cfcaf968255a4a`, tree `0956afd721b99f60c03e124a63db2fe8342afb91` |
| Final browser/registered source | `92795f3681d5da5400fecba137580da66a1a0979`, tree `0706e7c4f487ee15c819a0b2c579fe7bd3d13562` |
| Publication/integration | #160/#6 own exact reviewed/published/merged identities; final documentation-only changes preserve tested runtime and tests |

Environment: Node 24.22.3, npm 11.19.1, real isolated PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. All wrappers used `VITEST_MAX_WORKERS=1`; browser projects used isolated databases/servers and one worker each at 1280×800 and 390×844. Root serialized wrappers across worktrees. Browser binary path was legitimately available and supplied with `PLAYWRIGHT_EXECUTABLE_PATH`; no mock browser or database was substituted.

## Executed checks

| Check | Actual outcome |
| --- | --- |
| Initial affected automated run | 66/67 passed across six discovered files, 38.89s; one new expectation failure described below |
| Corrected affected unit/PostgreSQL run | **103/103 passed across eight files**, 38.49s |
| Initial affected browser run | 47/50 passed: desktop 23/25, narrow 24/25; three new-test failures described below |
| Final affected browser run | **50/50 passed**, 25 in each viewport; desktop 2.1m, narrow 2.0m; no skipped cases or retries |
| Registered lint/typecheck/build/Lab/content | All five selected slots **PASS**, clean source unchanged; run `20261203T161813Z-fd2f956c`. Lab: four cases / 34 assertions passed; content: no errors or warnings |
| Repository helpers | **79/79 passed**, 4.602s, plus repository static checks |
| Final docs/budget/diff and source comparison | Docs check, strict documentation budget, `git diff --check` and runtime/test equality with final tested source passed on the final documentation change; exact final head is recorded in #160/#6 |

Corrected automated command:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/finite-gathering.test.ts tests/unit/queue.test.ts \
  tests/unit/worker-model.test.ts tests/unit/production-plans.test.ts \
  tests/unit/production-reserves.test.ts \
  tests/integration/finite-gathering.test.ts \
  tests/integration/production-plans.test.ts tests/integration/server.test.ts
```

Final browser command:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser finite-gathering.spec.ts queue.spec.ts \
  worker-comparison.spec.ts production-plans.spec.ts production-authoring.spec.ts
```

The browser wrapper treats file filters as substrings: `production-plans.spec.ts` also includes `queued-production-plans.spec.ts`. The 50 cases span six files, including that retained regression owner.

Registered command:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python tools/repo.py verify run --name lint --name typecheck \
  --name build --name lab --name content --execute
```

## What the assertions establish

Five new unit and three real PostgreSQL tests use literal expected orders and state consequences. Independent seeded output gives three Tender gathering cycles at 4/8/12 seconds, tool level 1 and food expiry at 8 seconds: seven Scrap, one Portal Dust, 24 Mining XP and three coins. Partitioned advancement and JSON reload match the same completion. Counts remain finite after later time. Other cases preserve paused partial work, pending rewards, earlier tails, other workers and all saved intent; distinguish Tender destination/replacement from Bud displacement; and reject malformed counts, unknown nodes, ownership, aptitude, commitments, continuous prefixes, full queues and Bud cross-skill append.

Authenticated PostgreSQL cases exercise same-ID concurrent requests, independent account receipts, persistence across app restart, atomic last-slot races, durable rejection replay and exact fixed completion. Existing queue, worker comparison, production plans, reserves and server cases provide the affected regression coverage. Dedicated new F48 tests do not claim a new reserve-hold fixture; retained reserve tests exercise those unchanged rules.

Six new browser cases per viewport operate real controls for read-only preparation/comparison/cancel, actual ordinary GET polling, exact Tender/Bud start and append, full/continuous/locked/ineligible rejection, live ownership changes, reload, and committed-but-lost-response recovery through the same command ID. Existing queue, saved-plan, authoring and worker-comparison flows are retained regressions. Root reviewed the captured desktop/narrow images for readable fields, preview consequences and layout. Some images are mid-dialog scroll captures; offscreen controls are established by actual interaction assertions rather than inferred from a screenshot.

Independent actual source/test review found no remaining substantive issue. The two test corrections below were separately reviewed against unchanged authority/UI contracts. Automated cases overlap retained regression owners and are not additive to earlier full-suite totals.

## Initial failures and corrections retained

1. On `e624991`, a new unit assertion expected every field outside activities to stay unchanged after starting Tender Quartz gathering. Existing `activities.ts:119–120` already changes the Tender destination to the selected node's zone. Test-only `24d2cff` now explicitly expects `glassreach` and retains all remaining state-preservation assertions. The first command also named a nonexistent `worker-comparison.test.ts` filter; that file was not discovered and supplies no evidence. The corrected command includes actual `worker-model.test.ts` and existing reserve regressions.
2. On `24d2cff`, both new lost-response browser cases looked for **Retry** rather than the existing accessible **Retry action** button; failure snapshots contain that real button. The desktop continuous-restart test observed completion through an API request, then clicked before the UI's ordinary polling state had caught up, so no POST occurred. Narrow completed that case. Test-only `92795f3` uses the correct accessible name and waits for the existing resource button's `aria-pressed=false` before clicking. No app behavior or acceptance assertion was removed.

The earlier logs/screenshots remain preserved; later passes do not relabel them. Existing nonfatal Vite bundle-size advice remains, without dependency or build-policy changes.

## Raw evidence and limits

Raw files are ignored under `.repo-local/verification`; browser artifacts from the first run are preserved separately in `.repo-local/playwright-results-f48-initial`. Final viewport images/traces are under `.repo-local/playwright-results`. Registered receipt: `.repo-local/runs/20261203T161813Z-fd2f956c/receipt.json` (selected overall PASS; no full test slot requested).

| Artifact | SHA-256 |
| --- | --- |
| Initial unit/PG log | `d2f5df30a4ec9eef73077181e6e67d0e0ffb0db4692bfdfe53cddef94ea23435` |
| Final unit/PG log | `020403efd8fc348d6bf188c7e2730ef49f3f783a36bfbf2b5c4fb0bf29555485` |
| Initial browser log | `ffe4ff46dc2094b220aa3bbfb6042ebc9437d181b0ed64e686ab68a5c59ac131` |
| Final browser log | `647b8b099ff0c7ff66e4c1e04f6faa0709e2475b1bda5fbeedb503c9ec8cdf71` |
| Registered summary | `bc968f44b37995a985cdb0a63098b25ea683e9b2fc27ff144c251ab018fb35ca` |
| Registered receipt | `420df3eff964a90f4e9f5feeaab987a67a3320fc4064e7ba42135d30720ef674` |
| Repository helpers | `f10845f2e99fa5f002bcdd4e6c8c250f79919a137fe81c3e3786df0c563f7601` |

No full application gate was rerun specifically for this small unchanged-rule UI consumer; the next combined F49 checkpoint will qualify the integrated candidate. The prior F47 full gate remains historical: 898 automated/246 ordinary browser passes plus two genuine LAN failures, overall FAIL_OR_BLOCKED. A fresh reconciliation probe still failed `uv_interface_addresses`. #120 and its tests remain intact; no LAN pass, interface fabrication, skipped assertion, physical-device or human acceptance is claimed.

Security audit, source-migration integrity and cold restore were not rerun for unchanged dependencies/migrations/saved shapes; real PostgreSQL restart/persistence is exercised above. Broader adaptive targets #135, gathering/multi-worker/adaptive chains #136 and C05 #45 retain their unselected/deferred scope. Next: verify exact publication/integration in #160/#6, then reconcile F49 to actual F48 main and obtain its own affected and combined qualification.

