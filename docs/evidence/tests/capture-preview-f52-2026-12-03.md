# Capture-rule preview verification, December 3, 2026

**Scope:** [F52 #169](https://github.com/silveralcid/Idle-Buds/issues/169), following the integrated condensation preservation correction [#168](https://github.com/silveralcid/Idle-Buds/issues/168). Scoped implementation, independent review and local qualification are complete. The full registered result remains **FAIL_OR_BLOCKED** because both genuine LAN prerequisites fail before gameplay assertions. F52 publication and integration are not claimed here; #169 and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own the final reviewed, published, fetched and merged identities. Root executed verification and inspected screenshots; the receipt author reviewed the recorded outputs without running wrappers.

## Source and provenance

| Identity | Exact value |
| --- | --- |
| Repository / branch | `silveralcid/Idle-Buds` / `feat/capture-rule-preview` |
| Integration base after PR #170 | `158e44777e08ed5e55bd579675d921f45ad06cee` |
| F52 development | `fea32aadcb1214fa0fbfd596dfe67eeb1675a163` |
| Normal reconciliation merge | `73a03389400591a300d44aa4c1c80bce7dec06d3` |
| Qualified clean candidate | `b20ac55fa91f154051108b71b957c47a8cd1727e` |
| Qualified candidate tree | `82451ca237359319152a07f79642c962df809371` |
| Registered run | `20261203T190831Z-a24ba674` |
| Registered source before and after | Same candidate/tree, branch `feat/capture-rule-preview`, working tree `CLEAN` |
| Final publication / integration | Owned by #169 and master #6; not yet established by this receipt |

The full registered run began at `2026-12-03T19:08:31+00:00` and finished at `2026-12-03T19:29:01+00:00`. Its generic remote-freshness and PR-state fields remain `NOT_VERIFIED`; normal publication and live GitHub reconciliation are separate integration steps. The [#168 receipt](condensation-confirmation-2026-12-03.md) retains that correction's baseline failures, affected acceptance and restore evidence. PR #170 integrated its published `b079727cfe97e3b00edf3a1af04ff9977ec477e5` at the base above, with reviewed/published/merged tree `013cd78b168136f826f48167ab684ed5fd659c02`.

The focused 68-case automated and 24-case browser calls ran on reconciliation merge `73a03389`, while owning-document edits were in progress and application/test files were unchanged. The final visual run exercised application, test and tool contents subsequently committed unchanged in `b20ac55`. Only screenshot framing/helper code changed between the initial browser call and the final visual run; application code and behavioral assertions did not. Those earlier calls are not described as executions of an already-committed `b20ac55`. The complete registered gate, separate cold restore and helper checks then exercised the unchanged clean candidate. This receipt and plan completion are subsequent documentation changes. Final documentation, strict-budget and whitespace checks passed, and the application, tests, tools and verification configuration remain identical to the qualified candidate. Independent final review checked the complete source diff, receipt, plan, eleven artifact hashes and three inspected-image hashes without finding a blocking defect. Root owns exact-tree publication and integration.

The recorded environment was Node **24.22.3**, npm **11.19.1**, Linux x64, real disposable PostgreSQL **18.7**, Vitest **5.1.2**, Vite **8.3.8** and task-local Chromium **158.0.8127.0**. Root serialized database/browser/Lab wrappers with `VITEST_MAX_WORKERS=1`. Browser projects used separate databases and servers with one worker each, at 1280×800 and 390×844. Vitest's focused native start `14:01:52` and full native start `14:08:36` have no printed timezone; they are not relabeled UTC.

## Implemented outcome and canonical reuse

Combat's Automatic capture editor now previews saved rules or its current unsaved draft for one explicitly selected canonical species. It identifies the first matching rule, condition and action; distinguishes no match, skip, full collection, unavailable device and readiness; and shows physical device stock plus the current conditional capture chance. Draft order and selected species survive ordinary progress polling. Saving remains the existing separate action.

`src/ui/capture-preview-model.ts` directly reuses `filterMatches` and `captureChance` from `src/game/encounters.ts`, `itemCount` and `budSlotsUsed` from `src/game/progression.ts`, canonical species and `MAX_BUDS`. `src/ui/combat.tsx` owns presentation. The design owners are [catching](../../design/bible/04-catching.md) and [combat](../../design/bible/08-combat.md). There is no new command, saved field, migration, capture policy, content, balance change, dependency or RNG draw. Save schema 4, battle rules 2 and eight migrations remain unchanged.

First-match precedence stays authoritative: no match or skip precedes capacity, capacity precedes stock, and an unavailable first device never falls through. Marketplace Bud return reservations count toward collection capacity. Pending rewards and escrow are not usable devices. Current-stat chance does not predict victory, encounter selection or the actual chance after victory-time XP. A normal code revert needs no data migration or progress repair.

## Commands and observed outcomes

Root ran these commands from the `idle-buds-capture-preview` worktree. `<qualified-chromium>` was `/workspace/scratch/f2898f87c0c6/idle-buds/.repo-local/browser-package/extracted/chromium`. Invocation provenance was supplied by root and checked against recorded outputs.

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/capture-preview.test.ts tests/unit/battle.test.ts \
  tests/integration/discovery-guidance.test.ts \
  tests/integration/condensation-confirmation.test.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser capture-preview.spec.ts \
  discovery-guidance.spec.ts condensation-confirmation.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser capture-preview.spec.ts
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python3 tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
python3 tools/repo.py check --tests
```

The focused visual command was run once with the failing screenshot helper, then rerun after its narrow correction. These are separate recorded executions, not retries that erase the first failure.

| Check | Observed result |
| --- | --- |
| Focused automated | **PASS: 68/68 across four files**, 10.86s: 30 preview unit, 28 battle and ten real PostgreSQL cases |
| Initial affected browser | **PASS: 24/24**, twelve per viewport |
| First visual-focused run | **FAIL:** one desktop screenshot-helper timeout; five cases passed |
| Corrected visual-focused run | **PASS: 6/6**, three per viewport, each project 33.5s, with the same behavioral assertions |
| Independent model/UI/test review | No concrete remaining defect reported |
| Full automated phase | **PASS: 988/988 across 94 files**, 378.45s, including real PostgreSQL and tool/MCP suites |
| Full ordinary browser phase | **PASS: 314/314**, 157 desktop and 157 narrow; no skipped or retried cases |
| Full LAN cases | **FAIL: 2/2** before gameplay assertions, one per viewport, at genuine interface enumeration with `uv_interface_addresses` |
| Registered test slot | **FAIL**, exit 1 after **1218.848s**, within the unchanged 1500s budget |
| Other registered slots | **PASS:** lint 0.415s, typecheck 1.941s, build 3.019s, Lab 5.197s, content 0.366s |
| Lab/content detail | Four Lab cases and 34 assertions passed; catalog validation reported zero errors and warnings |
| Registered overall | **FAIL_OR_BLOCKED**, retaining both LAN failures |
| Separate real cold restore | **PASS** on the unchanged qualified source; trace reaches successful cleanup at +3.8s |
| Repository helpers/static checks | **PASS: 79/79**, 4.411s, plus template static checks |
| Final documentation/source checks | **PASS:** `python3 tools/repo.py docs check`, `python3 tools/repo.py docs budget --strict` and `git diff --check`; application/tests/tools/verification configuration remain identical to qualified `b20ac55` |

The build retains the existing nonblocking advisory for a minified chunk over 500 kB. npm also warns about the `http-proxy` environment setting, and browser processes report `NO_COLOR` being ignored because `FORCE_COLOR` is set. These warnings did not fail their checks. No timeout, assertion, browser project or genuine interface requirement was weakened. Historical F51 and earlier receipts remain evidence for their own sources; their counts are not added to this run.

The contrast audit reports 531 checked text elements on desktop and 448 on narrow, with 777 and 723 text-element exclusions respectively and 29 disabled-control exemptions in each project. Those exclusions are neither skipped browser test cases nor successful contrast checks of the excluded elements.

The separate disposable cold restore refused backup and restore while the server was running, detected corruption, retained a pre-restore copy, restored identical usernames and complete player states for three accounts, successfully reran the migration command with migration records present, and loaded all three restored saves with zero failures. The trace ends at +3.8s; this is not a separately measured wall-clock duration. It does not establish equality of all account columns or the complete migration-history table.

## Why these checks support the claim

The 30 unit cases use literal expected rule indexes, statuses and percentages across all six predicates. Fixtures distinguish owned, formerly owned but discovered, never discovered and migrated discovery records; exercise unknown and inherited species keys; and verify no-match/skip-before-full, full-before-stock and no fallback. Independent chance fixtures include 40/62/80 percent device results for Roothalo, mastery limits, the 98-percent cap, equipped weapon discipline and a current-XP threshold. Complete-state, draft and RNG comparisons plus a detached-returned-rule check establish read-only behavior.

Actual desktop/narrow flows inspect, reorder, change species and discard while real production advances. UI request logs require no gameplay POST during inspection; full public-state expectations allow only normal elapsed reconciliation. Separate Save asserts the exact existing `setCaptureFilters` command, persisted filters and reload. Explicit authenticated second-client release and marketplace listing supply the observed state changes: permanent discovery survives ownership loss, and 99 owned Buds plus one real reserved return slot remain full. Those setup mutations are separate from the inspected UI's command log.

Reused PostgreSQL tests exercise filter persistence/isolation, offline capture semantics and receipts; the eight condensation regressions retain the preceding integrated safety boundary. These are existing command contracts, not new F52 command implementations. Full automated and browser acceptance also cover the combined candidate after #168 integration. The only full browser failures occur before LAN gameplay assertions and remain independently actionable under [#120](https://github.com/silveralcid/Idle-Buds/issues/120).

## Visual failure and retained evidence

Initial screenshots framed the editor above the preview result. Improving framing exposed a screenshot-helper race: clicking an expiring journal notice timed out after its button detached. The failing run and artifacts remain recorded. The helper now waits up to 12 seconds for the existing six-second notifications to expire naturally, scrolls the named preview into view and captures that region. No application, fixture or behavioral assertion was relaxed. Root inspected the final desktop unsaved, narrow saved and narrow full-capacity images. This is agent inspection, not human acceptance.

Ignored raw evidence lives in `.repo-local/verification` and `.repo-local/runs/20261203T190831Z-a24ba674`. Final focused screenshots were copied to `.repo-local/verification/f52-focused-visual/{desktop,narrow}/capture-preview-*` before the full browser run replaced ordinary output paths. Scratch artifacts can expire; this tracked receipt preserves their source, assertions, outcomes and hashes.

| Artifact | SHA-256 |
| --- | --- |
| `f52-automated.log` | `a58f9044ed0a5c2a8897eaef5809d5b973ed1809a9a2a1489863555042fcd5e4` |
| `f52-browser-initial.log` | `9a12daa92cac5205e50ca14ec65700b76fba0e89cb7d731680c037ab1f343523` |
| `f52-browser-visual-first.log` | `81337561b00520e5ef4828ef56348192f7057062ca1ea66ae15ae0e2af83dc95` |
| `f52-browser-visual-final.log` | `0897dd2a6991dd6a731915231bcd2df34df1828f8eb4bdb850436db565728aac` |
| `f52-visual-first-failure/trace.zip` | `a3320caf46a2beba9127c645230435eabbfbc845af7ed242460d998a00abe98f` |
| `f52-visual-first-failure/test-failed-1.png` | `4ea97c4e2ed8094e5bdecf83c1153e4e6c1e4f0badb584ac4aa4edff0b33030d` |
| `f52-visual-first-failure/error-context.md` | `cb33d7409b10c16e73379ee3770501cf647dbbcad606c0c5837fa0d5fbd7350b` |
| Registered `receipt.json` | `4e749c6938c58b949f27f8c89c7cf21f15e1cb825418a5acf99edfaa9a3d2d52` |
| Registered `03.log` | `c6c96f765bcbf301bc8224572d8de3138c5fd8065e2bd1274e97ad3a6fffb894` |
| `f52-restore.log` | `bacdf34fd27cf43083c8c2cd2c909b0fe21b1af1b1062aef3ce97f998e6a6581` |
| `f52-repo.log` | `89082e8481da850eddb538b45d58cdbfecd43d2ad194335e0ea479729f50143d` |

The focused image hashes retained when inspected were: desktop `capture-unsaved-reordered-preview.png`, `347ba431d9e1e7c5fd00a5dee0f30a99021259f318d0a3c9df4cf548afe95d51`; narrow `capture-saved-preview.png`, `efdb6c1a4914e60cf7ccef365eebb7da033115f69b1d105eb953f6702fc253b9`; narrow `capture-full-with-market-reservation.png`, `8ff2b2c2847a5e9f7f56ea8bae569e9f0b483254228d499325a910255ea15824`.

## Completion boundary and next action

The [single completed plan](../../plans/completed/collection-safety-capture-preview-2026-12-03.md) closes scoped implementation and local qualification, while actual publication/integration remains owned by #169 and master #6. Final documentation/source checks passed. Root owns publication of the exact reviewed tree, fetched-tree comparison and normal integration under the existing scoped policy. The recorded overall gate remains **FAIL_OR_BLOCKED**; completing this feature does not close LAN acceptance.

After confirmed integration, the next operational check is `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts` on fetched current source in a capable, independently authorized host with a genuine private IPv4 interface. Preserve both viewports, interfaces and assertions. A later LAN pass is a new receipt and does not rewrite this failed gate. The [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md) retains separate human/phone/controller/home-network acceptance, which is **NOT RUN** here.

No F53 is selected. Broader adaptive targets [#135](https://github.com/silveralcid/Idle-Buds/issues/135), multi-worker/gathering/adaptive chains [#136](https://github.com/silveralcid/Idle-Buds/issues/136), and deferred C05 [#45](https://github.com/silveralcid/Idle-Buds/issues/45) retain their scope. Hosted Actions remain disabled. No new security audit, source-migration integrity run, public deployment, paid infrastructure or commercial release is claimed.
