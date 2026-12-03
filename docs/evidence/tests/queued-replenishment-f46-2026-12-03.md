# F46: queue fixed replenishment batches

Date: December 3, 2026, America/New_York. Raw registered receipts use UTC. [F46 #156](https://github.com/silveralcid/Idle-Buds/issues/156) and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6) own final publication and integration identities. This separately selected connection follows F45 and does not select adaptive target maintenance in #135.

## Source and delivered behavior

Integration base: **`135521cd3d88a042abf19cf0b1dbb258eafd2e4a`**, F45 through [PR #155](https://github.com/silveralcid/Idle-Buds/pull/155). Branch: `prod/f46-queued-replenishment`. Final application/browser candidate: **`5145555bd6ae45e41823f7c48c6adeeb0b8f7831`**, tree **`eaf21c235119a0e027ed29fdc1f596afc4dbe88f`**. The registered receipt records this source clean before and after execution. Unit/database qualification ran on `bc790a0d8bb05f96e5f6e545b238f528b0c0e4c6`; the only subsequent pre-acceptance change isolates one new browser fixture's store supply. Runtime, unit, database, tool and dependency files are byte-identical across those candidates.

The existing replenishment editor now offers explicit **Queue batch after current work**, with **Replace current work** retaining its default separate meaning. A positive confirmed batch appends exactly one ordinary finite craft order after the selected worker's existing tail. No saved-plan slot is needed. Current work must be finite and assigned, and the addition must fit the existing five waiting slots. Ordinary worker aptitude, commitments, prerequisites, Bud assigned-skill restrictions and Tender rules continue to apply.

`queueReplenishment` reuses the unchanged F39A calculation: physical inventory plus already-awarded pending target output across lanes, counted once. Escrow, other accounts, equipment and all unearned current/tail output stay excluded. After normal reconciliation, positive changes to the calculated cycles or configured current/tail require fresh confirmation. A valid request whose authoritative target is already satisfied keeps work with an informative no-op, including when an earlier positive review becomes satisfied in flight. Malformed fields and unavailable workers still reject.

Admission runs on a private candidate using ordinary `queueActivity`; only the selected queue is committed after success. Current partial time, deadlines, remaining count, pause/reserve holds, inventory, pending output, unselected work and all saved plans/setups remain outside the append mutation after elapsed reconciliation. Queueing neither starts idle work nor resumes paused work. Later spending/acquisition leaves the appended cycles fixed. Earlier work can consume inputs or produce target stock, so ordinary material/reserve/storage waits remain and no future balance is promised.

Review captures placement, worker, exact batch and configured work; explicit edits invalidate confirmation while polling preserves the reviewed snapshot. Material inspection, truthful queue-mode worker comparison, preview, refresh and cancel issue no gameplay commands. Main Cancel remains locally reachable after a lost response so the existing same-ID Retry can recover a committed receipt without another append. Separate F43 saving is unchanged.

Primary runtime paths: `src/game/production-replenishment.ts`, `src/ui/production-replenishment.tsx`, localized queue mode in `src/ui/worker-model.ts` and `src/ui/worker-comparison.tsx`, the receipt-notice predicate in `src/ui/api.ts`, shared command types/validation/dispatch and `tools/mcp-schemas.ts`. Existing arithmetic, bounded intent snapshots, queue rules, transactions and receipts are reused. No scheduler, saved field, migration, dependency, content or balance change.

## Fresh qualification

Root serialized all database/browser/fixed-port wrappers with `VITEST_MAX_WORKERS=1`. Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Desktop 1280×800 and narrow 390×844 used separate servers/databases and one worker per project. No external player database was used.

| Check | Actual result | Boundary |
| --- | --- | --- |
| Affected unit / PostgreSQL / server / MCP | **137/137 passed**, 12 files, 58.80 seconds | New queued batches plus existing replenishment, queue, workers, plans, HTTP and MCP |
| Actual browser acceptance | **54/54 passed**, 27 desktop + 27 narrow | Six new flows per viewport plus existing replacement, saved batches, ordinary queue, worker comparison and chain flows; no skips/retries |
| Registered lint / typecheck / production build | **PASS** | Existing Vite bundle-size advisory remains |
| Default Lab smoke | **PASS: 4 cases / 34 assertions** | Synthetic production, inventory, replacement and offline-return recovery |
| Content validation | **PASS**, zero errors/warnings | Existing catalog and material/prerequisite graphs |

Registered selection **`20261203T144420Z-a992ec9d`** ran 14:44:20–14:44:30 UTC, all five selected slots passing. This affected selection does not replace the broader gate below. Final repository helpers passed **79/79**; documentation routes/links, strict budgets and `git diff --check` passed. Their ignored logs are `f46-helpers.log`, `f46-docs.log` and `f46-budget.json` under `.repo-local/verification/`.

New files: `tests/unit/queued-replenishment.test.ts`, `tests/integration/queued-replenishment.test.ts`, `tests/e2e/queued-replenishment.spec.ts`. Literal two-held-to-five-desired fixtures require exactly three appended cycles and match manual queueing. Tests cover genuine partial/paused/reserve-held work, pending/full storage, all three plan/setup slots, direct mutating-dispatch rejection, ownership/skill/capacity limits, stale stock/work, current/tail future-output exclusion, fixed later execution and partitioned/offline recovery. Real PostgreSQL exercises authenticated isolation, restart/persistence, concurrent duplicate and competing requests, rejected receipts, escrow and pending transfer. Browser tests perform real configuration, comparisons, cancel, explicit confirmation, local and server stale rejection, already/in-flight satisfied no-op notices, and actual committed-response loss followed by visible Cancel and exact same-ID Retry.

## Observed failures and corrections

The first focused run on `638dce136c35dfc2e7eb31819d67d38c2803e8b3` passed 135/137. Two new unit cases incorrectly expected the direct rule helper's message at the public strict-validation boundary. Commit `bc790a0` distinguishes exact public and direct errors at all four affected assertions, retaining unchanged-state checks on both paths. The same 137 tests then passed. No runtime change was required.

The first browser selection on `bc790a0` passed 52/54. Both failures occurred in the new in-flight stock-satisfaction fixture: previous cases had consumed the world's six initial Capture Kits, so the competing real `store.buy` refused before the queued request resumed. Commit `5145555` resets only that item’s row in the already guarded disposable fixture setup, restoring canonical default supply. The actual purchase, no-op race and preservation assertions remain. The same 54-case selection then passed. Original failure logs and screenshots are preserved; no production rule or assertion was weakened.

Independent review covered actual core/UI/tests, both reproduced fixture corrections and source-matched results. Six desktop/narrow review/refusal/retry screenshots had no concrete visual defect; they show scroll positions rather than an entire long dialog. Actual Cancel→Retry interactions and no-horizontal-overflow assertions establish the exercised reachability separately. These observations do not establish physical-device or human gameplay acceptance.

## Commands and raw evidence

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/queued-replenishment.test.ts tests/unit/production-replenishment.test.ts tests/unit/queue.test.ts tests/unit/worker-model.test.ts tests/unit/queued-production-plans.test.ts tests/unit/production-plans.test.ts tests/integration/queued-replenishment.test.ts tests/integration/production-replenishment.test.ts tests/integration/queued-production-plans.test.ts tests/integration/server.test.ts tests/integration/lab-mcp.test.ts tests/tools/mcp.test.ts
VITEST_MAX_WORKERS=1 node tools/test.mjs browser queued-replenishment.spec.ts production-replenishment.spec.ts production-replenishment-plans.spec.ts worker-comparison.spec.ts queue.spec.ts production-chains.spec.ts
VITEST_MAX_WORKERS=1 python tools/repo.py verify run --name lint --name typecheck --name build --name lab --name content --execute
```

Browser/registered commands supplied Chromium through `PLAYWRIGHT_EXECUTABLE_PATH`. Ignored final logs are `.repo-local/verification/f46-focused-unit-database-mcp-final.log`, `f46-browser-affected-final.log` and `f46-registered-affected.log`; initial failed logs use the corresponding names without `-final`. Registered logs/receipt are under `.repo-local/runs/20261203T144420Z-a992ec9d/`. Initial browser artifacts remain in `.repo-local/playwright-results-f46-initial/`; final artifacts are in `.repo-local/playwright-results/`. These are local artifacts, not public downloads.

| Evidence | SHA-256 |
| --- | --- |
| Final focused unit/PostgreSQL/server/MCP log | `8edada9d5875851572b4e66f4ba953e3a14da47e5df86555339c238bec44bd7a` |
| Final affected browser log | `1e344851eaa65bb73fafa2f5c09974d14bb9811cef72e441c2b79386d78f39a0` |
| Registered receipt | `486200e2e9e962955dd31f51bf8ba6b7142dcf34d74951eaaeedbe00fced10c8` |
| Initial failed focused log | `a9ecb2f6071a9b3324d5234e549e11b37433074e5faf16ab439f22fc99d8cbd0` |
| Initial failed browser log | `295433871ff5c3ec0e0f974cbb2d854cbbcfc1a5cc89a0945f5b9db54a8a0fd5` |

Changes after `5145555` are documentation only. Publication requires exact local/connector/fetched/merged tree comparisons and a fresh expected PR head/base check. #156/#6 record final identities without a self-referential source commit in this receipt.

## Compatibility and remaining work

Save schema 4 and battle rules 2 remain unchanged. Appended orders use existing shapes and stay compatible if this entrypoint is normally reverted. Existing replacement retains its explicit unfinished-cycle consequences.

The latest broader gate remains F44 `20261203T132425Z-5f69e2f1`: **843 automated and 213 ordinary browser passes, two LAN prerequisite failures and one separately corrected desktop pin-readiness failure; overall FAIL_OR_BLOCKED**. The [F44 receipt](queued-production-plans-f44-2026-12-03.md) records source-bound failure and six passing pin follow-ups. F46's overlapping focused results are not added into a fictional full-suite total.

The fresh genuine-interface probe still raises `uv_interface_addresses`; [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains open. LAN, security audit, source-migration integrity and cold restore were not rerun for F46: the network prerequisite remains unavailable, and dependencies/migrations/saved shapes are unchanged. Real database persistence/restart ran. Physical phone/controller/home-LAN and human gameplay observations remain unexecuted. No deployment, paid infrastructure or Actions enablement occurred.

[F47 #157](https://github.com/silveralcid/Idle-Buds/issues/157) is the next separately selected connection: directly append a compiled current-stock single-worker chain. Its branch must reconcile actual merged F46 before its own acceptance. Broader adaptive targets #135 and multi-worker/gathering/adaptive chains #136 stay open; C05 #45 stays deferred. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) owns the exact next action; no further packet is selected.
