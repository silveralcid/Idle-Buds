# F45: queue saved finite production setups

Date: December 3, 2026, America/New_York. Raw receipts use UTC. [F45 #153](https://github.com/silveralcid/Idle-Buds/issues/153) and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final publication and integration identities. This separately selected conditional connection follows F44; it does not reopen the completed original production program or select broader multi-worker chain execution.

## Source and delivered behavior

Actual integration base: `6c8595d8c535539b024622c1a98b1dcc5c84bd90`, the F44 merge through [PR #154](https://github.com/silveralcid/Idle-Buds/pull/154). Branch: `prod/f45-queue-saved-setups`. Development began from the frozen F44 candidate; root normally merged actual main before application acceptance. Qualified clean source: **`7d3fc960f44b8644c629752ebb5bb0e59b95e796`**, tree **`1e873750f4730eb281b4f50a791629aae1577416`**. Live main was fetched again after acceptance and remained at the integration base with no competing PR open.

`Queue setup` appends every saved finite entry after the existing tail of one to four explicitly mapped distinct owned workers. Every worker must have legal finite current work, and its existing tail plus all saved orders must fit the existing five waiting slots. A six-order saved entry therefore refuses even when the waiting tail is empty. Orders/counts/maker intent are not truncated, split or coalesced. Tender cross-skill/finite-battle-prefix behavior, Bud assigned-skill restrictions and ordinary eligibility remain unchanged.

The new authenticated `queueProductionSetup` command validates the source/mapping and rehearses all orders for all workers on one private candidate using `queueActivity`. Only selected queue arrays are committed after the entire setup passes. Late-order/final-worker rejection cannot mutate an earlier live queue, including through direct mutating dispatch. Current partial cycles, timing, remaining counts, pause/holds, inventory, earned pending output, unselected work and saved intent stay outside the mutation after normal command-time reconciliation.

The bounded confirmation binds the saved slot/source, ordered explicit mappings, and configured current orders/tails. It excludes ordinary elapsed progress. A source edit, mapping change, queue edit or advancement requires renewed confirmation; ordinary progress alone remains valid. The local dialog keeps reviewed source/work fixed across polling. Mapping edits require explicit refresh even when changed back. Refresh retains chosen mappings by stored source-worker identity across reorder/removal; newly added entries remain unmapped until explicitly chosen. Retired stored workers can be remapped safely.

Review, mapping, refresh and cancel issue no gameplay commands. Current work, existing tails, exact additions and five-slot usage are visible per entry. Existing replacement application remains separate. Workers execute independently and may compete for shared materials; ordinary material/reserve/storage waits remain. Queueing does not reserve stock, start idle work, resume a pause or coordinate completion order. Visible Cancel remains available after lost response delivery so the existing same-ID Retry can recover the committed receipt without another append.

Primary runtime paths: `src/game/production-setups.ts`, `src/ui/production-setups.tsx`, shared command types/validation/dispatch and `tools/mcp-schemas.ts`. Existing setup validation/mapping, F44's canonical intent snapshot, ordinary `queueActivity`, material previews, transactions and receipts are reused. No scheduler, saved field, migration, dependency, content or balance change.

## Fresh qualification

Root was the sole integration writer and serialized all database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`. Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. The [F43 receipt](production-batch-plans-f43-2026-12-03.md#environment-failure-and-review) records the integrity-verified browser fallback after standard installation was unavailable. Browser runs used the existing launch arguments and separate desktop 1280×800 / narrow 390×844 servers and databases. No external player database was used.

All application results below ran on clean `7d3fc960`, without intervening source changes. The registered receipt records the same clean head/tree before and after. No F45 application/test correction or failed F45 acceptance run was required.

| Check | Actual result | Boundary |
| --- | --- | --- |
| Affected unit / real PostgreSQL / server / MCP suites | **151/151 passed**, 14 files, 69.89 seconds | New setup append plus existing plan append, setup/plan authoring/application, queue, HTTP and MCP contracts |
| Actual browser acceptance | **54/54 passed**, 27 desktop + 27 narrow, seven files per project | Four new scenarios per viewport plus affected plan append, setup, authoring, plan reuse, saved plans and ordinary queues; zero skips/retries/failures |
| Registered lint / typecheck / production build | **PASS** | Existing Vite bundle-size advisory remains |
| Default Lab smoke | **PASS: 4 cases / 34 assertions** | Production recovery, inventory recovery, activity replacement and offline return; synthetic evidence |
| Content validation | **PASS**, zero errors/warnings | Existing catalog references, values and material/prerequisite graphs |

Registered selection `20261203T135653Z-0be802f8` ran 13:56:53–13:57:04 UTC. All five selected slots passed; this is an affected selection, not a new full-gate pass. Final repository helpers passed **79/79**; documentation routes/links, strict budgets and `git diff --check` also passed. Their ignored logs are `f45-helpers.log`, `f45-docs.log` and `f45-budget.json` under `.repo-local/verification/`.

New acceptance files: `tests/unit/queued-production-setups.test.ts`, `tests/integration/queued-production-setups.test.ts`, `tests/e2e/queued-production-setups.spec.ts`. Independently specified literal queues establish manual-command equivalence. Tests cover genuine running/paused/reserve-held work, one/four-worker bounds, ownership/retired remapping, capacity/eligibility, stale configured intent versus elapsed-only changes, direct-dispatch late failure and shared-input online/offline execution and recovery. Real PostgreSQL covers persistence/restart, account isolation, concurrent duplicate receipts, distinct-ID competing confirmations with one winner, rejection receipts and last-worker completion/advancement during reconciliation.

Browser scenarios exercise read-only remapping/review/cancel and whole-setup success; reordered/new source-entry identity without silent remapping; a real competing tail command causing authoritative refusal followed by explicit refresh; and a real request committed through `route.fetch()` before response delivery is aborted, followed by visible Cancel and exact same-ID/payload Retry with one append per queue. Existing affected flows pass alongside them.

Independent reviewers inspected the actual implementation/tests, reconciled merge, raw logs/receipt and captured desktop/narrow screens with no remaining substantive finding. Root also inspected the source diff and captured reviews. Long dialog screenshots show individual scroll positions; interaction assertions establish reachable refresh/cancel/retry, and tested layouts assert no horizontal overflow. Screenshots and automation do not establish physical-device or human gameplay acceptance.

## Commands and raw evidence

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/queued-production-setups.test.ts tests/unit/queued-production-plans.test.ts tests/unit/production-setups.test.ts tests/unit/production-plans.test.ts tests/unit/production-authoring.test.ts tests/unit/queue.test.ts tests/integration/queued-production-setups.test.ts tests/integration/queued-production-plans.test.ts tests/integration/production-setups.test.ts tests/integration/production-plans.test.ts tests/integration/production-authoring.test.ts tests/integration/server.test.ts tests/integration/lab-mcp.test.ts tests/tools/mcp.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs browser queued-production-setups.spec.ts queued-production-plans.spec.ts production-setups.spec.ts production-authoring.spec.ts production-plan-reuse.spec.ts production-plans.spec.ts queue.spec.ts
VITEST_MAX_WORKERS=1 python tools/repo.py verify run --name lint --name typecheck --name build --name lab --name content --execute
```

Browser/registered commands supplied the verified executable through `PLAYWRIGHT_EXECUTABLE_PATH`. Ignored logs are `.repo-local/verification/f45-focused-unit-database-mcp.log`, `f45-browser-affected.log` and `f45-registered-affected.log`. The native registered logs/receipt are under `.repo-local/runs/20261203T135653Z-0be802f8/`. Screenshots/results are under `.repo-local/playwright-results/`. These are local artifacts, not public downloadable evidence.

| Evidence | SHA-256 |
| --- | --- |
| Focused unit/PostgreSQL/server/MCP log | `4aaeec4bb77210a7e3ac0d39f2f4af8907076d52fd3e22cbdde73b9d9ca931f0` |
| Affected browser log | `4132f471e4dbf57facf1e4c819f54b8b7787cb541b44578a1e9c67a90fe6031a` |
| Registered receipt | `5ba4ead77cea3bbc9cfe05689187eb487c675a8f7d21fcee64e0138b99983839` |

Final changes after the qualified source are documentation only. Publication requires the final local tree to equal the connector-created tree, then a fetched whole-tree comparison, exact PR head/base verification and merged-tree confirmation. #153/#6 record those final identities without requiring a self-referential commit in this receipt.

## Compatibility, remaining acceptance and continuation

Save schema 4 and battle rules 2 remain. Already appended ordinary orders need no migration and remain compatible if the new entrypoint is normally reverted. This action preserves current cycles; the separate existing replacement action retains its normal explicit unfinished-cycle consequences.

The latest broader run remains F44 `20261203T132425Z-5f69e2f1`: **843 automated and 213 ordinary browser passes, two LAN prerequisite failures and one desktop pin-test readiness failure; overall FAIL_OR_BLOCKED**. The pin race was reproduced on unchanged main and corrected only in the test, followed by six passing pinned-objectives browser cases. The [F44 receipt](queued-production-plans-f44-2026-12-03.md) preserves exact sources and failures. F45's overlapping focused results are not added to an invented all-green full-run total.

LAN was not rerun for F45 after F44's actual two-case `uv_interface_addresses` failure. [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open; no interface fabrication, LAN skip or assertion weakening occurred. Security audit, source-migration integrity and cold restore were not rerun for F45 because dependencies, migrations and saved shapes are unchanged; the affected real database persistence/restart boundary ran. Historical restore/security evidence remains source-bound. Physical phone/controller/home-LAN and human gameplay observations remain unexecuted.

The original selected four packets and F42–F45 have completed implementation and affected acceptance. Final F45 delivery is tracked in #153/#6. Broader adaptive targets #135 and multi-worker/gathering/adaptive chains #136 remain open with only their previously selected slices delivered; C05 #45 remains deferred. No further implementation packet is selected by this checkpoint. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) directs the next acceptance action to a genuinely capable authorized LAN host and preserves conditional future scope. No public deployment, paid infrastructure, Actions enablement or human acceptance is implied.
