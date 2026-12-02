# Foundation expansion: integration and verification receipt

December 2, 2026. Master [#6](https://github.com/silveralcid/Idle-Buds/issues/6). Program baseline `d8027d6ef81e2ddf9c937e260c6ad49b0c651a4e`; this matches the December 2 audit baseline and PR #99. The audit was located and read, then its findings were reproduced against live source. Historical audit counts are not fresh receipts.

## Integration checkpoint

F20–F25 and the selected conditional F27 are integrated through `067889211e7f8bdb1abcce51f83f843236d75827`. F26 closes the Lab/assessment and final receipt in [PR #118](https://github.com/silveralcid/Idle-Buds/pull/118). The combined runtime qualification candidate is `73c212d1ee35ab99a9a0814716f75740f916eb93`, tree `264a51c117f9bd4a59bebbeab2292233c7de02a0`. The final documentation closeout is tested separately without changing that runtime. The PR merge receipt and live master record the resulting full `main` commit; inspect them rather than treating an earlier checkpoint as a future live ref.

| Packet | Concrete outcome | PR | Exact published head | Fresh packet acceptance |
|---|---|---|---|---|
| F20 #100 | Current owners/authority, version references, backlog and Linux fixture | [#107](https://github.com/silveralcid/Idle-Buds/pull/107) | `b9e210be8783ab5c4e942b5d30ea08f89d74fdbf` | Helpers 79/79; docs/static/strict budget pass |
| F21 #101 | Complete existing catalog validation | [#108](https://github.com/silveralcid/Idle-Buds/pull/108) | `7d5a0a03d9e15c149c383acc203cdb57661d0615` | Full unit 428/428; focused content 63/63; static/build/content/smoke pass |
| F22 #102 | Challenge/clan/equipment relationships and truthful purchase availability | [#110](https://github.com/silveralcid/Idle-Buds/pull/110) | `628cd53d1f22fdac58ef30fe8ec5fd2856892c92` | Focused 61/61; real browser 10/10; static/build/docs pass |
| F23 #103 | Ownership/discovery distinctions and actionable challenge/collection guidance | [#111](https://github.com/silveralcid/Idle-Buds/pull/111) | `eb7b904356b064147d021ddf171febf44751dbe2` | Combined focused 89/89; real DB 2/2; real browser 16/16; static/build/docs pass |
| F24 #104 | Three reusable per-worker production configurations | [#109](https://github.com/silveralcid/Idle-Buds/pull/109) | `b60e259e6d1ddce7249c93e94aea94cefafddc36` | Focused 61/61; real DB 4/4; real browser 4/4; static/build/docs pass |
| F25 #105 | Eight milestones with fixed v1 completion conditions | [#113](https://github.com/silveralcid/Idle-Buds/pull/113) | `5e4b7cdcf42f1d60d8a859ab36827d383a1d68f2` | Objectives/Statistics/discovery 21/21; real browser 8/8; static/build/docs pass |
| F26 #106 | Lab contracts, numerical assertions, combined verification and next-wave handoff | [#118](https://github.com/silveralcid/Idle-Buds/pull/118) | Runtime candidate `73c212d1ee35ab99a9a0814716f75740f916eb93`; final docs head in PR receipt | Full results below: 606 Vitest and 88 browser passes; 2 LAN cases blocked, final docs/migration pass |
| F27 #112 | Roster filters for aptitude and live commitments | [#119](https://github.com/silveralcid/Idle-Buds/pull/119) | `ad929dffc55c1c38f449085bf864d7492f0508c2` | Combined focused 36/36; real browser 6/6; static/docs pass |

Packet suites overlap; their counts must not be added to claim a unique total. The PRs identify each actual integration base. Source-specific details are retained in [F20](foundation-reconciliation-f20-2026-12-02.md), [F21](content-validation-f21-2026-12-02.md), [F22](item-relationships-f22-2026-12-02.md), [F23](discovery-f23-2026-12-02.md), [F24](production-plans-f24-2026-12-02.md), [F25](objectives-f25-2026-12-02.md), [F27](roster-filters-f27-2026-12-02.md) and [F26 pacing](lab-pacing-f26-2026-12-02.md).

## Changed canonical implementation owners

Tests and evidence live beside the existing suites; the linked packet reports explain acceptance and limits.

| Packet | Main affected paths |
|---|---|
| F20 | `AGENTS.md`, `START-HERE.md`, current project/authority owners, `tools/tests/test_repo_tool.py` |
| F21 | `tools/lab/content.ts`, `src/data/catalog.ts`, catalog and alternate-content unit fixtures |
| F22 | `src/data/item-index.ts`, `src/game/requirements.ts`, `src/ui/item-links.tsx`, `src/ui/goals-model.ts`, `src/ui/outpost.tsx`, two production-only Lab probes |
| F23 | `src/game/collection.ts`, `src/game/encounters.ts`, shared types/validation, `src/ui/collection.tsx`, `src/ui/combat.tsx`, goals/statistics models, MCP schema |
| F24 | `src/game/production-plans.ts`, existing activity/command/progression/type/validation owners, `src/ui/production-plans.tsx`, production UI/CSS, MCP schema |
| F25 | `src/ui/objectives-model.ts`, `src/ui/statistics.tsx`, objective model and real-browser regressions |
| F26 | `tools/mcp-schemas.ts`, `tools/lab/journeys.ts`, one policy reason string, existing protocol/journey tests, `tests/unit/lab-pacing.test.ts`, Lab/verification owners and this report/roadmap/continuation |
| F27 | `src/game/compare.ts`, `src/ui/collection.tsx`, collection unit and roster-browser regressions |

## New Lab verification contract

The MCP ceiling derives from actual registered scenario limits, currently 300,000 ms. The runner independently rejects overrides above the selected scenario's cap. Real stdio tests accept an explicit journey cap with an intentionally exhausted one-action budget and reject 300,000 ms for the 60,000 ms activity scenario. Five protocol tests and five independent numeric-boundary tests passed in the F26 integration worktree; published runtime qualification is recorded in the combined gate below.

Fresh journey scenario 3 retains its nine original fresh-start/reachability checks and adds eight numerical G01 checks per seed. The existing daily smoke execution and full replay passed all 17; no new G01 balance or holdout sweep was performed. The full suite still exercises the existing production-recovery selection/holdout/replay contract as a regression. At-24-hour skill level is measured at the existing observation before policy actions, while final endpoint metrics explicitly identify 24 hours plus two minutes. The separate 3–8-week analytic estimate is not claimed as a measured fastest strategy or executable journey acceptance. [The Lab guide](../../engineering/EXPERIMENT-LAB.md) owns the precise contract.

## Verification environment and combined gate

Linux x64, Node 24.22.3, npm 11.19.1, real isolated PostgreSQL 18.7 and task-local Chromium 158.0.8127.0. The incomplete system Chromium launcher was not reused. A permitted task-local packaged binary resolved the browser block without a tracked dependency or service. `PLAYWRIGHT_EXECUTABLE_PATH` uses that binary. The corrected combined invocation uses `VITEST_MAX_WORKERS=1`; the initial value of 2 was unsafe for the database project, as reproduced below. This changes execution concurrency, not coverage, game code or assertions.

The corrected registered invocation was `VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run --execute`, with `PLAYWRIGHT_EXECUTABLE_PATH` set to the verified binary. It executed all eight registered checks on `73c212d1ee35ab99a9a0814716f75740f916eb93`. Receipt: `.repo-local/runs/20261202T192329Z-7e1a2b69/receipt.json`; its overall result is **FAIL_OR_BLOCKED**, not a clean full-gate pass. The test command exited 1 for the two LAN prerequisites described below, and the old candidate's documentation-migration check failed before the separately verified text-placement correction.

| Fresh check | Actual result and scope |
|---|---|
| Unit tests | **477 passed**, 37 files |
| Real PostgreSQL integration tests | **119 passed**, 15 files; disposable PostgreSQL 18.7, including authenticated ownership, retries, concurrent commands, saves and new plan/discovery persistence |
| Tool/protocol tests | **10 passed**, 3 files: database guard 2, launcher lifecycle 3, MCP 5 |
| Combined Vitest | **606 passed / 55 files**, 423.31 seconds; category counts classified by exact-source runtime collection without rerunning test bodies |
| Real browser tests | **88 passed**: desktop 44, narrow 44. **2 failed at the unavailable LAN prerequisite**, one per viewport; no test cases were intentionally skipped |
| Lint, typecheck, build | **PASS** on the combined candidate |
| Dependency audit | **PASS**, 0 vulnerabilities reported by `npm audit --audit-level=high` |
| Lab smoke | **4 scenarios / 34 assertions passed**: production recovery 8, inventory recovery 12, activity replacement 10, offline return 4 |
| Catalog validation | **PASS**, 0 errors / 0 warnings: 23 items, 14 nodes, 22 recipes, 15 species, 6 abilities, 3 challenges, 3 clan goals; all 3 authored zones reachable in its static graph |
| Repository helpers | **79/79 passed**; actual application tests are counted separately |
| Backup/restore | **PASS**: 3 disposable accounts, full state and migration history restored identically; corruption and running-database guards exercised, restored-save checks 3/3 |
| Documentation migration | Failed on the runtime candidate's misplaced current note; **PASS after the documentation-only correction** with the unchanged validator and source inventory |
| Final documentation | Local links/routes, strict budget, preserved migration text and diff checks pass; the PR records the exact published documentation head checked before merge |

The final PR changes only `START-HERE.md` and `docs/` after the qualified runtime candidate. No application, dependency, test, Lab or configuration source changed during closeout. The exact final head is independently checked for documentation/migration and compared with the qualified runtime before integration. The receipt's dirty-worktree marker came from the untracked dependency symlink, not a tracked runtime modification; tracked diffs were inspected separately. GitHub Actions remained disabled and was neither enabled nor dispatched.

### Remaining LAN acceptance

Both existing `tests/e2e/lan.spec.ts` cases stop when `node:os.networkInterfaces()` throws `uv_interface_addresses returned Unknown system error 1` in this host. Playwright reports failures, not skips. The private-interface prerequisite is unavailable, so the LAN gameplay assertions are **unexecuted**. No production LAN code, test assertions, skip conditions or protections were changed. All newly changed player flows have their required ordinary-browser acceptance; this host limitation is outside the changed feature paths and is retained as [QA #120](https://github.com/silveralcid/Idle-Buds/issues/120).

On an authorized host with a real enumerable private IPv4 interface, fetch current main, record its full SHA and run `node tools/test.mjs browser lan.spec.ts` with the supported browser configuration. The existing wrapper uses disposable test data and verifies both viewports. Do not claim a complete `npm test` or registered-gate pass until those cases execute successfully.

The existing structural/contrast/keyboard browser cases passed within their own scope. The contrast sampler checked 406 text elements on desktop and 327 on narrow, skipped 590/535 noneligible elements and used 18 disabled-control exemptions in each project. Those omissions are not tested contrast passes or proof of universal accessibility. Physical-device/controller/home-LAN usability remains separately unobserved.

## Resolved failures and review findings

- Linux helper baseline reproduced 78/79. Only the Windows-path mock acquired Windows path semantics; independent production behavior and exact expectations were preserved. Fixed result 79/79.
- The three audit-invalid catalogs were reproduced, then rejected with contextual errors. Existing canonical content still passes; no authored balance/content values changed.
- Initial F22/F23/F25 browser failures were precise new-test locator/disclosure mistakes. Corrected tests exercised the existing controls; final exact-head browser suites passed. F24's early helper typing error was corrected before its passing build/browser run.
- Independent review reproduced a false capture-goal Ready state with pending Tender output; actual blocked/recovery behavior now has a regression.
- Unknown inherited object keys in new item relationships were rejected with own-property guards and negative fixtures.
- A future catalog expansion could invalidate dynamic v1 milestone criteria. Fixed v1 target sets now preserve completion; the independent expansion fixture failed before the correction and passes after it.
- An initial unrestricted-worker F21 unit invocation was canceled after prolonged silence. The unit-only two-worker run passed all 428 tests; the canceled attempt is not counted.
- The first combined gate used `VITEST_MAX_WORKERS=2` and was stopped after broad shared-database failures. Installed Vitest 5.1.2 first resolves `fileParallelism: false` to one worker, then overwrites that value from the environment. A runtime config probe confirmed unit/serial workers 2/2 with that environment versus 1/1 with a value of 1; with the environment unset, CLI `maxWorkers: 2` instead preserves unit/serial 2/1. A controlled production-plan/ranked pair on separate fresh PostgreSQL clusters failed 3 of 16 tests under env2 (missing receipt rows and expired sessions after other fixtures truncated accounts) and passed 16/16 under env1 in 21.20 seconds. No source, configuration or assertion was changed; the full candidate was rerun with env1. The aborted gate is not a pass.
- The final documentation helper run caught that closeout wording had removed the required `Do not stop after planning` instruction. The instruction was restored with its authorization/execution condition; the existing assertion stayed intact, and all 79 helpers passed again.
- The immutable Drive-source check found a current B01 paragraph splitting the contiguous archived Bible07 breeding passage. The documentation closeout moves that same current note before the original fragment. Original bytes, migration manifest and validator remain unchanged. `python3 tools/validate_migration.py` then passed all 5 sources, 19 destinations, 15 fragments, 4 ZIP members, 50 legacy tips, 8 recorded archive refs, 200 research files and 3 wrappers. This checks preserved source inventory, not remote branch reachability or player-save migration.

## Scope, limitations and next work

Save schema remains **4**, battle rules remain **2**. Optional production plans need no destructive migration; absent means empty. Existing versions, earned levels, ownership, escrow, pending output, offline semantics and replay contracts remain in force. No release content counts, prices, rates, combat coefficients or economy rewards changed.

C05 remains a separate deferred experiment over the **same owned assets**. M4/M5 failed, the stance candidate was not integrated, and retired acquisition-budget targets are not the selected direction. Historical branches and evidence remain intact.

Automated browser tests qualify this host's tested flows, not the owner's physical phone/controller, LAN or real saves. Human comprehension, fun, retention and content pacing remain observation work. Static content reachability does not prove repeatable supply, combat feasibility or sufficient quantities. Unknown pretracking discovery remains unknown. No public deployment or commercial release occurred.

The [capability matrix and ranked opportunity assessment](../../project/FOUNDATION-EXPANSION-OPPORTUNITIES.md) covers every requested candidate family and content-extension boundary. [The continuation prompt](../../prompts/foundation-expansion-continuation.md) carries exact remaining work. GitHub issues own current acceptance and selection; these reports do not create a second backlog.
