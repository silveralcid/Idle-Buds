# F47: queue compiled single-worker crafting chains

Date: December 3, 2026, America/New_York. Raw registered receipts use UTC. [F47 #157](https://github.com/silveralcid/Idle-Buds/issues/157) and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final publication and integration identities. This separately selected connection follows F46 and retains F40A's bounded, fixed single-worker execution.

## Source and delivered behavior

Actual integration base: **`13fc7414448a967ced95749e50d4869d01148ede`**, F46 through [PR #158](https://github.com/silveralcid/Idle-Buds/pull/158). Branch: `prod/f47-queued-chains`. Development began from frozen F46 implementation `074f4a4`; root normally merged actual F46 main before application acceptance. Clean affected-tested source: **`2f95874bb91479bc2ee785883718cb0756f216e1`**, tree **`1e0c906c11287b6cada2ae039f9ef5f4ce340f19`**. Combined-gate source: **`1fd6b71af54c77733786af62c8c940861c2dffb0`**, tree **`d71de7ed69839f18cba22bc97f695fb47f1cc970`**. The change between these heads removes a stale active F46 plan restored by merge and updates documentation; application, tests, tools and dependencies are byte-identical.

The crafting-chain dialog now offers explicit **Queue chain after current work**, preserving default separate replacement and separate saving. It appends the entire compiled finite sequence after one explicitly selected worker's existing tail without using a saved slot. Every order must pass ordinary admission on one private candidate, and all additions plus the existing tail must fit five waiting slots. A valid six-order replacement chain therefore refuses queueing; no truncation, coalescing or larger limit is introduced.

F40A's compiler and shared material accountant are unchanged. Compilation uses current physical inventory, already-held leaf materials, explicit alternatives, topological dependency order, output rounding and existing input floors. Pending output, escrow, future drops and unearned prefix output are not assumed. Prefix consumption is not forecast or reserved. A preceding order can spend a shown ingredient before the fixed chain reaches the front, causing ordinary blocking; the UI explains that limitation rather than promising future supplies or replanning.

The new authenticated `queueProductionChain` command recompiles against reconciled authoritative state and compares exact orders/counts plus configured current work/tail. Ordinary elapsed progress alone is excluded from the confirmation. After complete private admission, only the selected queue is committed. Current partial cycles, deadlines, remaining counts, pause/reserve holds, inventory, pending output, unselected workers and saved intent stay outside the append mutation after normal reconciliation. Existing Tender cross-skill and Bud assigned-skill/aptitude/commitment restrictions remain.

Queue review separates kept current work, existing tail, exact compiled additions, five-slot usage and captured stock assumptions. Local placement, worker, final quantity and alternative edits invalidate review. Polling preserves the captured review; a failed confirmation requires an explicit new preview. Preview, comparison, material inspection and cancel issue no commands. Cancel remains locally reachable after lost response delivery, exposing the existing same-ID Retry without another append. Saving compiled orders remains a separate action through F41, retaining ordinary fixed intent.

Primary paths: `src/game/production-chains.ts`, the narrow export of existing private queue rehearsal in `src/game/production-plans.ts`, `src/ui/production-chains.tsx`, shared command types/validation/dispatch and `tools/mcp-schemas.ts`. F46's queue-aware worker comparison is reused. No scheduler, saved shape, dependency, migration, catalog or balance change.

## Fresh qualification

Root serialized database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`. Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Desktop 1280×800 and narrow 390×844 used separate local servers/databases with one worker per project. No external player database was used.

| Check | Actual result | Boundary |
| --- | --- | --- |
| Affected unit / PostgreSQL / server / MCP | **162/162 passed**, 14 files, 67.00 seconds | New chain append plus existing chains, reserves, plan/batch append, queue, HTTP and MCP |
| Affected browser acceptance | **60/60 passed**, 30 desktop + 30 narrow | Six new flows per viewport plus existing chain replacement/saving, plan/setup/batch append and reserve flows; no skips/retries |
| Full automated suite | **898/898 passed**, 83 files, 372.37 seconds | Entire registered Vitest selection, including real database and tool suites |
| Full ordinary browser suite | **246/246 passed**, 123 desktop + 123 narrow | Every ordinary browser case, including all six corrected pinned-objective cases |
| LAN browser cases | **2 failed**, one per viewport | Genuine interface enumeration fails before LAN gameplay assertions |
| Registered lint / typecheck / production build | **PASS** | Existing nonfatal Vite bundle-size advisory remains |
| Default Lab smoke | **PASS: 4 cases / 34 assertions** | Synthetic production, inventory, replacement and offline-return recovery |
| Content validation | **PASS**, zero errors/warnings | Catalog references, values and material/prerequisite graphs |

Registered combined run **`20261203T145330Z-31cefa7e`** ran 14:53:30–15:10:00 UTC on clean `1fd6b71` before and after. The test slot completed in 977.993 seconds, below its 1,200-second limit, and exited 1 because of the two LAN failures. The other five selected slots passed. **Overall remains FAIL_OR_BLOCKED.** No cases were skipped or retried, no interface was fabricated and no assertion was weakened. Affected and full totals overlap and must not be added together. Repository helpers passed **79/79** in 5.179 seconds; final documentation routes/links, strict budgets and `git diff --check` passed. Their ignored logs are `f47-helpers.log`, `f47-docs.log` and `f47-budget.json` under `.repo-local/verification/`.

New tests are `tests/unit/queued-chains.test.ts`, `tests/integration/queued-chains.test.ts` and `tests/e2e/queued-chains.spec.ts`. Independent literal queues require one additional compound then two tuners when one compound is held. A Beaconorb with both aptitudes accepts the first Synthesis order, then rejects the final Crafting order on its existing assigned-skill restriction; both direct mutating dispatch and real HTTP prove no partial live append. A literal six-order Tide Kit chain is valid for replacement but exceeds five waiting slots. Zero held compound with floor two and one downstream tuner requires three synthesis cycles; a synthetic two-output recipe independently verifies rounding.

The prefix-consumption fixture holds one compound and compiles a tuner-only chain. A preceding Prism Kit spends that compound, so the queued tuner blocks without inserting or replanning intermediate work. Supplying a compound through actual marketplace trading recovers ordinary execution. Genuine partial/paused/reserve-held work, pending/full-storage recovery and manual/partitioned/offline equivalence are covered. PostgreSQL also exercises persistence/restart, account isolation, duplicate/concurrent and competing commands, rejection receipts and reconciliation. Browser flows cover placement, alternatives, kept/added work, truthful worker comparison, separate saving, six-order refusal, changed floor/stock/work, authoritative stale rejection and a real committed-response loss followed by visible Cancel and exact same-ID Retry.

## Review and observed corrections

Independent pre-execution test review corrected one malformed-alternative expectation: public strict validation returns `Invalid game command.`, while direct dispatch reaches the specific mismatched-output guard. Both state-unchanged assertions remain. The correction preceded F47 execution; both focused suites passed on their first run.

Normal reconciliation to actual F46 preserved reviewed F47 runtime/tests. Independent review found an obsolete active F46 plan had been restored beside its completed copy; the documentation-only correction removed it before the combined gate. The completed F46 plan and receipt remain authoritative. No runtime correction was required by affected acceptance.

Independent source/test/evidence review and six desktop/narrow queue-preview/refusal/retry screenshots found no remaining substantive issue. Screenshots show individual scroll positions; actual interaction tests establish the exercised lower-control and Retry reachability. Capacity refusal has behavioral assertions rather than a dedicated screenshot. No-horizontal-overflow assertions pass. Browser automation and synthetic experiments do not establish physical-device or human gameplay acceptance.

The two full-run failures are the unchanged LAN cases in `tests/e2e/lan.spec.ts`. Both throw `SystemError: uv_interface_addresses returned Unknown system error 1` from Node's `networkInterfaces()` while obtaining genuine LAN addresses, before gameplay assertions. This repeats the independently observed host prerequisite in [#120](https://github.com/silveralcid/Idle-Buds/issues/120). All 246 ordinary cases passed, including the six pin cases whose earlier readiness race was corrected in F44. No new F47 runtime or browser-fixture repair was required. The [historical F44 receipt](queued-production-plans-f44-2026-12-03.md) retains its original 843/213 results and three failures; later passes do not rewrite that run.

## Commands and raw evidence

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/queued-chains.test.ts tests/unit/production-chains.test.ts tests/unit/queued-production-plans.test.ts tests/unit/production-reserves.test.ts tests/unit/queue.test.ts tests/unit/queued-replenishment.test.ts tests/integration/queued-chains.test.ts tests/integration/production-chains.test.ts tests/integration/queued-production-plans.test.ts tests/integration/production-reserves.test.ts tests/integration/queued-replenishment.test.ts tests/integration/server.test.ts tests/integration/lab-mcp.test.ts tests/tools/mcp.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs browser queued-chains.spec.ts production-chains.spec.ts queued-production-plans.spec.ts queued-production-setups.spec.ts queued-replenishment.spec.ts production-reserves.spec.ts
VITEST_MAX_WORKERS=1 python tools/repo.py verify run --name lint --name typecheck --name test --name build --name lab --name content --execute
```

Browser/registered commands supplied the verified executable through `PLAYWRIGHT_EXECUTABLE_PATH`. Ignored logs are `.repo-local/verification/f47-focused-unit-database-mcp.log`, `f47-browser-affected.log` and `f47-registered-combined.log`. Registered logs/receipt are under `.repo-local/runs/20261203T145330Z-31cefa7e/`. Affected screenshots/results are preserved in `.repo-local/playwright-results-f47-focused/`; broader artifacts are in `.repo-local/playwright-results/`. These are local artifacts, not public downloads.

| Evidence | SHA-256 |
| --- | --- |
| Affected unit/PostgreSQL/server/MCP log | `409967885061f3f4bf42a804a1ac13c0e5b24d58ba8b6e0b5aa184c6b16dc54c` |
| Affected browser log | `05dac745eccc51c41dad8a645b9a7961c0c36e4edea164ca2293af3ae0917526` |
| Full automated/browser test-slot log | `f044713cce5062a92d964ec2c59df8deab0d25bd8fc56fb003b0237effef8aaf` |
| Registered combined receipt | `d69f357c381ab661fe2febbe9f02525c17b3c16a8e4d603017df0d4dd6fd7620` |

Final changes after combined qualification are documentation only. Publication requires exact local/connector/fetched/merged whole-tree comparisons and a fresh expected PR head/base check. #157/#6 record those final identities without a self-referential commit in this receipt.

## Compatibility and next action

Save schema 4 and battle rules 2 remain. Already appended ordinary orders stay compatible if the new entrypoint is normally reverted. Existing replacement keeps its explicit unfinished-cycle consequences; the new append preserves current work.

LAN #120 remains blocked by the genuine-interface prerequisite. On an independently authorized host where Node can enumerate a real private IPv4 interface, fetch actual main and run `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts`, using supported Chromium through `PLAYWRIGHT_EXECUTABLE_PATH` as needed. Record both viewport results on that source; do not repeat the entire suite or weaken the LAN requirement to manufacture a pass.

Physical phone/controller/home-LAN and human gameplay observations remain unexecuted under the existing [physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md). Security audit, source-migration integrity and cold restore were not rerun for this unchanged dependency/migration/save envelope; real PostgreSQL restart/persistence and the full registered application selection ran. The [earlier production receipt](production-capabilities-2026-12-02.md) preserves historical reserve/replay/restore evidence without implying a new execution.

All originally selected production capabilities and the separately selected F42–F47 connections have completed implementation and affected acceptance. Final delivery identities remain in their owning issues and [the canonical continuation](../../prompts/foundation-expansion-continuation.md). Broader adaptive targets #135 and multi-worker/gathering/adaptive chains #136 stay open; C05 #45 stays deferred. No further implementation packet is selected. No public deployment, paid infrastructure or Actions enablement occurred.
