# F38 ordinary-craft input reserve floors

**Date:** December 2, 2026 (owner timezone). **Issue:** [#134](https://github.com/silveralcid/Idle-Buds/issues/134).
**Integration base:** `b4f7995e6e93a5a7fbe1e4506bb476ff740be471` (F40A integrated).
**Initial integrated runtime:** `e14b147cb5db72effdd0caf1206a5b15d7fbc73d`, from isolated reserve commit `e789320c36f35f7331605c47545c04a3b4789dd4`. Reconciliation retained both existing command imports; no unrelated source was replaced.
**Combined gate source:** `d0f95549e4f68887648aebbdfe3d43c61fdc027a`, tree `8d59f1ae5639dd96be4e998c827d45eba0eb453a`, clean and unchanged throughout the run.
**Final Lab-qualified source:** `a2831efac7487a49e15b7bb0c8292edd1f1dbbb6`. Its only delta adds the registered reserve Lab variant, two scenario tests and Lab documentation; every `src/` and `server/` file is identical to the combined gate source. Later receipt/checkpoint edits are documentation only. Publication and actual merge identity belong to the linked PR and [master #6](https://github.com/silveralcid/Idle-Buds/issues/6).
**Integrated:** [PR #145](https://github.com/silveralcid/Idle-Buds/pull/145), main `2569a4e66db0eaa860c612b10947e2ca533a4f72`. The [combined continuation receipt](production-capabilities-2026-12-02.md) records final source binding and all packet merges.

## Delivered policy and progress behavior

The production page edits up to eight ordinary recipe-input floors, integers 0..10,000. Zero removes. Only canonical fungible recipe inputs qualify; unknown new references reject, retired saved references are inactive and removable. Protection applies to every craft recipe including Cooking/Synthesis and gear outputs. Captures, manual eating, keep-fed's separate meal reserve, upgrades, breeding, trading/selling and clan contributions remain independent.

Floor edits occur after ordinary command reconciliation. New cycles check floors before scheduling. A running craft that reaches completion and cannot consume above its floor keeps `reserveHeld` and zero remaining time, without decrementing count, consuming, awarding output/XP or rerolling. A ready hold schedules at the current time through the unchanged event loop; the next ordinary reconciliation completes it once. Missing secondary inputs or an existing pending lane keep earned time intact. A held completion may produce pending output if storage filled meanwhile. Explicitly paused work stays paused. Existing order/event sorting and arbitration are unchanged.

Shared `productionInputStock` distinguishes physical, protected and spendable inventory, plus any deficit needed to establish a floor. The F28 accountant moved by F40A adds that input deficit once across branches and never puts protected output into spendable surplus. `needed` remains actual consumption. Independent fixtures prove: zero owned, floor 2 and consumption 1 require 3 units; an additional branch consuming 1 raises the total to 4; output 2 per cycle, consumption 3 and floor 2 require 3 cycles, producing 6 and leaving 3. Final-output floors alone do not add work. F35 recovery and F40A compilation use the same accounting, including actual Portal Compound 3 → Portal Tuner 1 execution leaving 2 protected.

Primary sources: `src/game/production-reserves.ts`, the narrow held-completion path in `activities.ts`, shared `material-plan.ts`, command/types/validation/MCP, `src/ui/production-reserves.tsx` and existing material/recovery/chain views. Reuses existing scheduler, state JSON, transactions/receipts, pending rewards, native forms and test/Lab tooling. No new dependency, SQL migration, balance/content or universal lock.

## Independent review and fresh acceptance

Node 24.22.3, disposable PostgreSQL 18.7 and Chromium 158; wrappers and fixed ports serialized with `VITEST_MAX_WORKERS=1`.

| Check | Observed result | Scope |
| --- | --- | --- |
| Independent reserve unit suite | PASS: 29/29 | Baseline/bounds/retired/atomicity, all craft kinds, excluded consumers, mid-cycle/held/partial pause-resume, storage/pending, arbitration and online/offline parity; independent shared-accounting fixtures |
| Isolated real PostgreSQL | PASS: 9/9, 10.45 seconds | 5 reserve cases plus 4 existing chain cases: persistence/restart, isolation, concurrent limits/retries, rejection receipts, command reconciliation, real non-production consumers and a persisted reserve-aware chain |
| Integrated affected unit | PASS: 64/64 in 5 files, 4.30 seconds | Reserve plus activity/material/recovery/chain regression on the integrated source |
| Integrated desktop/narrow | PASS: 24/24, 12 per viewport, zero failures/skips | New actual editing/recovery flows and existing material/recovery/chain behavior; 53.2/47.3 seconds |
| Typecheck, full lint and diff checks | PASS | Integrated source before documentation |
| Independent executable review | PASS | 500 deterministic synthetic dependency graphs plus secondary-input, explicit-pause and simultaneous held-release probes; repeated on integrated source |
| Full automated suite | PASS: 817/817 in 75 files, 427.46 seconds | Combined rules, real database and tool/protocol suite on `d0f95549` |
| Complete desktop/narrow sweep | 184 ordinary passes; 2 LAN failures; zero skipped browser cases | 92 ordinary cases per viewport; desktop 8.7 minutes, narrow 8.1 minutes |
| Registered combined gate | **FAIL_OR_BLOCKED** | Only the test slot failed, because both LAN cases failed before gameplay assertions; seven other slots passed |
| Reserve Lab and replay | PASS: 5/5 seeds, 115/115 assertions; replay MATCHED | Clean final source `a2831ef`, registered `production-recovery/reserve-boundary` variant |
| Affected Lab/MCP follow-up | PASS: 10 cases; 22 explicitly filtered out | Scenario assertions and actual MCP protocol on `a2831ef`; 17.49 seconds |
| Cold backup/restore | PASS | Three complete player states restored identically; migration history present; world check loaded 3/3 with zero failures |

These overlapping focused and full runs are not additive test totals. The independent graph probe used initial LCG seed 238713, 500 fixtures and final seed 4182459393; all 500 accepted queues were independently executed one cycle at a time with zero unsafe input-floor remainders or incorrect final counts. Reproducible script and source-hash manifest remain under ignored `.repo-local/f38-reserve-review*`; integrated summary `.repo-local/verification/f38-reserve-review-integrated.json`. This is synthetic review evidence, not human gameplay evidence.

## Final registered gate and follow-up provenance

On the clean combined candidate, with the task-local Chromium executable and `VITEST_MAX_WORKERS=1`, `python3 tools/repo.py verify run --execute` produced receipt `20261203T013708Z-32e8b7be` (01:37:08–01:53:23 UTC on December 3; December 2 in the owner's timezone). The test command exited 1 after 954.488 seconds. Both LAN failures were `SystemError: uv_interface_addresses returned Unknown system error 1` at `lanAddresses()`, before LAN gameplay assertions. `IDLE_BUDS_LAN_BROWSER_BLOCKED` was unset. No interface, skip or assertion was fabricated. All 184 ordinary browser cases passed.

The other registered slots passed: lint, typecheck, production build, security audit (zero vulnerabilities), source-migration integrity, default Lab smoke (4 cases / 34 assertions), and catalog content validation (zero errors or warnings). The build retains the existing over-500-kB chunk advisory; no dependency or bundle restructuring was introduced for it. The default Lab smoke does not exercise reserve floors.

The required reserve-specific Lab variant was then adopted as `a2831ef`. It uses literal stock, output and XP expectations, compares one-shot and partitioned advancement, checks the preserved completion deadline and explicit pause, and proves a subsequent floor-blocked cycle still owes its full duration. A deliberately understocked fixture must fail its independent expected-consumption assertion; merely matching two executions is insufficient. No Lab framework or game rules changed.

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit tests/unit/lab-scenarios.test.ts tests/tools/mcp.test.ts -t 'production-recovery|understocked reserve-boundary|MCP'
npm run lab -- run production-recovery --seeds baseline --variant reserve-boundary --max-actions 20 --max-events 20 --max-simulated-ms 60000 --max-wall-ms 10000
npm run lab -- replay 20261203T015402955Z-36d7f931-6d53-4e0d-8fdd-5de1b490ae7a
VITEST_MAX_WORKERS=1 python3 tools/repo.py verify run --name lab --execute
npm run test:restore
```

The explicit reserve run took 86 ms, with zero failed or incomplete cases. Its source digest is `ee575a3183e2daf6cf296698271169998c9760f25db2f74d220c7dbab245967e`; scenario, fixture and policy versions are 2, save version 4 and battle rules 2. Replay matched source, ordered actions, assertions, metrics and terminal state. The subsequent registered default Lab receipt `20261203T015408Z-53cf16b3` passed all 4 cases / 34 assertions. Full lint and typecheck also passed after the Lab-only change. The full 817-test/browser sweep was not repeated for that isolated test-tool delta, and its original overall result remains unchanged.

Cold restore ran on `a2831ef` using a new disposable PostgreSQL cluster, never owner saves. It rejected backup/restore while running, detected corruption, retained a pre-restore copy, restored identical full player rows, and loaded all three restored saves. Migration history remained present and current migrations loaded successfully; the check does not compare before/after migration rows for equality. The existing restore fixtures do not separately seed reserve-held state; the new real PostgreSQL reserve tests own that persistence/restart coverage. Raw logs, registered receipts and Lab artifacts remain under ignored `.repo-local/verification`, `.repo-local/runs` and `.repo-local/lab/runs`.

## Reproduced correction

Independent review found a partial-cycle loss before acceptance: pause a 5-second craft after 2 seconds, raise its floor, then Resume. The initial floor check entered ordinary blocked recovery and reset remaining time to 5 seconds. The narrow correction lets a resumed partial cycle keep its 3 seconds remaining and checks the later floor at its original completion. The independent regression proves the original 5-second completion, reserve hold and single recovery. Ordinary physical shortages retain existing behavior. No broad scheduler rewrite was needed.

The final documentation budget check exposed an oversized production Bible chapter (11,557 estimated tokens against 10,000). Earlier F39A/F40A budget JSON also recorded failures (10,222/10,870), but shell batches continued and their receipts incorrectly called those checks passes. Those receipts and PRs are corrected explicitly. The four new continuation sections now have one linked detail owner, `docs/design/bible/production-controls.md`; existing section anchors remain. No limit or check was weakened.

## Compatibility and remaining limits

Save schema 4 and battle rules 2 unchanged. Optional `productionReserves` and `reserveHeld` default to absent baseline behavior and survive existing JSON persistence. Legacy/zero settings match normal production. Invalid new commands reject atomically, retired references remain safely removable, and normal command elapsed-time reconciliation is not suppressed. No floors are automatically replenished; fixed batches/chains stay fixed. External non-craft spending may reduce stock below a floor and cause production to wait.

LAN #120 still lacks a genuine private-interface prerequisite (`uv_interface_addresses`); its tests and assertions remain intact. LAN, physical-device and human-enjoyment observations are separate from the exact-source automated results. Broader adaptive #135 and multi-worker/gathering/adaptive #136 scopes remain open; C05 #45 stays deferred.
