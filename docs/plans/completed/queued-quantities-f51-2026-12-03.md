# F51 execution: edit a waiting production quantity

**Status:** implementation, independent review and focused/combined qualification complete on actual F50 main. #165/#6 record exact final publication and integration.
**Owner:** root, sole integration writer.
**Issue / branch:** [#165](https://github.com/silveralcid/Idle-Buds/issues/165), `prod/f51-queued-quantities`.
**Development base:** main `9c734ca20b0a4f2b07c9f09d18d5f64ddc419d12`. Development `5e6c1515df153b8854b3621ff6a8a205beb41c0e` normally merged actual F50 main `8ca53616980dc292432c5b45620ebf8755ba545d` as `c48ce06c5262644d178b8f4266b38d6fa647a058`, without conflicts, before qualification.

## Scope and reuse

Edit only the count of one waiting finite gathering/crafting order, 1–10,000, with its explicit worker, queue position, definition and maker choice unchanged. Omitted crafting count is finite one; uncounted gathering and null crafting are continuous and cannot be edited. Battle orders and running orders stay outside this action. No zero/removal, recipe swap, splitting, coalescing or automatic resume.

The authenticated editQueuedProductionCount command compares a bounded canonical snapshot of explicit worker/index, current configured order and complete waiting tail after ordinary reconciliation. Exclude elapsed timing, remaining counts, pause/holds and stock. A changed configuration requires reopening the editor. Validate count/ownership/structure, rehearse ordinary queueActivity admission on a private candidate, restore the selected position and commit only the resulting tail. Below capacity retain the original during admission so a completed prefix with one waiting entry remains assigned; at five entries free the selected slot privately first. A full five-entry queue remains editable. Material shortage remains advisory under existing queue admission.

Reuse existing canonical snapshots, ordinary queue requirements, command validation/transactions/receipts, MaterialPlanner and Modal. Drafts survive polling; preview/Cancel issue no gameplay commands. Preserve current progress, remaining counts, deadlines, pause/holds, inventory, pending output, unselected workers and all saved intent. No save-schema, migration, scheduler, dependency, content, balance or adaptive behavior change.

## Exclusive lanes and acceptance

Root owns docs/evidence, runtime wrappers and integration. next_production_gap owns disjoint core/contracts; next_connected_gap independently reviews that core after F50 source freeze. next_connected_gap owns the focused local editor; root wires it at the account-keyed GameView so polling promotion/removal cannot unmount the draft. next_production_gap authors unit fixtures, independently reviewed by root; finite_gather_tests owns PostgreSQL/browser fixtures. Root alone runs wrappers with `VITEST_MAX_WORKERS=1`, serializing database/browser/fixed-port suites across worktrees.

Require independent exact-tail fixtures, full-queue edits, omitted craft count, stale config versus ordinary progress/stock stability, invalid/malformed/foreign/battle/continuous rejection, private-candidate atomicity and no input aliasing. Test preservation of partial/paused/reserve-held/pending and unselected work. Real PostgreSQL exercises persistence, isolation, retries and duplicate receipts. Desktop/narrow flows edit at queue position, preview materials, Cancel, preserve polling drafts, reject a changed tail, recover a lost response and separately execute the revised ordinary work. Run affected checks and a combined registered gate on the reconciled exact candidate, retaining genuine LAN failures separately from ordinary acceptance.

Delivery publishes only the reviewed source-identical tree, compares fetched branch/main, normally merges and verifies the integrated tree. #165/#6 own exact published/merged identities and the existing continuation owns resumption. No further packet is selected; broader adaptive targets/chains, C05 and human/device acceptance retain their separate status.

## Verification budget

The registered test process budget increases from 1,200 to 1,500 seconds for the expanded serial suite. The prior full F49 test process took 1,074.778 seconds; the six new F50 real-duration browser flows add about 71 seconds per project, and F51 adds another six flows including full finite execution. This changes only the outer process allowance, preserving individual assertions, ordinary game clocks, browser projects, LAN cases and absence of skips. Run the full registered test slot on the frozen candidate and report its actual exit and duration.

## Qualified result and remaining acceptance

Clean source `feba4c6eb82402f8aa6aef3f01acb5b5faa70cb8`, tree `db4bcc5ab4b43acdaeae070b03ea11d6ac000aba`, passed 20 new automated cases (16 unit/four real PostgreSQL) and 28 affected desktop/narrow browser cases. Full registered run `20261203T174912Z-1fcad8c9` passed 950 automated cases across 92 files and 294 ordinary browser cases, 147 per viewport; both LAN cases failed at genuine interface enumeration before gameplay. Overall remains FAIL_OR_BLOCKED. Lint/typecheck/build/Lab/content passed; Lab four cases/34 assertions, content no errors/warnings and helpers 79/79. A separate disposable PostgreSQL cold restore passed in 5.293s, comparing usernames/full player states for three accounts, completing the post-restore migration command with migration records present, and loading 3/3 saves. It does not compare every account column or migration-history row.

No runtime or test correction was needed after F51's first focused runs. Pre-verification independent review corrected sole-tail private admission and strengthened full-activity-map preservation assertions. Final visual/source/evidence review found no remaining issue. The [single F51 receipt](../../evidence/tests/queued-quantities-f51-2026-12-03.md) preserves commands, source identities, hashes, actual failures and limitations; final documentation changes retain all tested runtime/tests/tools/configuration.

Exact next action: fetch live main and #6/#165/#120, retain the verified delivery, and run the existing targeted LAN cases only when a legitimate private-interface host is available. Physical-device and human gameplay observations remain separate. Do not infer a further feature packet or broader adaptive policy from this completed plan.
