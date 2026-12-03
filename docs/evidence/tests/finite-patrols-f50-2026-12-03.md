# F50 verification: prepare finite patrol encounters

**Scope:** [F50 #164](https://github.com/silveralcid/Idle-Buds/issues/164), newly selected after F49 under the retained conditional continuation. Root is the sole integration writer. This receipt covers deterministic rules, real disposable PostgreSQL, actual desktop/narrow Chromium and selected registered checks. It does not establish LAN, physical-device or human gameplay acceptance.

## Player outcome and reuse

Combat now offers Prepare patrol: one canonical zone and 1–10,000 encounters for the explicit Tender, with start/replace or append placement. Every encounter, including defeat, consumes one count. Preview/Cancel are local and polling retains the selected zone/count/placement. The preview names current work and waiting orders, ordinary replacement loss or queue preservation, current eligibility and five waiting slots. Continuous one-click patrols remain; Combat shows remaining encounters and ordinary queue controls, including production before a waiting patrol.

The implementation adapts existing ActivityOrder, startActivity/queueActivity, Modal and activity queue presentation. Current formation, gear and capture settings apply at execution; no preset is bound. Existing capture consumption, rewards, storage and offline rules remain. No new command, save shape, migration, dependency, content, balance or battle-rules version is introduced.

A reproduced existing resume defect required one localized correction: a completed order paused while its last output waits for storage must resume through finishOrContinue after storage clears. Scheduling that already-earned order again repeated work. The zero-count branch reuses the existing pending-output check, promotion and scheduling path; positive-count partial/reserve-held resume is unchanged. Completed work without a tail does not display Resume.

## Exact source and environment

| Checkpoint | Source |
| --- | --- |
| Starting main / integration base | `9c734ca20b0a4f2b07c9f09d18d5f64ddc419d12`, tree `6f165bdaf88b4ca7684c9f29891fdd95d49703de` |
| Initial reviewed implementation | `c6310767180106c6942e3ffda88c2e0151f1bbac`, tree `c47103a61196a6dde45ade65869e01b37266789d` |
| Final application, tests and registered source | `0f18303671681a9c575bb1ff29baa4a0eb4c4ed0`, tree `1b924843cb06323393983bd067e78cebb234aa4a` |
| Publication/integration | #164/#6 record the exact reviewed/published/merged identities; final documentation-only changes preserve the tested application and tests |

Node 24.22.3, npm 11.19.1, PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0 were exercised. All wrappers used `VITEST_MAX_WORKERS=1`. Browser projects ran actual isolated servers/databases with one worker each at 1280×800 and 390×844. Root serialized database/browser/Lab wrappers across worktrees. No mock database, browser or invented network interface substituted for acceptance.

## Executed checks

| Check | Actual outcome |
| --- | --- |
| Initial new unit/PostgreSQL cases | 9/11 passed; two invalid equipment-change fixtures failed before the suspected defect |
| Corrected legal recovery reproduction | 7/8 unit cases passed; the completed paused patrol wrongly scheduled another battle at 27s instead of its gathering tail at 19s |
| Localized resume correction | 11/11 new unit/PostgreSQL cases passed |
| First broader affected suite | 146/146 across 11 files, 44.38s |
| First affected browser suite | 34/34, 17 per viewport; desktop 2.7m, narrow 2.6m |
| Final affected automated suite | **147/147 across 12 files, 46.70s**, including the additional Bud-crafting completed-output regression |
| Final affected browser suite | **34/34**, 17 per viewport; desktop 2.7m, narrow 2.6m, no skipped cases or retries |
| Registered lint/typecheck/build/Lab/content | All five selected slots **PASS** on clean unchanged source; `20261203T173321Z-e393aa1b`. Lab four cases/34 assertions; content zero errors/warnings |
| Repository helpers | **79/79**, 5.012s, plus repository static checks |
| Documentation and delivery checks | Docs check, strict budget, diff whitespace and application/test equality with the final tested source passed on the final documentation change; #164/#6 record exact-tree publication/integration |

Counts overlap and must not be added. The first browser pass exposed a visual issue rather than an assertion failure: the narrow placement select clipped its choice. A one-line layout correction gives the fields full-width rows. Final automated/browser qualification and selected registered checks ran on the corrected source. Root inspected desktop/narrow previews and the earned-output screen, then confirmed the final narrow placement is fully readable and the modal scrolls without horizontal overflow.

Final automated command:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/finite-patrol.test.ts tests/unit/completed-resume.test.ts \
  tests/unit/activities.test.ts tests/unit/queue.test.ts tests/unit/battle.test.ts \
  tests/unit/combat-playback.test.ts tests/unit/production-reserves.test.ts \
  tests/unit/finite-gathering.test.ts tests/unit/preset-authoring.test.ts \
  tests/integration/finite-patrol.test.ts tests/integration/production-reserves.test.ts \
  tests/integration/server.test.ts
```

Final browser and selected registered commands:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-task-local-chromium> \
  node tools/test.mjs browser finite-patrol.spec.ts queue.spec.ts \
  combat-playback.spec.ts preset-authoring.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-task-local-chromium> \
  python tools/repo.py verify run --name lint --name typecheck --name build \
  --name lab --name content --execute
python tools/repo.py check --tests
python tools/repo.py docs check
python tools/repo.py docs budget --strict
git diff --check
```

## What the acceptance proves

Independent literal fixtures cover two defeats completing at 40s, unchanged winning rewards and capture attempts, 12s Earth encounters, mixed gather/craft/patrol transitions, finite completion and reload/online-offline partition equivalence. Queueing preserves the full activity map, partial pause, reserve-held completion, pending rewards and saved intent. Strict count/zone/non-Tender/current-work/capacity rejections remain atomic.

The new completed-resume fixtures use legal Eat or equip/unequip actions. The Bud case checks Resume while earned gear still waits, subsequent storage recovery without unpausing, exact gear/RNG/instance identity, input and XP preservation, and the ordinary 4,955ms waiting craft. It catches repeated consumption, output or earned work without a scheduler replacement.

Three PostgreSQL cases cover persistence/restart, account isolation, concurrent duplicate receipts, elapsed reconciliation before replacement, final-slot races, malformed refusal and durable rejected receipts. Browser cases operate actual prepare/preview/cancel/start/queue/pause/resume/reorder/remove/reload controls; local inspection contributes no gameplay requests. They exercise real polling, fixed completion, ordinary capture settings, continuous patrol/replay compatibility and committed-response loss followed by the same request ID/payload. Existing preset authoring and queue browser regressions also pass.

Independent source and test reviews found the completed-resume defect and verified its narrow fix. Root reviewed both generic and battle recovery expectations. The initial fixture failures were retained and corrected because existing battle commitments forbid gear changes; application rules were not weakened to accommodate a test.

## Retained evidence and limits

Ignored raw logs remain under `.repo-local/verification/`; selected registered logs/receipt are under `.repo-local/runs/20261203T173321Z-e393aa1b/`. Browser screenshots remain in `.repo-local/playwright-results/{desktop,narrow}/finite-patrol-*/`. These scratch artifacts may expire; the tracked receipt retains source identities, commands, actual outcomes and limitations.

| Raw artifact | SHA-256 |
| --- | --- |
| `f50-initial-automated.log` | `a46e9df3767184c352805377d24fa2237f76687685e7f35bbded8221137785f9` |
| `f50-recovery-reproduction.log` | `e920191cbca78fdcae89b634c486abc5a1d4b28df0279be25e5a5880df352158` |
| `f50-final-automated.log` | `7136065c7bd55795214c8a6fb96329c55db222751f879e66bef8ab7bbd75de80` |
| `f50-final-browser.log` | `91c81399fad37fe311b2a08ff0a38e0f1f0570334bd0c0cc0f5d9055d5476880` |
| Registered `receipt.json` | `9a9bbcb56b208159ccd17485b3152ba23286b5d10318edcb969b5cbbec4f073b` |

The selected registered PASS covers five named processes, not the full test slot. F51 is the next combined checkpoint and must reconcile actual F50 main before acceptance. Fresh full-suite/backup-restore checks are not claimed here. F49's historical 918 automated/270 ordinary browser result remains bound to its source. The latest genuine interface probe still fails `uv_interface_addresses`; LAN #120 remains outstanding and the latest full registered result remains FAIL_OR_BLOCKED. Physical-device and human play remain separate, unexecuted observations. Build retains its existing nonblocking chunk-size advisory.

Save schema 4 and battle rules 2 remain unchanged. Existing accounts, assets, escrow, XP/unlocks, saved plans/setups/presets, pending output and replay records retain their formats. A normal revert removes the new UI/resume correction without a migration, though it restores the documented pre-existing resume defect. Broader adaptive-target/chain policies in #135/#136 and C05 remain unselected/deferred. No public deployment or Actions change occurred.
