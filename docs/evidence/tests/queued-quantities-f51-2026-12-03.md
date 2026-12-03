# F51 verification: edit waiting production quantities

**Scope:** [F51 #165](https://github.com/silveralcid/Idle-Buds/issues/165), a new conditional continuation after F50. Root is the sole integration writer. This receipt separates focused rule/database/browser acceptance, the full registered gate, cold restore and remaining LAN/human boundaries.

## Player outcome and reused authority

A waiting finite gathering/crafting order now has an Edit count action. Players can change 1–10,000 cycles while keeping its explicit worker, position, activity and maker setting. Omitted crafting count remains finite one. Running orders, battles and continuous work are excluded. The local editor shows original/proposed quantities and the existing material preview; shortages remain advisory under ordinary queue admission.

The editor captures original intent and a bounded configured-work snapshot once. Normal progress, remaining-count changes, stock, pause and reserve holds do not replace the draft or invalidate its confirmation. Changed current configuration or waiting tail requires closing and reopening. Account-keyed GameView owns the modal above activity rows: promotion, stopping work or real worker escrow leaves the draft visible with a stale warning. Cancel and native dismissal are local; an unconfirmed save uses the existing Retry action and command receipt.

The new editQueuedProductionCount command reconciles through the existing server path, validates explicit ownership/count/source structure and the bounded canonical confirmation, rehearses ordinary queueActivity admission on a private candidate, then commits only the revised tail. At five waiting entries it privately frees the selected slot; below capacity it retains the original during admission so a completed prefix's sole waiting entry still counts as an assignment. Current deadlines, partial cycles, remaining counts, pause/holds, pending output, stock, other workers and saved intent retain existing semantics.

Primary owners: src/game/queued-production.ts; commands.ts/types.ts/validate.ts; tools/mcp-schemas.ts; src/ui/activities.tsx and queued-production.tsx; src/App.tsx and src/ui/shared.tsx. Existing MaterialPlanner, canonical snapshots, ordinary eligibility, transactions and receipts are reused. ActiveWork remains its existing navigation/recovery view; it has no new direct queue editor.

## Source and environment

| Checkpoint | Exact source |
| --- | --- |
| Continuation starting main | `9c734ca20b0a4f2b07c9f09d18d5f64ddc419d12` |
| F50 integration / F51 actual base | `8ca53616980dc292432c5b45620ebf8755ba545d`, PR #166; tree `426bfdedf93d22684d46d5af6746b2c566bea98c` |
| Disjoint F51 development | `5e6c1515df153b8854b3621ff6a8a205beb41c0e` |
| Normal merge of actual F50 main | `c48ce06c5262644d178b8f4266b38d6fa647a058`, without conflicts |
| Complete qualified candidate | `feba4c6eb82402f8aa6aef3f01acb5b5faa70cb8`; tree `db4bcc5ab4b43acdaeae070b03ea11d6ac000aba` |
| Final publication/integration | #165/#6 record the exact local/published/merged identities; final documentation-only changes preserve tested runtime and tests |

Environment: Node 24.22.3, npm 11.19.1, real PostgreSQL 18.7, Vitest 5.1.2, Playwright 1.65.1 and task-local Chromium 158.0.8127.0. Root serialized wrappers across worktrees with VITEST_MAX_WORKERS=1. Browser projects use isolated servers/databases and one worker each at 1280×800 and 390×844. No interface or browser substitution was introduced.

The registered npm test allowance increases from 1,200 to 1,500 seconds. The earlier full F49 slot took 1,074.778 seconds; actual new browser flows added about 71 seconds per project for F50 and 63 for F51, plus new automated cases. Only the outer allowance changed. Individual game times, assertions, both browser projects and genuine LAN cases remain intact.

## Actual checks

| Check | Outcome |
| --- | --- |
| New focused automated | 20/20 across two files: 16 unit and four PostgreSQL cases, 4.66 seconds |
| Initial TypeScript | PASS |
| Affected browser | 28/28: 14 desktop and 14 narrow, 2.7 minutes each |
| Repository helpers | 79/79 in 4.809 seconds, plus static repository checks |
| Full registered automated | **950/950 across 92 files, 390.72 seconds**, including real PostgreSQL and tool/MCP checks |
| Full registered browser | **294 ordinary passes: 147 per viewport**, desktop 13.1m/narrow 12.4m; two genuine LAN prerequisite failures; no skipped or retried test cases |
| Full registered outcome | **FAIL_OR_BLOCKED**, run `20261203T174912Z-1fcad8c9`; test exit 1 after 1185.096s; lint/typecheck/build/Lab/content PASS; source clean and unchanged before/after |
| Lab/content | Four Lab cases/34 assertions passed; content zero errors and zero warnings |
| Cold restore | **PASS**, separate disposable PostgreSQL cold restore, 5.293s; identical usernames/full player states for three accounts, successful migration command with records present, and 3/3 saves loaded |
| Final documentation checks | Docs/routes, strict budget, whitespace and tested application/test/tool/config equality pass on the final documentation-only change; #165/#6 own exact publication/integration |

Focused/full counts overlap; none are additive. No F51 application or test correction was triggered by its focused runs. The combined run needed no F51 application or test correction; its only failures were the two existing LAN prerequisites. Independent review corrected sole-tail private admission before runtime qualification and strengthened PostgreSQL comparisons to assert the complete activity map. Root inspected desktop/narrow material, conflict and pending-tail layouts.

Executed commands (the actual qualified task-local Chromium was supplied):

```sh
VITEST_MAX_WORKERS=1 node tools/test.mjs unit \
  tests/unit/queued-production-quantities.test.ts \
  tests/integration/queued-production-quantities.test.ts
npm run typecheck
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  node tools/test.mjs browser queued-production-quantities.spec.ts \
  finite-patrol.spec.ts queue.spec.ts
python tools/repo.py check --tests
VITEST_MAX_WORKERS=1 PLAYWRIGHT_EXECUTABLE_PATH=<qualified-chromium> \
  python tools/repo.py verify run --name lint --name typecheck --name test \
  --name build --name lab --name content --execute
VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore
python tools/repo.py docs check
python tools/repo.py docs budget --strict
git diff --check
```

## Acceptance evidence

Unit expectations specify literal full-five and sole-waiting queues, detached aliases and strict direct/public/MCP bounds. They distinguish normal elapsed progress/pause/holds from current-order/tail/worker/index changes, including canonical JSON key order and promoted entries. Missing materials remain advisory. Invalid stored references, battles, continuous orders and ineligible/foreign workers reject atomically. The fixed execution fixture consumes twelve of thirteen Scrap for four Capture Kits and 48 Crafting XP, including reload/partition equivalence.

PostgreSQL fixtures use independently constructed snapshot payloads and compare complete activity maps plus remaining state. They exercise account separation, concurrent same-ID requests, app restart, changed-payload rejection, competing configuration edits and durable rejected receipts after the old queue is restored. At start+4,500ms the accepted edit preserves the running start+8,000ms deadline; ordinary work subsequently executes exactly the revised finite quantity.

Browser acceptance configures/cancels a full-queue maker edit, inspects materials without navigation or commands, keeps a draft across actual progress, edits default one-cycle crafting, and verifies literal final output. Real polled reorder and in-flight changes reject stale editing. An owned Bud is stopped and placed in escrow through real commands while its draft stays open and visibly unavailable. A sole production tail behind completed paused patrol output can be edited, recovered by legal eating/resume, and completed exactly twice. Lost-response tests compare the complete repeated request ID/payload and prove a single authoritative edit. Existing finite-patrol and queue browser regressions pass.

The combined gate includes previously delivered saved authoring, replenishment, chains, reserve floors, queue reuse, finite gathering, preset authoring, combat, authentication/world behavior and tooling/MCP checks. The ordinary-browser result does not establish LAN behavior; both LAN failures occurred before gameplay assertions. The contrast audit's skipped text elements are separate from skipped test cases.

## Compatibility, restore and limits

Save schema 4, battle rules 2, ActivityOrder/GameState/plan/setup/preset shapes, catalog/release envelope, all eight migrations, dependencies and server auth/persistence/receipt implementation are unchanged. The snapshot is command data; the draft is local React state. Only an ordinary waiting count is saved. No new scheduler, reservation, adaptive execution, content or balance policy is introduced.

The full suite's 22 backup filesystem tests exercise synthetic PostgreSQL-shaped directories and manifest/hash/live-cluster/retention/rollback guards; world-status tests use synthetic backup metadata. App-restart persistence tests retain the same database. Neither alone is a cold restore. The separately executed `VITEST_MAX_WORKERS=1 RESTORE_CHECK_TRACE=1 npm run test:restore` passed on the same unchanged clean candidate in 5.293s. It created a temporary real PostgreSQL cluster and three fixture accounts, rejected backup while running, shut down for backup, changed data, detected a corrupted backup, restored with the pre-restore copy retained, restarted, compared identical usernames and full player states for three accounts, reran the migration command successfully and checked that migration records remained present, and loaded 3/3 restored saves with zero failures. The existing success message says more than these assertions establish: this check does not compare every accounts-table column or migration-history row. Cleanup removed the disposable cluster/backup artifacts; no owner world was used.

Both unchanged `tests/e2e/lan.spec.ts` cases failed at `networkInterfaces()` in `server/lan.ts:15` with `uv_interface_addresses returned Unknown system error 1`, before private-interface and LAN gameplay assertions. The registered receipt confirms `IDLE_BUDS_LAN_BROWSER_BLOCKED` was absent. No interface or successful skip was fabricated. #120 remains open and the full registered result stays FAIL_OR_BLOCKED. On an independently authorized host with a genuine private IPv4 interface, run only the existing targeted LAN acceptance on fetched current source and record both viewports. Physical phone/controller/home-LAN and human gameplay remain separate, unexecuted observations. No new security audit or source-migration integrity run is claimed for unchanged dependencies/migrations/catalog. Build retains its nonblocking chunk-size advisory. No deployment, paid infrastructure or Actions change occurred. Broader #135 adaptive targets and #136 multi-worker/gathering/adaptive chains remain open; C05 #45 remains deferred.

Final documents preserve the qualified application and tests. Publish the identical reviewed tree through the authorized GitHub connector, fetch and compare the entire branch/main trees, normally merge and verify integration. A normal revert removes the new command/editor without a save migration; ordinary edited counts remain valid existing intent. No packet beyond F50/F51 is selected.

## Retained artifacts

Ignored raw logs are under .repo-local/verification; registered receipt/logs are under .repo-local/runs/20261203T174912Z-1fcad8c9. Screenshots are under .repo-local/playwright-results/{desktop,narrow}/queued-production-quantiti-*/. Scratch artifacts may expire; this tracked receipt preserves commands, exact sources, outcomes and limits.

| Artifact | SHA-256 |
| --- | --- |
| f51-initial-automated.log | 1e8f33345aa97a2eeb15d873dbf651ea05e61276f2965d5d9847ce5cc642c1bd |
| f51-affected-browser.log | c20cbd57209c544c3b7e65146e902cce9ccf1224f1fcea3faa86eaec7adce964 |
| f51-helpers.log | 23d710884afd33b4c720dfb9b9196c30fd842c152dafd0ba080670d727069f32 |
| Registered `receipt.json` | `9eab638485a7820bd0598aadd0ab89298ff965a94bb94c73640356b047c11b7c` |
| Registered full test `03.log` | `d8a348217ded52809af36afec977ee9811753b726f582e0bbf020facfd6be185` |
| `f51-cold-restore.log` | `40c9db8f959533d819a4d1b4d0d3dcbb6518da598b4af4481b8d7067c207454e` |
