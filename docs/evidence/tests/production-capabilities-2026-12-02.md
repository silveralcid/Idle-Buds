# Production capabilities continuation — integrated receipt

**Date:** December 2, 2026 in the owner's timezone (runs extended into December 3 UTC).
**Authority:** the later production continuation selected F41 → F39A → F40A → F38. These were new decisions, not policies retroactively attributed to the previous F28–F37 program.
**Starting main:** `6e1059613f4614e095faa7530fdce280155abb8d`.
**All four capabilities integrated:** `2569a4e66db0eaa860c612b10947e2ca533a4f72`.
**Final documentation merge:** recorded in [master #6](https://github.com/silveralcid/Idle-Buds/issues/6), whose live checkpoint supersedes this file's own parent. Documentation closeout changes no application, test, Lab or dependency source.

## Delivery and exact integration

| Packet | Issue and actual status | Branch / merged PR | Published head | Main after merge |
| --- | --- | --- | --- | --- |
| Independent saved plan/setup authoring | [#141](https://github.com/silveralcid/Idle-Buds/issues/141), created and completed | `prod/f41-saved-authoring`, [#142](https://github.com/silveralcid/Idle-Buds/pull/142) | `242ebdf88a1746527c4caecfabc2bd02b14e964d` | `876590bfb6f575b26fd14c5bec57ef8e218560e7` |
| Fixed replenishment batches | F39A delivered; broader [#135](https://github.com/silveralcid/Idle-Buds/issues/135) open | `prod/f39a-replenishment`, [#143](https://github.com/silveralcid/Idle-Buds/pull/143) | `233d32ccac2a9596d8862748ff13c6b54e5ddbdc` | `9342c7e4c36109189e045ac575a1109a375c726f` |
| Bounded single-worker crafting chains | F40A delivered; broader [#136](https://github.com/silveralcid/Idle-Buds/issues/136) open | `prod/f40a-crafting-chains`, [#144](https://github.com/silveralcid/Idle-Buds/pull/144) | `76e3c0db4e5b5530911dc65279578786b8e58ec2` | `b4f7995e6e93a5a7fbe1e4506bb476ff740be471` |
| Ordinary-craft reserve floors | [#134](https://github.com/silveralcid/Idle-Buds/issues/134), completed | `prod/f38-reserve-floors`, [#145](https://github.com/silveralcid/Idle-Buds/pull/145) | `235a40011d9d3201b5a45292c78aa9d6be81464c` | `2569a4e66db0eaa860c612b10947e2ca533a4f72` |

One integration writer reconciled each live base, reviewed independent lanes, published, fetched and compared the exact tree before merging. Ordinary push lacked GitHub credentials. The authorized connector created normal Git objects and branches; every remote tree was asserted equal to its reviewed local tree. No force push, rewritten history, protection bypass or Actions enablement occurred.

For the final feature merge, reviewed local head `8cb9ac200ebc4bdeb99165dce5e0fff25ef19fba`, published head `235a40011d9d3201b5a45292c78aa9d6be81464c` and merged main all have tree `396af3da8d914e1fb9fc3accffbb6845680cf859`. Independent read-only review confirmed the full-tree comparison and qualification binding.

## Player capabilities and reused foundations

- **Prepare saved intent while production runs.** Create/edit plans and setups, select definitions and explicit workers, change quantities, add/remove/reorder orders, and inspect materials/eligibility. Cancel and preview issue no gameplay commands. Saving and applying remain separate. A bounded canonical slot snapshot rejects stale overwrites, including across JSONB key reordering. Known locked content can be prepared while authoritative whole-plan/setup application still enforces current eligibility.
- **Calculate a fixed replenishment batch.** Select one fungible-output recipe, worker and desired stock. Count physical inventory plus awarded pending output once; exclude escrow, unearned output, equipment rolls and other accounts. Confirm exact finite cycles and replacement consequences. Authoritative recalculation requires refresh if the confirmed batch changes; already satisfied returns a visible no-op. Later stock changes neither extend nor shorten the applied batch.
- **Compile one worker's crafting chain.** Choose a finite root and any required recipe alternatives. Shared stock, intermediate rounding, repeated dependencies and actual topological order compile into at most six ordinary orders using already-held leaf materials. The entire queue is privately preflighted and recompiled before application. Saving the result is a separate F41 action. Other workers are untouched and may later compete for the same inputs.
- **Protect ordinary crafting inputs.** Edit up to eight bounded item floors. Every ordinary craft, including Cooking and Synthesis, honors them. A cycle that reaches completion but cannot consume above the floor holds its earned time and resumes once through the existing event loop. Explicit pauses remain paused. The shared F28/F35/F40A accountant establishes each consumed item's floor deficit once, including intermediate rounding; a final-output floor alone does not request replenishment.

The [production-controls design owner](../../design/bible/production-controls.md) records the selected semantics. Primary sources are `src/game/production-plans.ts`, `production-setups.ts`, `production-replenishment.ts`, `production-chains.ts`, `production-reserves.ts`, `material-plan.ts`, the narrow hold path in `activities.ts`, matching `src/ui/production-*.tsx` views, and existing command/types/validation/MCP schemas.

The implementation reuses ordinary `ProductionOrder`/plan/setup shapes, the existing deterministic scheduler, private candidate preflight, authenticated transactions and command receipts, JSON persistence, pending output, material/worker previews, Experiment Lab/MCP, Vitest and Playwright. No new dependency, scheduler, reservation service, generic automation framework or release content was introduced.

## Fresh combined qualification

Environment: Node 24.22.3, npm 11.19.1, disposable PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Desktop is 1280×800 and narrow 390×844, with separate server/database instances. Shared wrappers/fixed ports were serialized across lanes; `VITEST_MAX_WORKERS=1` was used. No owner database was tested or changed.

The full registered run `20261203T013708Z-32e8b7be` used clean source `d0f95549e4f68887648aebbdfe3d43c61fdc027a`, tree `8d59f1ae5639dd96be4e998c827d45eba0eb453a`, unchanged before/after. It ran from 01:37:08 to 01:53:23 UTC. Native output and the registered receipt agree:

| Check | Fresh observed result | Limit |
| --- | --- | --- |
| Full automated rules/database/tool suite | **817/817 passed**, 75 files, 427.46 seconds | No automated suite failures or skips |
| Ordinary browser acceptance | **184 passed**, 92 desktop + 92 narrow | Actual browser flows; zero skipped browser cases |
| Existing LAN browser cases | **2 failed before gameplay assertions** | `uv_interface_addresses` at genuine-interface enumeration; no passing LAN claim |
| Registered overall | **FAIL_OR_BLOCKED** | Test slot FAIL due to those two LAN cases; seven other slots PASS |
| Lint / typecheck / production build | PASS | Existing bundle-size advisory remains |
| Security audit | PASS, zero vulnerabilities | Locked dependencies; not a penetration test |
| Source-migration integrity | PASS | Repository snapshot/text/reference integrity; not remote reachability |
| Default registered Lab smoke | PASS, 4 cases / 34 assertions | Existing synthetic scenarios, not reserve coverage or human enjoyment |
| Content validation | PASS, zero errors/warnings | Canonical references and material/prerequisite graphs; not balance/fun |

The LAN skip flag was unset. Both failed cases retain their existing assertions; no interface was invented and no acceptance was weakened. [#120](https://github.com/silveralcid/Idle-Buds/issues/120) stays open. Passing production acceptance does not turn the overall registered gate green.

### Final Lab-only delta and restore

After the frozen run, commit `a2831efac7487a49e15b7bb0c8292edd1f1dbbb6` added only `production-recovery/reserve-boundary`, two scenario tests and Lab documentation. All game and server files are identical to the full-gate candidate. This registered variant fulfills #134's specific boundary/parity acceptance rather than substituting default smoke coverage.

- Reserve run `20261203T015402955Z-36d7f931-6d53-4e0d-8fdd-5de1b490ae7a`: **5/5 seeds, 115/115 assertions**, zero failed/incomplete, 86 ms. Source digest `ee575a3183e2daf6cf296698271169998c9760f25db2f74d220c7dbab245967e`; replay **MATCHED** source, actions, assertions, metrics and terminal state.
- Focused Lab/MCP follow-up: **10 passed**, 22 explicitly filtered out, 17.49 seconds. Full lint/typecheck passed again.
- Registered default Lab recheck `20261203T015408Z-53cf16b3`: **PASS**, 4 cases / 34 assertions.
- Cold backup/restore on the same final source: **PASS**, identical full player state for three accounts, with running-cluster refusal, corruption rejection and a retained pre-restore copy. Migration history remained present and current migrations loaded successfully; the check does not compare before/after migration rows for equality. World check loaded **3/3** restored saves. Reserve-held persistence/restart is covered separately by the new PostgreSQL cases; the existing restore fixture does not seed a reserve hold.
- Repository helper **79/79**, documentation links, strict budgets and diff checks passed. Documentation-only closeout rechecks its affected static gates; no application change follows the qualified source.

The full 817-test/browser sweep was not repeated for the isolated Lab-tool delta. These scoped results do not imply a second full run or a larger unique-test total.

## Packet evidence and corrections

| Packet receipt | Fresh affected evidence before integration |
| --- | --- |
| [F41 authoring](production-authoring-f41-2026-12-02.md) | 740-test full automated pass on its candidate; 14 real PostgreSQL cases; 28 affected browser cases |
| [F39A replenishment](production-replenishment-f39a-2026-12-02.md) | 18 quantity/behavior unit cases; 15 real PostgreSQL cases; 16 browser cases |
| [F40A chains](production-chains-f40a-2026-12-02.md) | 60 integrated unit/database cases, including 19 real PostgreSQL; 30 integrated browser cases |
| [F38 reserves](production-reserves-f38-2026-12-02.md) | 29 independent reserve unit cases; 9 real PostgreSQL; 64 integrated unit; 24 integrated browser; 500 independently executed seeded dependency graphs and hold/recovery probes |

These are overlapping, source-bound runs, not counts to add to the final suite. Packet receipts retain reproduced failures and their corrections: legacy saved-plan inspection and setup comparison, local recipe selection lost to polling, independent test-fixture/selector corrections, and a reserve-floor check that initially reset a paused partial cycle. The corrected partial-cycle case retains its original completion time and recovers exactly once.

F39A/F40A strict documentation-budget JSON had recorded failures (10,222 and 10,870 estimated tokens against 10,000), although their first receipts incorrectly called them passes after later shell commands succeeded. Those receipts and PR comments explicitly correct the reporting mistake. A subsequent 11,557-token draft prompted a localized split of the four new continuation sections into `production-controls.md`, retaining original anchors. The unchanged strict limits now pass without warnings; no failure was reclassified as an earlier pass.

## Compatibility, remaining scope and exact next action

Save schema **4** and battle rules **2** remain unchanged. No SQL migration, dependency or catalog expansion occurred. Optional reserve settings/hold state use existing JSON persistence; missing settings retain baseline behavior, retired references are inert/removable, and malformed new commands reject atomically. Saving intent preserves live work apart from ordinary elapsed-time reconciliation. Applying work retains explicit normal replacement semantics, including selected unfinished cycles; pending output and unselected workers are preserved.

Three plan slots, three setup slots, one to four setup workers, one current plus at most five queued orders, existing finite-count limits and standalone continuous work remain. The release stays at 15 species, three zones, four affinities, three resource tiers, seven production skills, four combat skills and level cap 99.

Broader adaptive-target behavior in #135 is not delivered: fixed batches do not restart or maintain a target. Multi-worker orchestration, gathering chains and adaptive replanning in #136 remain unselected. Floors protect ordinary recipe consumption only; other legitimate spending may reduce stock below them. C05 #45 stays deferred. Public deployment, commercial release, paid infrastructure and Actions remain outside authorization.

The four selected capabilities are complete. On an independently authorized host with a genuine private IPv4 interface, fetch live main and run `VITEST_MAX_WORKERS=1 node tools/test.mjs browser lan.spec.ts`, supplying a supported `PLAYWRIGHT_EXECUTABLE_PATH` when needed. Record a new exact-source LAN receipt in #120/#6; never retroactively mark this run passed. Actual phone/controller/home-LAN and human gameplay observations remain unexecuted under the [existing physical-play packet](../manual-qa/physical-play-packet-2026-12-01.md). Further implementation requires a concrete selected scope, not an invented backlog. The [canonical continuation](../../prompts/foundation-expansion-continuation.md) is updated accordingly.
