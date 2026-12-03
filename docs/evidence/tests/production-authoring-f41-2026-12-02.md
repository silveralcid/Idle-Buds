# F41 independent saved production authoring

**Date:** December 2, 2026 (owner timezone). **Issue:** [#141](https://github.com/silveralcid/Idle-Buds/issues/141).
**Starting main:** `6e1059613f4614e095faa7530fdce280155abb8d`.
**Qualified runtime candidate:** `f7d21b70225316e48606267d03cef8afe0a84d31`, tree `0b7fbc3275e9a7575aade01639977c8bb3036e94`.
This receipt and selected-continuation records are later documentation changes. PR/master #6 own publication and actual merge identity.
**Integrated:** [PR #142](https://github.com/silveralcid/Idle-Buds/pull/142), main `876590bfb6f575b26fd14c5bec57ef8e218560e7`. The [combined continuation receipt](production-capabilities-2026-12-02.md) records final source binding and all packet merges.

## Player outcome and reused owners

Create/edit a saved individual plan or multi-worker setup while current work continues. Add/remove/reorder ordinary gathering/crafting orders, edit configured cycle counts and maker intent, choose owned setup workers, inspect materials and worker eligibility, then save. Applying remains a separate confirmed action. Existing capture/rename/delete/application controls remain.

The implementation adapts current `ProductionOrder`, `ProductionPlan` and `ProductionSetup`, private-candidate start/queue preflight, React/native forms, existing material/worker views, authenticated PostgreSQL transactions and command receipts. No new dependency or external implementation was justified. Three plan/setup slots, 1–4 setup workers and 1–6 orders remain. Continuous work stands alone. Known locked content and temporarily committed owned workers can be prepared without making application eligible. Ownership changes require explicit remapping.

`authorProductionPlan` and `authorProductionSetup` structurally validate and clone selected intent before storing. A bounded snapshot captured when the editor opens rejects stale writes. Canonical JSON comparison ignores object key order because PostgreSQL JSONB can reorder keys. Ordinary command reconciliation still advances elapsed work; authoring itself cannot replace assignments, reset partial cycles, consume inputs or modify pending output. Local drafts stay stable across polling. Draft material sources are inspectable without navigation that would discard the editor. Setup worker comparison evaluates the entire explicit mapping, including valid skill swaps.

Primary sources: `src/game/production-plans.ts`, `production-setups.ts`, command/types/validation and MCP schemas; `src/ui/production-plans.tsx`, `production-setups.tsx`, `production-order-editor.tsx` and small changes in existing material/source/worker owners.

## Fresh verification

Node 24.22.3, npm 11.19.1, disposable PostgreSQL 18.7, Chromium 158.0.8127.0; desktop 1280×800 and narrow 390×844. Vitest used `VITEST_MAX_WORKERS=1`; browser/fixed-port suites were serialized. No owner data or deployed services were used.

| Check | Observed result | Scope |
| --- | --- | --- |
| Focused pure rules | PASS: 70 cases across authoring/plans/setups/worker/queue/activity, then 23 authoring/worker cases after the setup-comparison correction | Overlapping runs, not additive unique-test counts; independent expected state and queue assertions |
| Real PostgreSQL authoring/plans/setups | PASS: 14 cases in 3 files, including 6 new authoring cases | Persistence/restart, account isolation, duplicate/concurrent receipts, stale edits and preservation of partial work/pending output |
| Final affected browser run | PASS: 28/28, 14 per viewport, zero skips | Six authoring scenarios plus materials, setup and worker comparison; actual UI save separately from apply |
| Lint, typecheck and browser build | PASS | Registered oxlint/TypeScript and real Vite browser bundle |
| `npm audit --audit-level=high` | PASS, zero vulnerabilities | Installed locked dependencies; no dependency changes |
| `npm run lab:smoke` | PASS, 4 cases and 34 assertions | Production recovery, inventory recovery, activity replacement and offline allowance; synthetic rules evidence only |
| `python3 tools/repo.py check --tests` | PASS, 79 helper tests | Repository helper and static documentation contracts |
| Documentation links/budgets and `git diff --check` | PASS on final packet documentation | No application claim from these checks |
| Full Vitest command/tool boundary | PASS: 740/740 tests across 69 files in 420.92 seconds; zero skips/failures | All unit, real PostgreSQL integration and tool/protocol suites on the runtime candidate |

Full automated command: `VITEST_MAX_WORKERS=1 node tools/test.mjs unit`; log `.repo-local/verification/f41-vitest-all.log`. The wrapper’s `unit` selector runs all Vitest projects and omits browser execution.

Browser command: `node tools/test.mjs browser production-authoring.spec.ts material-plan.spec.ts production-setups.spec.ts worker-comparison.spec.ts` with qualified `PLAYWRIGHT_EXECUTABLE_PATH` and serial Vitest environment. The earlier ordinary plan spec separately passed four cases, before the final UI correction. Final browser log: `.repo-local/verification/production-authoring-browser-corrected.log`. Screenshots show readable scrolling editors with no horizontal overflow. Synthetic fixtures establish behavior; no human enjoyment or physical-device acceptance is claimed.

## Failure history and regression sensitivity

- First PostgreSQL run: 13/14 passed. An independent fixture incorrectly expected `remainingMs` not to decrease during ordinary elapsed-time reconciliation. The expected remaining time was corrected from 4000 to 3000 after one second; the unchanged completion timestamp and entire reconciled-state equality remain asserted. Rerun: 14/14.
- First browser run: 18 passed, 10 failed. Eight failures were exact-label selectors for native selects, corrected to actual accessible combobox roles. Two exposed a real regression hiding a readable older finite/continuous saved plan's material previews. Rendering now checks safe readability separately from the new authoring policy. The same existing material regression passed in both viewports afterward.
- Independent review found setup worker comparisons incorrectly using single-plan displacement rules and draft source links discarding unsaved edits. Whole-setup comparison and non-navigating draft source displays corrected both; independent unit/browser fixtures cover their failures. Retired-reference repair preserves intact surrounding entries and is exercised in both viewports.

Ordinary git publication lacked credentials (`could not read Username for https://github.com`). The authorized GitHub connector is used to create the reviewed tree and branch; its tree must equal the local reviewed tree, and a fetched branch must compare equal before integration. No force push or protection bypass.

## Compatibility and unclaimed coverage

Save schema 4 and battle rules 2 remain unchanged. No SQL migration, account reset, balance/content change or scheduler change. Existing whole-plan/setup atomicity and manual configuration equivalence remain tested. Invalid saves and stale writes preserve prior saved slots; normal elapsed reconciliation is not suppressed.

The fresh OS interface probe still fails `uv_interface_addresses`. [LAN #120](https://github.com/silveralcid/Idle-Buds/issues/120) remains blocked, with no invented interface or changed assertion. No fresh full registered gate, full-browser sweep, restore or physical-device result is claimed by this packet receipt; the meaningful final continuation checkpoint will run applicable combined gates. Historical 717/140 results remain source-bound to the earlier program.

Next selected packet is F39A fixed replenishment, followed by F40A one-worker crafting chains and F38 ordinary-craft reserve floors. Broader proposals remain open under their existing issues.
