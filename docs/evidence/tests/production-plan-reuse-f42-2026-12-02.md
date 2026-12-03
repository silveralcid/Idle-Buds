# F42: reuse individual plans in setup drafts

Date: December 2, 2026, America/New_York. Executed logs use December 3 UTC where noted. Scope and acceptance: [F42 #147](https://github.com/silveralcid/Idle-Buds/issues/147), under the later `CONTINUE` and the existing conditional small-capability rule. [Master #6](https://github.com/silveralcid/Idle-Buds/issues/6) owns live publication and integration identity. This is a separate follow-up to the completed four-packet production program.

## Source and delivered behavior

Starting main: `9d154ed790b6cd57fecb95bbaf1b2338e15015ae`. Branch: `prod/f42-plan-to-setup`. No open PR or existing F42 issue was found at reconciliation. Live main was fetched again during acceptance and remained unchanged.

The runtime change is confined to `src/ui/production-setups.tsx`. While creating or editing a setup, a player can inspect one of three saved individual plans and copy its orders into one chosen entry. The entry keeps its explicit worker mapping; other entries and the source plan remain unchanged. Quantities, sequence, maker intent and valid standalone continuous orders copy exactly. The existing editor can then reorder or edit them before saving and separately applying the setup.

Source review captures a bounded snapshot. A source change or deletion before copying requires an explicit refresh. Once copied, the local draft is detached from subsequent source changes and polling. Changing a worker mapping or removing an entry clears pending source review, preventing it from moving to a different entry. Copy, inspection and cancel send no gameplay command. Existing setup saving retains its selected-slot conflict check and existing application retains authoritative whole-setup preflight.

Reuse: `authorProductionPlanReason`, `productionIntentSnapshot`, existing plan/order/setup shapes, `structuredClone`, native controls, the local setup draft, existing material/worker previews and F41 save/application paths. No new command, save field, dependency, SQL migration, scheduler, balance or content. Three plan/setup slots, one to four workers and one to six orders per worker remain unchanged. Invalid/retired or unrepresentable intent cannot be copied; known locked content can be saved as future intent without becoming applicable.

## Exact verification sources

| Source | Checks and relationship |
| --- | --- |
| `911f430387b3849318ec4c80289a7ecad5647fd7`, tree `2065bb723851426bb64ace940a3bff4fcfcf5fb1` | Runtime implementation and initial tests; affected unit/real PostgreSQL run |
| `d0671e24a3688ae53e6d741100573a1a99dd01b3`, tree `b024c94ab84e3c4785985ecaf2ef58042378c9c0` | Test-only entry-removal sensitivity correction; first browser run and registered lint/typecheck/build |
| `ee7d5900a572a60ec908be6ef1e29cbf3a6e0af8`, tree `224c63f37743519ce7ac7c5f7571664a4fd744d1` | Test-only locked-recipe fixture/assertion correction; final 26-case browser run and registered lint/typecheck |

All `src/`, `server/` and `tools/` files compare identical across those three snapshots. The final browser and static runs began and ended with the last source clean. Subsequent edits are documentation only. Publication uses the authorized GitHub connector: assert its constructed tree equals the reviewed local tree, fetch and compare the published branch, then verify expected PR head/base before normal integration. The issue/master retain the actual published head, PR, merge commit and final tree rather than embedding a self-referential commit ID here.

## Fresh checks

Environment: Node 24.22.3, npm 11.19.1, Vitest 5.1.2, real disposable PostgreSQL 18.7, Playwright 1.65.1 and task-local Chromium 158. Desktop 1280×800; narrow 390×844. `VITEST_MAX_WORKERS=1`; browser/database/fixed-port wrappers serialized. No owner production data or deployed service was used.

| Check | Observed result | What it establishes |
| --- | --- | --- |
| Existing authoring/plans/setups unit and real PostgreSQL tests | **PASS: 58/58, six files**, 18.31 seconds | Structural validity, slot conflicts, persistence, account isolation, retry/idempotency, application atomicity and preservation of reconciled work |
| Final affected browser run | **PASS: 26/26**, 13 desktop + 13 narrow, zero skips | Four new copy scenarios plus existing authoring/setup flows through the real UI, authenticated commands and PostgreSQL |
| Registered lint, typecheck, build | **PASS**, run `20261203T023802Z-5a6d689f` | Selected static checks on clean `d0671e2`; existing Vite chunk-size advisory remains |
| Registered lint/typecheck after the final test-only correction | **PASS**, run `20261203T024243Z-78fc2b5d` | Clean `ee7d590`, unchanged before/after; this selected PASS is not a full-gate result |
| Repository helpers, documentation and diff checks | **PASS: 79/79 helper tests**, links/routes, strict budgets and `git diff --check` | Documentation/helper contracts only; no additional gameplay claim |
| Screenshot inspection | No observed layout defect at captured positions | Desktop/narrow controls, copied-order editing/worker comparison, source conflict and narrow locked-application refusal; no horizontal overflow in exercised flows |

Unit/database command:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/production-authoring.test.ts tests/unit/production-plans.test.ts tests/unit/production-setups.test.ts tests/integration/production-authoring.test.ts tests/integration/production-plans.test.ts tests/integration/production-setups.test.ts
```

Browser command, with the verified existing Chromium supplied through `PLAYWRIGHT_EXECUTABLE_PATH`:

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs browser production-plan-reuse.spec.ts production-authoring.spec.ts production-setups.spec.ts
```

The new browser fixtures compare against literal expected queues and persisted state. They exercise six finite orders with counts and maker flags, valid continuous gathering, distinct copied plans, unchanged third entries, source changes/deletion, invalid/retired/empty sources, explicit worker mappings, known locked preparation, target-slot conflict, full-storage pending output, cancel, save/reload and separate application. Request listeners assert zero UI command POSTs before explicit save. Competing edits use real authenticated commands from a second writer. Existing PostgreSQL tests cover the reused authoritative boundaries; no duplicate clone-only unit suite was added.

## Failures and independent review

The first browser run on `d0671e2` passed **24/26**. Both viewports failed the same new test because it expected the requirement label `Win a Hollowtide patrol` in application preflight, which correctly returned the canonical command refusal `Discover this recipe before crafting it.` The fixture also retained prior Hollowtide wins while deleting the discovery. No product change was required.

The correction sets Hollowtide wins to zero and total wins to 20, consistent with its ten Earth and ten Glassreach wins, and independently asserts Crafting level 25 met plus the patrol requirement not met in the material preview. Setup/application must still show the exact discovery refusal; saving remains enabled and application disabled. The full affected 26-case browser run then passed. The failure is retained here and in the initial raw log, not hidden by retries.

Independent review identified a pre-execution React entry-identity risk: removing an entry could transfer its pending source review to a surviving unmapped entry. Resetting review state on removal/mapping change fixes that bounded local-state issue. The regression now reviews entry two, removes that same entry and verifies the shifted third entry has no inherited review. Review found no remaining concrete defect in the actual runtime/test diff. No baseline mutation run was performed; sensitivity is supported by explicit assertions and code-path inspection.

## Artifacts and limitations

Ignored raw evidence is under `.repo-local/verification/`: `f42-unit-database.log`, `f42-browser.log` (first failure), `f42-browser-corrected.log`, `f42-registered-static.log` and `f42-final-test-static.log`. Initial browser traces/screenshots were preserved in `f42-first-browser-results/`; corrected screenshots are under `.repo-local/playwright-results/`. These paths are local artifacts, not public downloadable evidence.

| Log | SHA-256 |
| --- | --- |
| Unit/database | `4fffa2f2fbd27f7659353e050f7df63eb7f695809f9b70f2cfcafa33a49ba119` |
| Initial browser | `2f3048734317db9fa031311405f6af199031b506c00013b674f9e6b6720a1947` |
| Corrected browser | `81308983e931dd8e1cf5d11e6912c741a289ce26b9448908a7ff0d69454601c4` |

Save schema 4 and battle rules 2 are unchanged. Saving may perform ordinary elapsed-time reconciliation through the existing command path; copying itself does not replace work, consume stock, reset cycles or alter pending output. Copied intent is fixed and detached, not a linked source, reservation, adaptive target or dependency coordinator. Later application still checks current eligibility and uses normal replacement semantics.

The renewed interface probe still failed `uv_interface_addresses`. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains **BLOCKED** in this host; its tests were not rerun, skipped through a flag, weakened or satisfied with invented interfaces. Full Vitest/browser sweep, full registered gate, Lab, dependency audit, content validation and cold restore were **NOT RUN for F42**: only an existing UI entrypoint changed, with no game/server/tool/dependency contracts changed. Their prior [817 automated / 184 ordinary browser, Lab and restore results](production-capabilities-2026-12-02.md) remain historical and source-bound. The previously recorded combined gate remains **FAIL_OR_BLOCKED**, not superseded by these targeted passes.

Physical-device and human gameplay acceptance remain unexecuted. Broader adaptive replenishment [#135](https://github.com/silveralcid/Idle-Buds/issues/135), broader chains [#136](https://github.com/silveralcid/Idle-Buds/issues/136) and deferred C05 [#45](https://github.com/silveralcid/Idle-Buds/issues/45) retain their existing status. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) names the next concrete acceptance action.

## December 3 checkpoint reconciliation

The owner's later request was to continue through all checkpoints. Live GitHub and a fresh clone both confirmed main `c7731773f2139c37f25ac41d23c71071962031ca`, tree `e26c5cf1ee50234ba323bfaddfcf2384e7e9020a`, with F42 merged through [#148](https://github.com/silveralcid/Idle-Buds/pull/148) and #147 closed. No PR was open. Open issues were #6, #45, #120, #135 and #136. Independent review of their bodies and relevant comments found no later policy selection for adaptive targets or broader chains. All five selected production capabilities are complete; no selected implementation packet was left pending.

The previous local checkout and verification installation were absent. A fresh clone restored the canonical source without modifying runtime code. Read-only prerequisite probes at **2026-12-03 12:13:44 UTC** observed:

| Prerequisite | Actual observation |
| --- | --- |
| Node / npm | `v24.22.3` / `11.19.1`, both version commands exited 0 |
| `node:os.networkInterfaces()` | Exit 1, `ERR_SYSTEM_ERROR` with `uv_interface_addresses returned Unknown system error 1` |
| Visible network devices | `/proc/net/dev` listed only `lo`; no genuine private IPv4 interface was available for the existing LAN preflight |
| Browser | `/usr/bin/chromium --version` exited 127 because `/usr/lib/chromium/chromium` was missing; the previously qualified task-local Chromium path was also absent |
| Application dependencies | No `node_modules` directory in the restored checkout |

Raw probe data is in ignored `.repo-local/verification/checkpoint-environment-2026-12-03.json`. The browser and dependency observations describe this session only. No installer repair loop, replacement interface, skip flag, runtime change, owner database access or public service was introduced. The LAN suite was **NOT RUN**, with its prerequisite **BLOCKED**; no new unit/database/browser/Lab/restore pass is claimed. Earlier acceptance in this receipt remains valid only for its recorded source/environment. The historical full registered gate remains **FAIL_OR_BLOCKED**.

The executable repository checkpoint was documentation reconciliation: record F42's actual merge in the existing continuation and update #120's pre-F42 source checkpoint. This documentation-only work preserves all gameplay code, tests, policies and historical failures. The next actual LAN acceptance must use the unchanged desktop/narrow tests on an authorized capable host. Physical-device and human comprehension/enjoyment observations remain **NOT YET OBSERVED** in the existing packet. Broader #135/#136 behavior still needs a bounded policy selection; C05 remains deferred. These outstanding requirements are not completed by marking every issue closed.

Fresh documentation verification passed: **79/79 repository helper tests**, common links/routes, strict documentation budgets and `git diff --check`. Independent review checked the actual two-file diff against live PR metadata and the raw environment receipt, with no substantive finding. These checks establish documentation/helper contracts only. Logs are ignored `.repo-local/verification/checkpoint-helpers.log`, `checkpoint-docs.log` and `checkpoint-budget.json`; #6 owns the published head, PR and resulting documentation merge.
