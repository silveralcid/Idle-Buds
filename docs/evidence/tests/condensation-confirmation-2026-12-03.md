# Condensation confirmation verification, December 3, 2026

**Scope:** [#168](https://github.com/silveralcid/Idle-Buds/issues/168), the preservation correction preceding [F52 #169](https://github.com/silveralcid/Idle-Buds/issues/169). Root is the sole integration writer and runtime-wrapper owner. This is fresh scoped acceptance, separate from the historical F51 combined gate and the later [F52 checkpoint](capture-preview-f52-2026-12-03.md).

## Outcome and source

Opening condensation now captures the recipient/donor IDs and names in CollectionPanel. Ordinary polling cannot substitute an eligible alternative. The dialog survives removal of a filtered card, checks the exact pair against current ownership, species, donor protection, commitments and recipient bond limit, and latches any refusal until it is closed and reopened. Protected recipients remain allowed. The submitted command uses the captured IDs; authoritative validation and receipts are unchanged. Success closes the dialog; an unconfirmed result leaves the selection visible, prevents another new-ID submission and provides a close path to the existing same-ID Retry action. After submitting, the close button no longer implies both Buds are necessarily retained.

The separate restore correction changes only the tool's success message and the current Development paragraph. Both now report identical usernames and complete player states for three accounts, successful post-restore migration, migration records present, and all three saves loading. No restore assertion/procedure, accounts-table comparison or migration-history comparison was added. The F51 receipt and historical logs remain unchanged.

| Source | Identity |
| --- | --- |
| Starting/live integration base | `5e2e4662fe503b85394c7898aa7ed5c7597a3905` |
| Starting tree | `5cb893fd6454b4ef9022f2707ec15c0072ab810b` |
| Qualified candidate | `9a1b7435caed48cefe656116bbeb14fb4f0bc96e` |
| Qualified candidate tree | `58ede1b2338d960e1c899dc23c55e4c520d74beb` |
| Branch | `fix/condensation-confirmation` |
| Final local / published head | `e480f62a6d97ea5a5c9ab5c7d544aec79d9990b4` / `b079727cfe97e3b00edf3a1af04ff9977ec477e5` |
| PR / integrated main | [#170](https://github.com/silveralcid/Idle-Buds/pull/170) / `158e44777e08ed5e55bd579675d921f45ad06cee` |
| Reviewed/published/merged tree | `013cd78b168136f826f48167ab684ed5fd659c02`; normal parents and whole-tree equality verified |

Native affected browser/automated/restore checks exercised the application, tests and tool text committed unchanged in this candidate. The registered receipt records that exact clean candidate before and after all five selected checks. Root fetched main again and checked open PRs separately; the generic receipt's remote/PR freshness fields remain NOT_VERIFIED rather than being rewritten.

Primary owners: `src/ui/collection.tsx`, `tools/restore-check.mjs`, `docs/engineering/DEVELOPMENT.md`, `docs/design/bible/04-catching.md`, and the two new condensation-confirmation test files under `tests/e2e` and `tests/integration`. Existing Modal, isBudCommitted, condenseBud, authenticated transactions and command receipts are reused without changing their contracts. No new dependency or external implementation is needed for this focused lifecycle correction.

## Reproduced failure and corrected acceptance

On unchanged application source from starting main, the first independent browser regression explicitly selected donor B, opened confirmation, protected B through another authenticated request, and waited until ordinary polling rendered B as Protected. Both desktop and narrow failed the assertion that the dialog still named B: it actually named A. The regression sent no condensation command. The two restore-description edits present in that worktree were unrelated to the unchanged application. Baseline screenshots/traces were retained separately before candidate runs.

The corrected browser run passed all seven new condensation cases and two existing roster cases in each viewport. It exercises local inspection/cancel with zero gameplay POSTs, exact-pair success/reload, protection, paused-work assignment, latched refusal after eligibility returns, donor removal, recipient removal, a protection race after clicking but before server execution, and committed lost-response recovery. The race returns a real authoritative 409 for the original IDs. The lost-response test lets PostgreSQL commit before dropping delivery, then requires the same request ID and payload on Retry and proves exactly one donor removal and bond increase. Full-state comparisons preserve other Buds, saved plans/setups/presets, full storage, pending output and paused partial work. Root inspected desktop valid-pair and narrow protected-pair screenshots; controls and refusal text fit without horizontal overflow.

Eight new PostgreSQL cases use explicit independently seeded Bud IDs/genetics and literal expected donor removal/bond values. They exercise concurrent same-ID requests, app restart, changed-payload refusal, account isolation, competing fresh IDs, missing assets, invalid species/self, commitments, bond-cap races and durable rejected receipts after eligibility is restored. One selected donor completes an actual final craft while storage is full; condensation permits that completed assignment and retains its already-earned pending equipment. A protected recipient remains eligible. A refused command at an elapsed cycle boundary retains legitimately earned Tender output/XP and preserves unrelated paused work. Shared advance is used only to calculate normal reconciliation, not expected condensation effects.

Independent source and acceptance reviews found no remaining defect or missing scoped requirement. There was no application or test correction needed after the candidate acceptance runs; the intended baseline failures are retained as regression-sensitivity evidence.

## Actual results

| Check | Observed result |
| --- | --- |
| Baseline identity regression | Two expected failures, one per viewport, at selected donor B retention |
| Affected automated | **18/18 across three files**, 9.58s: eight existing unit cases, eight new PostgreSQL cases and two existing PostgreSQL discovery/capture cases |
| Affected browser | **18/18**, nine desktop in 41.2s and nine narrow in 40.1s; no skipped/retried cases |
| Registered selected checks | **PASS**, `20261203T185709Z-2a9bfe47`: lint, typecheck, build, Lab and content; candidate clean/unchanged before and after |
| Lab/content | Four cases/34 assertions passed; content zero errors/warnings |
| Real cold restore | **PASS**, separate disposable PostgreSQL procedure with the corrected exact assertion wording and 3/3 saves loaded |
| Repository helpers | **79/79**, 5.385s, plus static repository checks |
| Documentation/strict budget/whitespace | PASS before qualification; rerun on final documentation-only publication change |

Commands executed from this worktree:

```sh
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser condensation-confirmation.spec.ts \
  --grep 'retains selected donor B'
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser condensation-confirmation.spec.ts roster-filters.spec.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/progression-breeding.test.ts \
  tests/integration/condensation-confirmation.test.ts \
  tests/integration/discovery-guidance.test.ts
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run \
  --name lint --name typecheck --name build --name lab --name content --execute
python3 tools/repo.py check --tests
python3 tools/repo.py docs check
python3 tools/repo.py docs budget --strict
git diff --check
```

Environment: Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Root serialized database/browser/Lab wrappers. Browser projects use separate databases/servers, one worker each, at 1280×800 and 390×844. No owner world was used.

## Compatibility and limits

Save schema 4, battle rules 2, all command and persisted shapes, eight migrations, dependencies, catalog, balance and release envelope are unchanged. The fix changes local confirmation state only. No account, asset, earned progress, partial cycle, pending reward, saved intent or replay migration is needed. A normal revert restores the former UI; no data repair is required.

The complete registered npm test suite is not rerun for this small correction; it is selected at the following F52 combined checkpoint. F51's 950/294 counts remain historical and are not added to these focused counts. The current genuine network-interface probe still fails with `uv_interface_addresses`; LAN tests are unchanged and no LAN acceptance is claimed. #120 remains open. Human gameplay, physical phone/controller/home-network observations, public deployment, a new security audit and a source-migration integrity run are unexecuted here. Dependencies/migrations/catalog did not change. Build retains its nonblocking bundle-size advisory. No Actions enablement or paid infrastructure occurred. Broader #135/#136 and deferred #45 retain their scope.

## Retained evidence and next action

Ignored logs are in `.repo-local/verification`; baseline browser artifacts are under `condensation-baseline-browser`, candidate screenshots/traces under `.repo-local/playwright-results`. Registered logs/receipt are under `.repo-local/runs/20261203T185709Z-2a9bfe47`. Scratch files can expire; this tracked receipt retains the assertions, source and outcomes.

| Artifact | SHA-256 |
| --- | --- |
| Baseline log | `36de1b38d4ecffa60dcc46effa41b9853d741d434bea6958a102d9911708abb2` |
| Browser log | `249978679b05db601c9280ade2214b1888e2400f0dc0897636f89e03f8561dfb` |
| Automated log | `8d054ee3b2584bf57862d883dee430a1712d9a5954e53a6704c869ddd3d93d2c` |
| Restore log | `a75883e7c584d30a15e92cadbfafacbe402af806d02520b22d0e9915ccc0787e` |
| Repository log | `08ac8f4083f7febbc995c799bc8c4656bab8f9154fed041a41d4650d03750b14` |
| Registered receipt | `78b6593c6285b0f1bd2eff4330fa65ad5d89479998f734d43472cb4d3c2890f7` |

Integration completed through PR #170 with normal parents and exact reviewed/published/merged tree equality, as recorded above. The [completed plan](../../plans/completed/collection-safety-capture-preview-2026-12-03.md) and canonical continuation retain the dependency on actual #168 main before F52 qualification. The later F52 receipt records its own combined results without changing the historical observations in this receipt; no additional capability is selected.
