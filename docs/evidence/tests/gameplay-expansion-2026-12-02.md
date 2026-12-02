# Connected gameplay expansion — December 2, 2026

**Implementation complete; full registered gate FAIL_OR_BLOCKED solely at the two existing LAN prerequisites.** [Master #6](https://github.com/silveralcid/Idle-Buds/issues/6) owns live state. This receipt separates implemented behavior, observed checks and remaining decisions. It extends the [earlier F20–F27 receipt](foundation-expansion-f26-2026-12-02.md); those earlier counts are historical.

## Repository and scope receipt

- Repository: `silveralcid/Idle-Buds`; integration branch `main`; starting main `a38febe97f8c1374bb5311c998e8f04bac108a05`.
- Final gameplay source: `a94bf8f9b8ce732308d0abbde39373b22477196e`, after F36 integration. Final documentation-only integration is identified by the closing PR and full main SHA in master #6; fetch live main before continuation.
- One coordinator published and integrated; disjoint implementation/review lanes used isolated worktrees. Normal merges preserved local histories. Standard git push lacked credentials; authorized GitHub Git-object publication succeeded. Every published tree was checked against the reviewed local tree, fetched, diffed and merged with the expected head SHA.
- No deployment, paid infrastructure, Actions enablement, balance tuning, new runtime dependency or release-content expansion. C05 was not resumed. Existing save schema **4**, battle rules **2**, 15 species, three zones, four affinities, three resource tiers, seven production skills, four combat skills and level cap 99 remain unchanged.
- F32 adds optional setup intent inside compatible save-v4 data, with no SQL migration. F30/F34 presentation choices remain per account/browser. Existing accounts, inventory, Buds, gear, XP/earned access, discovery, escrow, plans, presets, pending output and historical replays are preserved by the existing contracts and the checks below. No owner account/database was accessed.

## Integrated capabilities and exact PRs

| Packet / issue | PR / main merge | Player-facing outcome and main source paths | Source-specific receipt |
| --- | --- | --- | --- |
| F28 [#114](https://github.com/silveralcid/Idle-Buds/issues/114) | [#125](https://github.com/silveralcid/Idle-Buds/pull/125), `3969d2f235acab288cb0b386b4464520f2a1a0cb` | Finite direct/upstream materials, shared stock, rounding, alternatives and truthful sources in crafting/plans; `src/ui/material-plan.ts`, `material-plan.tsx`, `activities.tsx`, `production-plans.tsx` | [F28](material-planning-f28-2026-12-02.md) |
| F29 [#115](https://github.com/silveralcid/Idle-Buds/issues/115) | [#128](https://github.com/silveralcid/Idle-Buds/pull/128), `5ddf21d7cfc1562dad18d0253ddc31aae75ab5df` | Actual order/plan worker eligibility, duration and replacement consequences; `src/ui/worker-model.ts`, `worker-comparison.tsx` | [F29](worker-comparison-f29-2026-12-02.md) |
| F30 [#116](https://github.com/silveralcid/Idle-Buds/issues/116) | [#124](https://github.com/silveralcid/Idle-Buds/pull/124), `180fc4e555cef593e17f04f100c2c0faf06e6f4d` | Three stable pins with live progress, account isolation and reload; `src/ui/pins-model.ts`, `pins.tsx`, `goals-model.ts`, `preferences.ts`, `outpost.tsx` | [F30](pinned-objectives-f30-2026-12-02.md) |
| F31 [#117](https://github.com/silveralcid/Idle-Buds/issues/117) | [#122](https://github.com/silveralcid/Idle-Buds/pull/122), `8cc7157150d57846a84b4210ce1a75f829a34d16` | Actual owned gear versus equipped/empty slot, stats, techniques/effects and eligibility; `src/ui/equipment-model.ts`, `equipment-comparison.tsx`, `combat.tsx` | [F31](equipment-comparison-f31-2026-12-02.md) |
| F32 [#121](https://github.com/silveralcid/Idle-Buds/issues/121) | [#132](https://github.com/silveralcid/Idle-Buds/pull/132), `573ec5d0c2496dcede4e87e955eb3d73aba96335` | Three named setups, one to four explicit workers, whole-setup validation before replacement; `src/game/production-setups.ts`, commands/types/validation, `src/ui/production-setups.tsx`, `tools/mcp-schemas.ts` | [F32](production-setups-f32-2026-12-02.md) |
| F33 [#123](https://github.com/silveralcid/Idle-Buds/issues/123) | [#131](https://github.com/silveralcid/Idle-Buds/pull/131), `61420d24f378fff3096a779495153b22a7d4f9f5` | Compatible/available/all owned Nursery partners, real IVs/traits/species and preserved enhancement intent; `src/ui/breeding-partners-model.ts`, `breeding-partners.tsx`, `collection.tsx` | [F33](breeding-partners-f33-2026-12-02.md) |
| F34 [#126](https://github.com/silveralcid/Idle-Buds/issues/126) | [#133](https://github.com/silveralcid/Idle-Buds/pull/133), `2bf79d9355820a602dc9daf1f5fee1ee19432a60` | Three equipment wishes and six market watches linked to prerequisites/materials/sources and current shown offers; `src/ui/acquisition-model.ts`, `acquisition.tsx`, `market.tsx`, preferences/App | [F34](acquisition-tracking-f34-2026-12-02.md) |
| F35 [#127](https://github.com/silveralcid/Idle-Buds/issues/127) | [#137](https://github.com/silveralcid/Idle-Buds/pull/137), `75b93efb711128285227f41820f8afc5585d048c` | Active work shortages, remaining finite materials and pending output without an assignment; `src/ui/production-recovery-model.ts`, `production-recovery.tsx`, `shell.tsx`, source/material links | [F35](production-recovery-f35-2026-12-02.md) |
| F36 [#129](https://github.com/silveralcid/Idle-Buds/issues/129) | [PR #139](https://github.com/silveralcid/Idle-Buds/pull/139), `a94bf8f9b8ce732308d0abbde39373b22477196e` | Canonical search/unlock exploration and exact authored challenge scouting; `src/ui/encyclopedia-model.ts`, `encyclopedia.tsx`, `challenge-scout-model.ts`, `challenge-scout.tsx`, `ability-view.ts`, narrow App/navigation/Combat/Collection and existing foe-builder export | [F36](encyclopedia-f36-2026-12-02.md) |
| F37 [#130](https://github.com/silveralcid/Idle-Buds/issues/130) | [#138](https://github.com/silveralcid/Idle-Buds/pull/138), `e208d43e74721dd60b2b74f036e59c18cc33c69b` | Fourteen fixed earned-level goals in Statistics and existing pins; `src/ui/objectives-model.ts`, `statistics.tsx` | [F37](mastery-milestones-f37-2026-12-02.md) |

Packet branches: `fnd/f28-material-planner`, `fnd/f29-worker-comparison`, `fnd/f30-pinned-objectives`, `fnd/f31-equipment-comparison`, `fnd/f32-production-setups`, `fnd/f33-breeding-partners`, `fnd/f34-acquisition-tracking`, `fnd/f35-production-recovery`, `fnd/f36-encyclopedia`, `fnd/f37-mastery-milestones`. `fnd/f36-challenge-scout` was a disjoint local sublane incorporated into F36; `fnd/capability-assessment` was incorporated into `fnd/gameplay-expansion-closeout`. Retained branch names are not outstanding implementations. Live GitHub reconciliation after PR #139 found no open feature PR and no unfinished F28–F37 implementation. Final documentation publication has its own PR; the master records its actual merge SHA.

## Verification — source and categories

Runtime environment: Node 24.22.3, npm 11.19.1, Linux x64, real disposable PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Locked dependencies installed successfully. Browser wrappers and fixed-port tool suites ran one at a time; database/combined runs used `VITEST_MAX_WORKERS=1`. No production database, fabricated interface or test assertion bypass was used.

### Final registered gate

Registered receipt: `20261202T220344Z-07f1fb16`, on exact gameplay main `a94bf8f9b8ce732308d0abbde39373b22477196e`, tree `cebf91524b778e38e6e4ceb1411f46b756c73f43`. The checkout was **CLEAN before and after**, with identical source identities. All eight configured non-setup checks executed. Lint, typecheck, build, security, source migration, Lab smoke and content passed. The `test` command returned FAIL because both existing LAN browser cases failed before gameplay assertions; overall **FAIL_OR_BLOCKED** is retained. All ordinary browser and Vitest cases passed; no failing assertion or skip flag was changed.

```bash
# Existing task Chromium selected; DATABASE_URL and LAN skip flags unset.
PLAYWRIGHT_EXECUTABLE_PATH=/workspace/scratch/124b994164cf/idle-buds/.repo-local/browser-package/extracted/chromium VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run --execute
npm run test:restore
python3 tools/repo.py check --tests
python3 tools/repo.py docs budget --strict
python3 tools/validate_migration.py
```

The registered application test took 877.645 seconds within its existing 1,200-second limit. Native logs are `.repo-local/runs/20261202T220344Z-07f1fb16/01.log` through `08.log`; the separate restore log is `.repo-local/final-restore.log`. The wrapper receipt does not verify GitHub freshness itself; the integration coordinator separately fetched and compared each published tree and confirmed live merge state.

| Evidence class | Fresh outcome and limits |
| --- | --- |
| Unit, real PostgreSQL, tools/protocol | 717/717 tests passed across 67 files in 407.46 s: 584 unit tests/48 files, 123 real PostgreSQL integration tests/16 files, and 10 tool/protocol tests/3 files. No skips or failures. Category totals came from evaluated discovery on the identical source and reconcile to the actual complete pass; discovery itself is not acceptance. |
| Actual desktop/narrow browser | 140 ordinary cases passed: 70 desktop and 70 narrow. Both projects ran 71 cases; their only failure was the unchanged LAN case. No browser cases were skipped or retried. Contrast checks retain their own text-element exclusions; browser passes do not claim every rendered element was audited. |
| Lint / typecheck / build | All passed. Production JavaScript bundle is 512.03 kB minified / 149.66 kB gzip and triggers the existing nonfatal 500 kB advisory; the flagged browser-test bundle is 512.29 / 149.71 kB. |
| Catalog validation | Passed with 0 errors and 0 warnings: 23 items, 14 gathering nodes, 22 recipes, 15 species, 6 abilities, 3 challenges and 3 clan goals. Static graph reachability is distinct from repeatable supply, pacing or human acceptance. |
| Synthetic Lab smoke | Four scenarios passed, 34 assertions: production recovery 8, inventory recovery 12, activity replacement 10, offline return 4. These deterministic smoke checks are not new strategy, pacing, enjoyment or retention experiments. |
| Dependency audit | `npm audit --audit-level=high` passed; 0 vulnerabilities reported for the unchanged lockfile at this run. |
| Repository helpers / docs / strict budget / source migration | 79/79 repository-helper tests passed on closeout source `52734e14ea558ec1eb44e124207afcb024546718`; docs/static/strict budget passed. Source-migration integrity passed: preserved source text and archive/research inventories. Final receipt-only edits passed a subsequent docs/static/strict-budget, source-migration and whitespace check before publication. |
| Cold backup and restore | Passed on `a94bf8f9b8ce732308d0abbde39373b22477196e`: three disposable accounts restored with identical full state rows; all 3 saves loaded, zero failures; running-cluster refusal, corrupted-backup rejection and pre-restore preservation passed. This fixture does not separately seed every new preference/setup shape; F32 unit/PostgreSQL tests own its compatible save contract. |
| LAN and physical/human | Two actual failed LAN cases: `SystemError: uv_interface_addresses returned Unknown system error 1`. Both failed at `lanAddresses()` before private-network gameplay assertions. #120 stays open. Actual owner phone/controller/home-LAN and human gameplay observation were not performed. |

Raw logs and machine receipts stay in ignored `.repo-local/`; this sanitized source-bound record is the durable evidence. Final closeout edits change documentation only; compare the final delivered diff to the qualified gameplay source before attributing these results.

### Meaningful earlier integration and packet gates

These are fresh checks from this program, not counts to add to the final suite:

- F32 combined source `d89545cecb478058f0020f9591cd74bf0bb78948` (same published tree as `8fe148fb65fba37d385aa0a0ea609f8c8ecc4481`) passed **668 Vitest tests across 62 files**, including real PostgreSQL and tool/protocol coverage, plus **16 browser cases** for setups, workers and material planning. F32's own acceptance covers direct executor atomicity, manual equivalence, duplicate receipts, account isolation, save compatibility, pending output and online/offline parity.
- F28: 75 focused units and 12 affected browser cases; independent shared-stock/intermediate/output-rounding/cycle/source fixtures. F29: 28 units and 14 browser cases; explicit selection remains stable when ownership/order changes. F30: 69 units and eight browser cases; stable IDs, retired entries, limits, isolation and live progress. F31: 27 focused units plus existing and four new equipment browser cases; independently expected stat differences and zero unintended commands.
- F33: 37 units; new partner cases and existing Collection/world-food flows passed after a test-selector correction; root combined check passed 15 units and ten browser cases. Genetic mechanics and enhancement probabilities were not changed.
- F34: 94 lane units and 16 browser cases; current-main integration passed 35 units and 14 acquisition/setup browser cases. Bounded market offers are explicitly shown-snapshot facts and unavailable refreshes suppress prior prices.
- F35: 12 units and 18 browser cases on `0cb6d9bcb6e98eae10a16f70d74dc816e2e9559e`; a live stock change differentiates one-cycle shortfall from two remaining cycles, and full storage preserves output without an assignment.
- F36: lane 140 units and 32 browser cases, plus 79/79 focused units and 8/8 desktop/narrow browser cases on combined candidate `cfdbac930a3e2db8c332d6071d3e4bc25c35c1a3`. The existing foe builder is exported without changing its formula; independently calculated wave stats and resolver-snapshot parity are tested. Ability wording now displays the existing effect multiplier rather than stale magnitudes; no effect amount or battle rule changes.
- F37: 33 units and 14 browser cases on `3b678515a7d5adb3c04dc26be7049a61f9f2b876`. A normal crafting cycle raises XP from 59,538 to 59,550 across the independent level-41 boundary at 59,539 and completes the pin live. Fixed rosters/thresholds survive synthetic future-catalog changes and legacy earned levels.

Read-only packet tests assert no unintended gameplay POSTs and preservation of relevant authoritative state. Live authoritative progress/polling is distinct from a preview issuing a command. Browser tests use real authenticated Fastify and isolated databases; intentional stale/unavailable responses and fixture state are explicitly test-scoped. Desktop/narrow screenshots were inspected. Synthetic gamepad/browser coverage is not an observation of an owner's physical controller.

## Failures, corrections and outstanding limitations

Packet receipts preserve exact failed attempts and their corrections. No assertions were weakened to obtain a pass.

- F31 and F37 initial new-browser failures were exact control-selector problems; corrected role/name selectors retained the actual assertions.
- F29 review reproduced stale-worker fallback, order drift and malformed battle-order handling; bounded fixes and regressions preserve explicit selection and reject invalid intents.
- F33 corrected invalid synthetic queue fixtures and an old broad Partner selector. Intended enhanced breeding no longer silently falls back to base intent when tonic is absent.
- F34's first browser run passed 10/16; failures exposed canonical item-label inconsistencies, raw gear IDs and a fixture HTTP request missing Origin. Runtime labels now reuse canonical helpers; the request uses legitimate same-origin authentication. Review also removed unjustified global-market claims from bounded snapshots.
- F35 implementation checks rejected null continuous-gather counts and a noninteractive click handler. The canonical omitted-count shape and actual link callbacks corrected them. One log-redirection launch failed before tests because the ignored directory did not yet exist; the executed browser run passed.
- F36 review removed stale clan/world facts on disconnected state and corrected equipment-range wording to distinguish definition bounds from current crafting mastery. Actual abort/recover browser assertions verify unknown→current transitions. Milestone-count tests were reconciled to the new canonical family without weakening independent catalog coverage.
- Final LAN cases retain their actual failed prerequisite and remain in [#120](https://github.com/silveralcid/Idle-Buds/issues/120). No LAN gameplay pass, actual owner phone/controller/home-LAN result, human comprehension, fun, retention or commercial viability is claimed.

The final production build reports a nonfatal Vite chunk advisory at 512.03 kB minified / 149.66 kB gzip; its browser-test bundle is 512.29 / 149.71 kB. No threshold was raised or speculative splitting introduced; browser load-time performance and human responsiveness were not measured by that advisory.

The planning/comparison limits are intentional: previews do not reserve or execute chains, theoretical durations do not guarantee completion, legal gear does not predict combat outcomes, market snapshots do not establish historical demand, and mastery milestones add no rewards or additional level-99 content. Pins and acquisition preferences do not sync across devices. Unknown history stays unknown. F32 explicitly confirms selected work replacement and restarts configured intent; invalid whole applications preserve existing work.

## Strategic continuation and stopping boundary

[The updated capability matrix](../../project/FOUNDATION-EXPANSION-OPPORTUNITIES.md) covers the owner-requested candidate dimensions and content readiness. B1 is F32, B2 F33, B3+C3 F34, B4 F35, B5+C2 F36, and C1+C5 extend F30 through F37. Existing Community already displays reliable clan stage/completion, contribution and tax facts; a duplicate C4 recognition panel was not added.

The next consequential mechanics are preserved as canonical GitHub decisions: [F38 reserve floors #134](https://github.com/silveralcid/Idle-Buds/issues/134), [F39 one-shot inventory targets #135](https://github.com/silveralcid/Idle-Buds/issues/135), and [F40 finite chain execution #136](https://github.com/silveralcid/Idle-Buds/issues/136). They specify consumer/timing/counting/arbitration decisions, recommended bounds and executable unit, PostgreSQL, offline and browser acceptance. They are not silently selected implementations. New expeditions, role bonuses and release content require distinct gameplay/reward/scope and human evidence; C05 remains separate and deferred.

The program stops after completing independent selected capabilities because the highest-value remaining mechanics require those consequential decisions, unavailable physical/human acceptance, or new content/balance authority; extra duplicate views or speculative frameworks would have lower return. A later concrete defect or fully specified authorized consumer can reopen implementation without repeating this audit.

The existing [continuation prompt](../../prompts/foundation-expansion-continuation.md) and [completed plan](../../plans/completed/gameplay-expansion-2026-12-02.md) provide the exact next action. Master #6 retains final live integration and remaining issue state. No background execution or asynchronous continuation is promised.
