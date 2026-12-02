# F24: saved production plans

Date: December 2, 2026. Issue: [#104](https://github.com/silveralcid/Idle-Buds/issues/104). Lane: `fnd/f24-production-plans`, starting at `d8027d6ef81e2ddf9c937e260c6ad49b0c651a4e`. This is implementation-lane evidence; final integration and its exact tested head belong to the PR and master checkpoint.

## Outcome and reuse

Players have three named production plan slots on every existing production page. They can save the selected worker's current order and waiting queue, inspect the configured quantities/maker option, rename, overwrite, delete, and apply to a selected Tender or owned Bud. The current order's original count is saved, never its remaining count or partial progress. An exhausted earlier order is not reconstructed.

Formation presets supplied the bounded slots/naming interaction; existing `ActivityOrder`, `startActivity`, `queueActivity`, scheduler blocking and authenticated command receipts supply all execution behavior. The new shared preflight rehearses those existing commands on a private copy. All queued-order eligibility is checked before any actual replacement. Only state parameter types on the relevant scheduler helpers and `takeItems` widen to the existing `PlayerView`, letting the UI use the same checks without fabricated server secrets or a duplicate rule set. Their runtime bodies are unchanged.

Application confirms replacement of the selected worker's order, queue and unfinished cycle. It preserves completed/pending output and unrelated workers. Another Bud assigned to the required skill blocks application until explicitly stopped. Missing resources and full storage remain recoverable scheduler blocks. The feature does not reserve assets, buy inputs or change balance. Optional `productionPlans` follows existing presets and meal plans; absent means empty. Save version remains 4 and battle rules version remains 2.

Canonical behavior is recorded in [production](../../design/bible/06-progression-and-production.md#saved-production-plans-december-2-2026-f24).

## Executed verification

Environment: Linux x64, Node 24.22.3, npm 11.19.1, real disposable PostgreSQL 18.7, task-local Chromium 158.0.8127.0 via the existing `PLAYWRIGHT_EXECUTABLE_PATH` option. No tracked browser dependency or runtime service was added. GitHub Actions remains disabled.

| Check | Observed result |
|---|---|
| `vitest run tests/unit/production-plans.test.ts tests/unit/presets.test.ts tests/unit/queue.test.ts tests/unit/activities.test.ts tests/unit/meals.test.ts` | 61/61 pass across five files, including 13 new plan cases. |
| `node tools/test.mjs integration production-plans.test.ts` | 4/4 pass against actual PostgreSQL. |
| `node tools/test.mjs browser production-plans.spec.ts` with task-local Chromium | 4/4 pass, two cases each at 1280×800 and 390×844. |
| `npm run lint`, `npm run typecheck`, `npm run build` | Pass. The first browser attempt stopped at a new test-helper UUID type inference error; an explicit string parameter corrected it before the successful browser run. |
| `npm run lab:content` | Pass, unchanged canonical content. |
| `npm run lab:smoke` | Four scenarios, 34 assertions pass. These are existing behavioral recovery/cap checks, not new balance measurements. |
| `python3 tools/repo.py docs check`, `docs budget --strict` | Pass. |
| `python3 tools/validate_migration.py`, `git diff --check` | Pass. The migration command checks the repository source-migration inventory, not player-save behavior. |

The focused unit/build checks were repeated after making stale saved-order errors actionable and adding the continuous/full-queue case. The four database and four browser passes preceded that final error-text refinement. The integrator must rerun required checks, including browser acceptance, on the final integrated head. This lane does not claim the complete registered gate or final merge has run.

### Guarantees exercised

- Saving after partial completion keeps original quantities and no worker/timing/progress state; save/rename/delete leave live work intact.
- Applied work matches equivalent manual commands, including original finite quantities, maker signature, continuous orders and the five-waiting-order bound.
- Direct mutating-dispatch failures leave the original state unchanged, not merely the functional wrapper's input clone. Later locked recipes, malformed references, unsupported battles, aptitude/ownership/formation/breeding/capacity restrictions and cross-skill Bud queues are rejected.
- Other workers are never displaced by applying a plan. Pending completed rewards survive full storage and deliver when room opens. Missing inputs recover and produce the same state through offline reconciliation and foreground check-ins.
- Version 1–4 saves without plans remain loadable; new plans survive JSON reload and time advancement. Existing full representative-save coverage remains an integration gate.
- Real API tests cover authentication, account isolation, forged-field rejection, restart persistence, one receipt for concurrent duplicate requests, no duplicated orders/output on later retries, failed-receipt replay, and a new command ID after prerequisites change.
- Browser tests exercise creation, inspection, naming, reload, eligible Bud selection, locked-content explanation, application confirmation/cancellation, deletion, focus return and viewport overflow. New UI screenshots were retained in ignored Playwright output and visually inspected.

## Limits and continuation

This is one worker at a time, three saved configurations, and only the existing gather/craft orders. It has no conditional workflow language, automatic purchasing, multi-worker orchestration or new scheduler. Application intentionally refuses another worker's skill assignment instead of automatically replacing it. Human usability/enjoyment and physical-device/LAN observations are not claimed by the browser tests.

Next exact action: review this lane's diff, integrate against the current verified base, rerun the required exact-head rules/database/browser checks, then publish and merge through the normal authorized PR process. Source owners: `src/game/production-plans.ts`, the existing command/type validators, `tools/mcp-schemas.ts`, and `src/ui/production-plans.tsx` wired into `ProductionPanel`.
