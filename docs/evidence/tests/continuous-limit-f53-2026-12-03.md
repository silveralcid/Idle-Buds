# F53 continuous-production limit acceptance, December 3, 2026

## Outcome and source

[F53 #172](https://github.com/silveralcid/Idle-Buds/issues/172) adds a finite stopping point to current continuous gathering/crafting while keeping its partial cycle. An explicit worker and 1–10,000 further unawarded cycles are confirmed after ordinary reconciliation. The command changes only configured count and remaining count. Pauses, deadlines, reserve holds, maker choices, awarded pending output, other assignments and saved intent retain their existing rules.

| Identity | Exact source |
| --- | --- |
| Starting/integration base | `cde4e0974c0d8fc3649b625f3e5b6bef4c49eb81` |
| Clean qualified local candidate | `35cd7aa572c90a726bb4c626c4b5152e31bceb3e` |
| Qualified candidate tree | `45e9004a35e33b9b3ede414ce18211c719024316` |
| Local/publication branch | `feat/continuous-production-limit` |
| Selected registered receipt | `20261203T201643Z-d39d3560` |

The focused unit, database and browser runs exercised the implementation/test contents subsequently committed unchanged in the candidate. Those calls preceded that commit and are not described as executions of an already-committed source. The registered checks and repository helpers then ran on the clean candidate. This receipt and checkpoint updates are subsequent documentation changes; application, tests, tools and verification configuration remain identical to the qualified candidate. The issue and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) record final reviewed/published/merged identities after exact-tree comparison and normal integration.

The registered receipt began at `2026-12-03T20:16:43+00:00` and finished at `2026-12-03T20:16:53+00:00`. Its generic remote-freshness and PR-state fields are `NOT_VERIFIED`; fresh GitHub reconciliation and publication are separate checks. Live main was fetched again and remained the base above, with no open PR.

## Reuse and selected semantics

The new pure control is `src/game/continuous-production.ts`; its parent-mounted local editor is `src/ui/continuous-production.tsx`, reached through ordinary assignment controls. Type, dispatch, HTTP validation and MCP schema expose one bounded command. Existing configured-intent snapshots, order validation, command-time reconciliation, transaction receipts, finite progression, reserves, pending rewards, material preview and saved-plan/setup capture supply the behavior. The scheduler is unchanged.

The limit includes the current partial cycle and a time-earned reserve-held cycle that has not awarded output. Already-awarded pending items or rolled equipment do not consume the new count. Limiting does not resume, restart, reschedule or re-admit temporarily blocked intent. Ordinary execution requirements still apply. Queueing later work and capturing fixed intent remain separate actions.

Confirmation binds the explicit worker, configured order including maker choice, and empty queue. It intentionally excludes elapsed progress, remaining time, pause/hold status and stock. The existing model has no assignment-generation identity: stopping and restarting identical configured work is indistinguishable and a fresh request may limit that current assignment. A previously rejected request ID still replays its durable rejection. No general revision framework is added.

## Executed checks

Root serialized PostgreSQL/browser/Lab and fixed-port tool wrappers. Runtime: Node 24.22.3, npm 11.19.1, PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. The qualified browser was `/workspace/scratch/f2898f87c0c6/idle-buds/.repo-local/browser-package/extracted/chromium`.

```sh
VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run \
  --project unit tests/unit/continuous-production-limit.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  continuous-production-limit.test.ts queued-production-quantities.test.ts \
  production-reserves.test.ts completed-resume.test.ts production-plans.test.ts \
  tests/tools/mcp.test.ts tests/integration/lab-mcp.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser continuous-production-limit.spec.ts \
  queued-production-quantities.spec.ts production-reserves.spec.ts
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
| Initial new pure rules | **PASS: 13/13**, one file, 0.920s |
| Affected automated, including real PostgreSQL and tool/MCP | **PASS: 123/123 across 13 files**, 34.14s, including all 13 new unit and six new PostgreSQL cases |
| Actual affected browsers | **PASS: 34/34**, 17 desktop and 17 narrow, including six new flows in each viewport |
| Independent source/test-design review | No concrete remaining defect in the pure control, UI, strict contracts or unit/PostgreSQL/browser expectations |
| Selected registered checks | **PASS:** lint 0.368s, typecheck 2.278s, build 2.239s, Lab 4.989s, content 0.469s |
| Lab/content detail | Four Lab cases, 34 assertions passed; content zero errors/warnings |
| Repository helpers | **PASS: 79/79**, 6.029s, plus template static checks |
| Documentation and source checks | Docs, strict instruction budget and whitespace pass |
| Controlled-fault sensitivity | **Expected failure:** one targeted case detects a reset deadline of 5,500 ms instead of 4,000 ms |

No acceptance case was skipped or retried. The controlled-fault experiment intentionally selected one case, leaving 12 outside its filter; it is separate from acceptance and is not a passing application run. The disposable detached worktree started from the qualified candidate, added only a deliberate deadline reset, failed the independent exact-state assertion, then was restored and removed. The reviewed worktree stayed unchanged.

For that experiment, root created `/workspace/scratch/f2898f87c0c6/idle-buds-f53-fault-check` detached at the qualified candidate, reused the installed dependencies, and inserted `activity.nextAt = state.lastAt + activity.durationMs` immediately after the count assignments. From that disposable directory, the exact invocation was:

```sh
VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run \
  --project unit tests/unit/continuous-production-limit.test.ts \
  -t 'previews without mutation'
