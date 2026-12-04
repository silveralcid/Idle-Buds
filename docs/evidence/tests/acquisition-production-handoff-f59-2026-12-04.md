# Acquisition production handoff F59, December 4, 2026

## Player decision and source

[F59 #193](https://github.com/silveralcid/Idle-Buds/issues/193) preserves the recipe and finite cycle count chosen in equipment acquisition when opening ordinary production. Previously the inspector's two-cycle Scrap Blade preview correctly showed eight Scrap/two Fiber, but its recipe-only link reopened Quantity 1. This is a new bounded convenience, not unfinished F34 acceptance.

The local route is `#<skill>/<recipe>/cycles/<count>`, with an own canonical recipe in that skill and a canonical decimal integer from 1 through 10,000. Valid navigation seeds existing finite controls, Tender and maker-off. It never starts, queues, saves, reserves, buys or replaces anything. Polling preserves local edits; the first manual recipe selection consumes the seed and resets defaults, including selection of the initial recipe. Returning after another manual selection does not revive it. Reload/changed routes initialize their own intent.

Invalid acquisition input offers no prepared link. Invalid extended routes render an unavailable state and explicit ordinary-skill recovery without substituting executable controls. Legacy skill/recipe navigation retains its behavior. Existing Make/Queue commands and current material, worker, eligibility, queue and receipt rules own execution. Stock targets, owned rolls, upstream alternatives, workers, maker and continuous mode are not transferred.

| Boundary | Commit | Tree |
| --- | --- | --- |
| Initial implementation | `a4cae56b250f003f72f82fcaba3276ccba295510` | `72dc66cf70237320a0d58702e8c57da906501088` |
| Pre-execution selector correction | `a27435106a86d8ef619c7394cad1a94d58ae87c8` | `c33729ebe84cb12f247ae7fbbe2e56ab469f9ec8` |
| Actual #192 main / PR #194 | `b2120e7e264424fa04bbe82bb06d5137b92ff2cb` | `7cae9cd84278532584330721cd44d0a9d2c14a98` |
| Clean reconciled qualification | `e19afed186718b5c77c4da03a909a276dd7d9c46` | `2cc91e650f8bb8044586edc4442d59d02d470f7b` |

The normal reconciliation commit's ordered parents are `a274351` and actual main `b2120e7`. Only the shared execution plan needed conflict resolution; F59 source/tests remained identical. Independent review corrected the wrapped Acquisition recipe select lookup to its combobox role before any execution, using the failure mechanism already retained in F58. No failed F59 runtime verification run is claimed. All fresh results below bind the same clean reconciled source; final edits are documentation only. #193/#6 own final reviewed/published/merged identities.

## Environment and exact qualification

Linux x86_64, Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7 and qualified task-local Chromium. Playwright runs desktop 1280×800 and narrow 390×844 against separate test databases/servers. Root serializes service wrappers across worktrees. No production service or hosted Actions was used.

```bash
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/production-acquisition-handoff.test.ts tests/unit/acquisition-model.test.ts tests/unit/material-plan.test.ts tests/unit/worker-model.test.ts
```

**35 unit tests passed across four files**, native Vitest duration 1.42s, exit 0. The wrapper starts real disposable PostgreSQL, but these selected assertions are unit tests, not additional database integration cases. Eight new cases use literal routes, boundaries, catalog IDs, material amounts and unchanged-state expectations.

```bash
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/8ed6a05ef630/Idle-Buds/.repo-local/browser-package/runtime/chromium node tools/test.mjs browser production-acquisition-handoff.spec.ts acquisition-tracking.spec.ts material-plan.spec.ts worker-comparison.spec.ts fixed-plan-reserve-recovery.spec.ts
```

**40 browser cases passed, 20 per viewport, five files**, exit 0. Native summaries report desktop 1.3m and narrow 1.2m. Twelve dedicated cases cover F59; the affected selection also exercises existing acquisition/material/worker behavior and the newly integrated #192 recovery controls through real authenticated server and PostgreSQL paths. This is an affected selection, not the complete ordinary browser suite.

```bash
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run --name lint --name typecheck --name build --name lab --name content --execute
```

Registered `20261204T164503Z-fea255fa` is **PASS** for the five selected slots, with clean identical source before/after:

| Slot | Exit | Duration | Observed result |
| --- | --- | --- | --- |
| lint | 0 | 0.315s | PASS |
| typecheck | 0 | 2.135s | PASS |
| build | 0 | 2.607s | PASS |
| lab | 0 | 5.762s | Four cases, 34 assertions, all passed |
| content | 0 | 0.365s | Passed; validator errors/warnings empty |

Lab assertions are production recovery 8, inventory recovery 12, activity replacement 10 and offline return 4, all on the smoke seed set. They are deterministic scenario evidence, not human enjoyment or physical acceptance. Content reports 23 items, 14 nodes, 22 recipes, 15 species, six abilities, three challenges and three clan goals; these catalog counts are not a release expansion. Native logs retain npm environment and large-bundle notices, separate from the content validator's empty warnings.

## Browser claim mapping

| Case | Behavior and preservation established |
| --- | --- |
| Inspector and polling | Real equipment-inspector recipe/count selection, invalid input suppressing its link, maximum-count link, exact two-cycle destination and literal eight-Scrap/two-Fiber previews. Tender/finite/maker-off defaults and edited worker/count/maker/mode survive existing successful UI polls. No gameplay POST and whole state unchanged apart from lastAt. |
| Seed and navigation | Explicitly selecting the initial recipe resets defaults; selecting another and returning does not restore the seed. Reload, changed counts/recipes and browser Back use their exact routes. Plain Crafting, recipe-only and gathering links remain usable without commands. |
| Locked/invalid intent | A known locked Fiber Vest keeps three cycles while Make is disabled and Queue absent. Seven malformed, unknown, inherited, wrong-skill and counted-gathering routes render unavailable intent without substitute controls. Explicit recovery permits ordinary manual selection. |
| Explicit Make | Edited four-cycle Scrap Blade intent submits the literal Tender command with maker-off. With three Scrap against cost four, existing rules assign exactly that order waiting for inputs and remove only Tender's old order/tail. Other workers and saved intent remain equal. Reload prepares the route again without changing saved work. |
| Queue and response loss | Explicit owned Bud receives three maker-signed cycles after its current tail. Partial paused work, other workers, saved intent and full-storage pending output remain equal. The real server commits before delivery is aborted. A different route/count remount and local edit cannot change Retry's UUID/payload; the original response returns and no duplicate append occurs. |
| Final-slot race | While the browser request is held, another authenticated command fills the fifth slot. The prepared order gets the real 409 queue-full refusal. Complete state equals only the competing append; original route/count remain selected. |

Controlled progressed fixtures are loaded through the existing guarded PostgreSQL path after genuine registration. Rule commands construct three partly elapsed paused assignments over a 500ms interval. The fixtures preserve named plans, setups and an owned formation preset. These are progressed-state acceptance cases, not fresh acquisition journeys. The pending-output case fills 32 slots with two supply stacks and 30 unequipped gear, then asserts the pending supply remains pending. Complete `PlayerView` comparisons permit only ordinary lastAt changes and the explicitly expected action effects; command expectations do not invoke the implementation to produce expected outputs.

## Visual review and remaining limits

All six dedicated screenshots were inspected: acquisition link, prepared materials and unavailable state in both viewports. The inspector shows two cycles and the preparatory caption; the production captures show Quantity 2, maker-off and the literal material counts. Invalid-state captures show the unavailable explanation and Open Crafting recovery without a substitute recipe.

The cropped production screenshots include sticky header overlap at the Worker row and notification toasts over explanatory paragraphs. They do not establish unobstructed visibility of every field or the entire page; browser assertions separately verify Tender selection and control behavior. These known capture limits are retained rather than presented as physical-device acceptance. Horizontal-overflow assertions pass.

Independent implementation/unit and browser-source reviews found no blocker after the pre-execution selector correction. Final independent review verified all 19 artifact hashes, the five included native-log hashes against receipt metadata, normal reconciliation parents, identical source/tests across reconciliation, all 40 passing browser rows and all four source-bound Lab reports. It separately inspected both cropped production images, narrow unavailable recovery and desktop acquisition, confirming the stated visual limits. Documentation checks, unchanged budgets and whitespace passed; no additional test execution was claimed by review.

Commands, canonical recipes/rules, queue limits, server/API, migrations, dependencies, scheduler, save schema 4, battle rules 2 and content/balance are unchanged. Normal rollback requires no save migration. There is no new full-suite, security-audit, helper-test or cold-restore claim. Historical failed registered receipts retain their status and source.

The [#192 receipt](fixed-plan-reserve-recovery-2026-12-04.md) preserves this continuation's fresh genuine interface-enumeration failure on starting main `baa2c26`. No further probe or LAN suite is implied on F59. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) and [physical/human acceptance](../manual-qa/physical-play-packet-2026-12-01.md) remain open. Broader #135/#136 and deferred C05 keep their status; no F60, deployment, spending or Actions is selected.

The [completed plan](../../plans/completed/fixed-recovery-acquisition-handoff-2026-12-04.md) owns execution; the [presentation owner](../../design/bible/10-presentation.md#equipment-acquisition-and-market-tracking-december-2-2026) owns behavior. Finish exact-tree delivery and pursue capable-host LAN, then separate physical/human observations.

## Artifact integrity

Raw artifacts stay in ignored local paths. These **19 artifacts include the five native check logs**, the registered receipt, six screenshots and four Lab JSON reports. Their counts are not added to test totals.

| Artifact | SHA-256 |
| --- | --- |
| `.repo-local/verification/acquisition-handoff-affected-automated.log` | `07032f705860eec957bc40423a6a5766562e7c56448f24525e71ef948713da81` |
| `.repo-local/verification/acquisition-handoff-affected-browser.log` | `3fd757afd9dbeecad8914d157b1eeaf254d1d6c382b2896b097ef683c1793b44` |
| `.repo-local/verification/acquisition-handoff-static.log` | `803a03053ab385a5e12a6b75fc3d61dd7a351df9d148f5ab8da5488a43cfa352` |
| `.repo-local/runs/20261204T164503Z-fea255fa/receipt.json` | `ee3ae3efd0739da1df4220955a579c62d5a32f4c47508e9d7af6113cc203036e` |
| `.repo-local/runs/20261204T164503Z-fea255fa/01.log` | `b36fb2bff2c554a024df091844d5a80ea513830a5ee65bee3808ad4c4c8f6bf5` |
| `.repo-local/runs/20261204T164503Z-fea255fa/02.log` | `aa60bfbdf4b8acfd7d294ac26540d64b75805fde04f2e1839e6c04c4cf06e287` |
| `.repo-local/runs/20261204T164503Z-fea255fa/03.log` | `277b6dd72fe3c2f5b3f52a71d9000f2828b08ae333a1a798346da7cd0fb958b8` |
| `.repo-local/runs/20261204T164503Z-fea255fa/04.log` | `076b46db206e4486ee3d738188bc0b074a79c82db67e5baf6f40b6875390bb7a` |
| `.repo-local/runs/20261204T164503Z-fea255fa/05.log` | `71dcba8800782fe215545434ef404434c627c1893dbfc4bfd4b583b0063770a3` |
| `.repo-local/playwright-results/desktop/production-acquisition-han-63764-ons-until-explicit-recovery-desktop/unavailable-production-preparation.png` | `d979532231f48270ade5d38d76027c184b4cb0b8ef2823f9e473c887107e3644` |
| `.repo-local/playwright-results/desktop/production-acquisition-han-886ac-ctual-poll-without-commands-desktop/acquisition-finite-link.png` | `ed58f252c8aea1007098cbabf75069b988cb1638a2fab09d5b4b9e55f9a57006` |
| `.repo-local/playwright-results/desktop/production-acquisition-han-886ac-ctual-poll-without-commands-desktop/prepared-production-materials.png` | `73e1d2a12013959f3e803712bf1ba8ea41fd1982cf0e637d8d1764babc3fa04c` |
| `.repo-local/playwright-results/narrow/production-acquisition-han-63764-ons-until-explicit-recovery-narrow/unavailable-production-preparation.png` | `f3d3ed89778d5131c4844150b2d8ba21e7aac4521cac5a7c0e83315609f7a427` |
| `.repo-local/playwright-results/narrow/production-acquisition-han-886ac-ctual-poll-without-commands-narrow/acquisition-finite-link.png` | `967fec1af2a721cfddba256ddd5db815898aba708b0eb312649a9d74ac4b7561` |
| `.repo-local/playwright-results/narrow/production-acquisition-han-886ac-ctual-poll-without-commands-narrow/prepared-production-materials.png` | `aba6983727a5db89ef713cb8025d01b6ab9d2c895a537f27a73b6cbc68e519e5` |
| `.repo-local/lab/runs/20261204T164509819Z-6f004781-d791-408a-8bbb-198ac6407f15/report.json` | `7428ec9f5776ee7c08ad7f776fb842b7139d074767e7c9eadf86abe1a0368dee` |
| `.repo-local/lab/runs/20261204T164513421Z-169b841f-d8e4-4a76-a52a-e7e0c68403e2/report.json` | `ab3b7671cb4d3150effff3de340e8d6b2ccccf0b3111366210de73b428966e99` |
| `.repo-local/lab/runs/20261204T164513468Z-196ca0c5-16cc-4cd9-953b-1313e3026505/report.json` | `7fc56525b43e53dc93e3fd47aa013d253855d47a5057ff3c26ce72db97fb0847` |
| `.repo-local/lab/runs/20261204T164513506Z-2716f715-6b83-45be-b7ed-ea2f420a147c/report.json` | `ba86875bd3127435f0ebb8403591d220498ffef4381517142ff7b5429fed1d05` |
