# F32: atomic multi-worker production setups

**Date:** 2026-12-02. **Issue:** [#121](https://github.com/silveralcid/Idle-Buds/issues/121).
**Implementation:** `fnd/f32-production-setups`, candidate
`e6de563fa5fbc6ec8f7fc2ffd03eb9b7f71b6925`, based on
`8cc7157150d57846a84b4210ce1a75f829a34d16`.
This receipt is a later documentation-only addition. Integration is recorded by
the PR and master tracker, not assumed from local acceptance.

## Delivered contract

The production screen adds three named setup slots. Players explicitly select
1–4 current workers, save their configured gathering/crafting orders and queues,
rename or delete the saved setup, and map each entry to a current worker before
confirming application. Counts and maker signatures are retained; partial cycle
progress, completed orders and rewards are not copied into intent. Individual
production plans remain available and unchanged.

The whole mapping is rehearsed through the existing `startActivity` and
`queueActivity` rules on a private state copy. All orders must pass before any
selected live activity is replaced. Explicit selected-worker swaps are allowed;
duplicate workers, duplicate Bud skill lanes and displacement of an unselected
worker are rejected. Ownership, formation/breeding commitments, capacity,
aptitude, earned skill levels, discoveries and queue restrictions reuse their
existing owners. Missing input and storage/pending-output limits produce normal
waiting assignments. Application neither reserves nor consumes ingredients and
does not claim or discard completed output.

Optional `productionSetups` is additive in save version 4; battle rules remain
version 2. Persistence and duplicate-command handling use the existing
authenticated command transaction and receipt path. No SQL migration, scheduler,
balance values, production durations or release catalog changed.

Primary paths: `src/game/production-setups.ts`, `src/ui/production-setups.tsx`,
command/type/validation owners, and `tools/mcp-schemas.ts`. The existing plan
module exposes its capture/validation helpers; its UI only mounts the sibling
setup section. No new runtime dependency was added.

## Fresh verification

All commands ran in the task-local Chat Mode worktree. Source matched the
candidate above; the final browser run began after the candidate commit with no
tracked changes. Vitest used `VITEST_MAX_WORKERS=1` to preserve database isolation.

| Check | Observed result | Scope |
|---|---|---|
| `npm run lint` | PASS | Runtime, tools and tests |
| `npm run typecheck` | PASS | Registered TypeScript build checks |
| `npm run build` | PASS | Production Vite build |
| `VITEST_MAX_WORKERS=1 node node_modules/vitest/vitest.mjs run tests/unit/production-setups.test.ts tests/unit/production-plans.test.ts tests/unit/queue.test.ts tests/unit/activities.test.ts` | PASS: 48 tests, 4 files | 15 setup cases plus affected plan/queue/activity regressions |
| `VITEST_MAX_WORKERS=1 node tools/test.mjs integration production-setups.test.ts production-plans.test.ts` | PASS: 8 tests, 2 files | 4 setup cases plus existing plan persistence/command regressions; real PostgreSQL |
| `PLAYWRIGHT_EXECUTABLE_PATH=<qualified Chromium> VITEST_MAX_WORKERS=1 node tools/test.mjs browser production-setups.spec.ts production-plans.spec.ts` | PASS: 10 cases | 3 setup and 2 existing plan cases at each viewport |
| `git diff --check` | PASS | Candidate patch whitespace |
| `python3 tools/repo.py docs check` and `python3 tools/repo.py docs budget --strict` | PASS | Documentation-only receipt addition |

Runtime: Node 24.22.3, PostgreSQL 18.7 disposable databases, Chromium 158.0.8127.0.
The browser path was
`/workspace/scratch/124b994164cf/idle-buds/.repo-local/browser-package/extracted/chromium`.
The repository wrapper built the real client, ran the authenticated Fastify
server, and isolated desktop and narrow projects in separate databases/ports.
Viewports were 1280×800 and 390×844. No tests were skipped or weakened.

## Behavioral evidence

- Independently sequenced manual stop/start/queue commands equal setup application,
  including configured counts, a partial-cycle restart, one unrelated worker,
  inventory and pending output. Selected swaps also pass in reversed entry order.
- Rejection tests call both the cloned command wrapper and the mutating dispatcher,
  then compare the entire original state. A locked later queued recipe cannot
  partially replace an earlier valid entry. Invalid mappings, prerequisites,
  capacity, commitments and queue shapes have negative coverage.
- Full Tender-plus-three-Bud configuration passes. Replacing an occupied selected
  slot is legal; assigning an extra unselected worker at capacity is rejected.
- Original quantities remain after partial completion. Save intent is cloned,
  malformed/retired references reject safely but remain deletable, versions 1–4
  without the optional field load normally, and JSON reload retains new intent.
- Real database tests cover application restart, account/worker isolation,
  authentication, strict command shape, simultaneous identical requests with one
  receipt, mismatched reuse of the same request ID, and stable failed receipts
  after a prerequisite changes. Retrying a successful application after production
  completes does not replay it.
- Pending Tender and Crafting rewards survive full storage and application.
  Freeing disposable-fixture space then produces exactly two new capture kits and
  the one pending kit, preserves two pending fiber, and keeps unrelated paused
  work. Online check-ins and one offline reconciliation match exactly through the
  real database path, excluding account names.
- Actual browser interaction covers fresh-account empty state, explicit selected
  capture, rename, reload, unavailable and duplicate mappings, wrong aptitude,
  unselected skill conflict, cancel with zero commands/state changes, a locked
  later blueprint, changing prerequisites while the dialog is open, pending output,
  confirmation and deletion. Missing saved workers retain the unavailable option
  until explicitly remapped; they never fall back to Tender. Existing individual
  plans retain their state and browser behavior.
- Four screenshots were inspected: setup lists and application dialogs at both
  viewports. Text and controls wrap within the narrow layout; the longer narrow
  dialog scrolls to confirmation. Browser checks assert no horizontal overflow.

Raw logs and screenshots are under ignored `.repo-local/f32-*.log` and
`.repo-local/playwright-results/` in the worktree. The root integration agent
independently inspected the exact candidate's clone/rehearsal, mappings, swaps,
unselected activity/pending protection and stale mapping UI; no blocker was found.

## Limits and next action

No failed implementation checks occurred in this lane. The general dependency,
content, Lab, restore and full-suite gates were not rerun here; root owns the
combined integration checkpoint. Existing foundation receipts are historical,
not substitute evidence for this candidate. No human gameplay, physical phone,
controller, home LAN, commercial release or public deployment is claimed.

LAN issue [#120](https://github.com/silveralcid/Idle-Buds/issues/120) remains separate:
runtime qualification observed `os.networkInterfaces()` fail with
`uv_interface_addresses` error 1. No interface or LAN acceptance was manufactured.

The root integration writer must reconcile the minimal production-plan UI mount
with subsequent F28/F29 changes, update the owning production contract and tracker,
verify the published source and integration base, and integrate only after the
affected merged workflow is accepted. Saving setups does not yet provide an editor
for arbitrary intent; players configure ordinary work first, then capture it.