```

It exited 1 with one failed case and 12 outside the filter. Root restored the original file, verified an empty diff and removed the temporary worktree; the retained failure log is hashed below.

Existing nonblocking build output still advises that the minified chunk exceeds 500 kB. npm reports its existing http-proxy setting warning; browser processes report NO_COLOR/FORCE_COLOR. No assertion, timeout, browser project or prerequisite was weakened. No application or acceptance-fixture correction was required in the executed F53 runs.

## What the evidence establishes

Literal unit fixtures preserve four/eight-second Scrap completions after limiting at 1.5 seconds, compare manual finite configuration and offline partitions, retain a paused craft's 5,500 ms remainder, and recover reserve-held zero-time work with and without explicit pause. Pending equipment keeps its exact roll and maker while two future crafts consume inputs and award once each. Missing-input recovery, ordinary queue admission and fixed-intent capture use existing paths. Direct mutating-dispatch refusals ensure cloning does not conceal partial writes.

Authenticated PostgreSQL cases preserve complete returned state across restart, isolate accounts, permit the same request ID independently per account, serialize concurrent identical requests and competing confirmations, reject a changed payload under an existing ID, and retain both success and refusal receipts. Literal 9/12/16-second expectations distinguish already-awarded cycles from the new limit. Real pending-gear recovery and malformed/foreign/idle/finite/patrol refusals exercise transaction boundaries.

The six new browser flows cover command-free preview/cancel, validation, paused partial work, draft stability through genuine completed cycles, exact running deadlines, explicit Bud ownership, actual ownership removal and in-flight replacement, reserve-held pause/reload/recovery, earned pending gear and storage recovery, and a committed lost-response retry using the original ID/payload. Other work and saved intent remain intact. Root inspected the desktop paused-preview image and narrow reserve-held/stale states. Narrow dialogs scroll normally; the actual tests reach their actions. This is agent visual inspection, not human/device acceptance.

## Limits and next action

Save schema 4, battle rules 2, eight migrations, dependencies, content and balance remain unchanged. There is no save conversion or scheduler change. Restarts and persistence were exercised in PostgreSQL; a separate cold restore and the full registered combined test slot are scheduled on F54 after actual F53 integration and are **not claimed by this receipt**. Dependency audit and archived-source migration validation were not selected because neither dependency nor migration/archive scope changed.

The fresh genuine-interface probe still fails with `uv_interface_addresses`. LAN browser cases were not rerun for this scoped packet; [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open. The prior F52 full gate remains historical `FAIL_OR_BLOCKED`; the selected five-slot PASS here is not a full-gate or LAN acceptance claim. Physical-device and human gameplay observations remain separate. Broader adaptive targets #135, multi-worker/gathering/adaptive chains #136 and deferred C05 #45 are unchanged.

The next action at this scoped checkpoint was exact-tree publication and normal F53 integration, followed by actual-base F54 qualification. The later [combined receipt](compared-equipment-f54-2026-12-03.md) records that continuation's full gate and separate restore. The [completed plan](../../plans/completed/production-limit-equipment-action-2026-12-03.md) and [canonical continuation](../../prompts/foundation-expansion-continuation.md) own the resulting checkpoint. No F55 is selected.

## Retained artifact hashes

Raw logs and screenshots remain ignored under `.repo-local/verification`; registered logs/receipt remain under `.repo-local/runs/20261203T201643Z-d39d3560`. Representative screenshots are copied under `f53-initial` before later wrappers can replace their output.

| Artifact | SHA-256 |
| --- | --- |
| `verification/f53-unit-initial.log` | `39aae5f8ebc40931d49db5bc1363dac50614bef2b6c3ba0ae6e0cd4d2c4cf65a` |
| `verification/f53-affected-automated.log` | `4114992e0e80d88303e5fe29e992342c4cfbba0b373456095614d73817bef5d2` |
| `verification/f53-browser-initial.log` | `0e37959c11fc84e4501148e2e6cfdc248087363a9a8c49549a6372d59d3eab7b` |
| `runs/20261203T201643Z-d39d3560/receipt.json` | `b35673394c4565a78cdc1bd7ecd87032f1ca62ef1794d2f21f40f716fdbdccdc` |
| `verification/f53-controlled-fault.log` | `b8de384270caf3deb23e7955d86f85174c88b115ef3ccabaf50bab918fc13021` |
| `verification/f53-helpers.log` | `32d5e1d821cb6639f4ddb5376f63016acf949843490fbdeb287963cb39c24726` |
| `verification/f53-initial/desktop/continuous-production-limi-b9e95-les-after-a-separate-resume-desktop/continuous-limit-paused-preview.png` | `bce610865f4cb410b60069124de8717fb9ab7d86e10f951e2380b699a7cd9368` |
| `verification/f53-initial/narrow/continuous-production-limi-1835b--once-after-explicit-resume-narrow/continuous-limit-reserve-held.png` | `91ddcf93a3b33852af03b9d5f99bd45657b1051f64903115b4fc77dcb9c29e66` |
| `verification/f53-initial/narrow/continuous-production-limi-5866a-miting-the-replacement-work-narrow/continuous-limit-stale-save.png` | `50ec0dc6e44df9f17c13c944b29e4c5870ce8ba6823aaebdf865c78cd0aded17` |
