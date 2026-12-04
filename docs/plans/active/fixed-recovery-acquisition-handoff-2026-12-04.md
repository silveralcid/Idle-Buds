# Fixed-plan recovery and acquisition handoff, December 4, 2026

**Status:** #192 implementation, affected qualification and source review complete; exact-tree delivery next. F59 implementation/acceptance authored, awaiting actual-base qualification.
**Base:** `baa2c2666d0f67ba66a9f85c6786e4b94cdd82a4`.
**Order:** [recovery #192](https://github.com/silveralcid/Idle-Buds/issues/192), then [F59 #193](https://github.com/silveralcid/Idle-Buds/issues/193).
**Integrator:** root alone owns Git/GitHub, docs/evidence and serialized runtime wrappers.

## Outcomes and bounds

#192 restores visible local Cancel after an unconfirmed fixed-plan save or production-floor edit. Two remaining controls in the shared batch/chain save form and floor editor use the gameplay-disabled state while native dialogs block background Retry. Escape already works; completed #188 covers different controls. Reproduce first, then remove only these two Cancel bindings. Keep Back, Save, draft restrictions, commands, authoring conflicts, modal behavior and immutable UUID/payload receipts unchanged. Dismissal does not undo a submitted request.

F59 carries the acquisition inspector's canonical recipe and finite 1–10,000 cycles into ordinary production preparation through `#<skill>/<recipe>/cycles/<count>`. Current links drop the count and initialize Quantity 1. This is a new convenience, not unfinished F34 acceptance. Production-local parsing retains legacy links, default Tender, finite mode and unchecked Maker signature. Polling preserves edits; manual recipe selection consumes the seed and resets ordinary defaults, including the initially prepared recipe. Reload/changed route initializes its own seed. Invalid prepared routes expose unavailable intent and clear/manual recovery without substituting a recipe; invalid acquisition input offers no prepared link.

Navigation never submits a command. Existing material/worker/requirements controls, explicit Make/Queue, work consequences and original-request recovery apply. Do not transfer stock targets, owned rolls, workers, upstream choices, maker or continuous mode. Save schema 4, battle rules 2, migrations, dependencies, scheduler and content/balance remain unchanged. Broader #135/#136, C05, LAN and human/device acceptance retain separate status. No deployment, spending or Actions.

## Exclusive lanes

| Owner | Worktree and exclusive paths |
| --- | --- |
| deletion_acceptance | `Idle-Buds-fixed-plan-reserve-recovery`: new `tests/e2e/fixed-plan-reserve-recovery.spec.ts`; then independent F59 review |
| continuation_opportunity | `Idle-Buds-acquisition-production-intent`: `src/ui/acquisition.tsx`, `src/ui/production-model.ts`, `src/ui/activities.tsx`, `tests/unit/production-acquisition-handoff.test.ts` |
| continuation_preservation | F59 worktree: new `tests/e2e/production-acquisition-handoff.spec.ts`; independent #192 review |
| root | #192's two runtime bindings after reproduction; all docs/evidence, services and Git/GitHub/integration |

Branches are `fix/fixed-plan-reserve-recovery` and `feat/acquisition-production-intent`. F59 starts at the recorded base and normally merges actual #192 main before qualification. Root serializes database/browser wrappers with `VITEST_MAX_WORKERS=1`.

## Checkpoints

1. Preserve fresh genuine LAN prerequisite evidence. Do not repeat broad suites to rediscover missing interface enumeration.
2. Commit #192 browser cases with unchanged application source. Reproduce batch/chain/floor disabled Cancel in both viewports, retaining Escape controls and failed artifacts.
3. Apply the two-control correction, run affected browser and registered static checks. Assert disabled mutation controls, local dismissal, identical Retry UUID/payload and whole-state preservation. A later authenticated rename/floor edit distinguishes receipt replay from re-execution.
4. Independently review #192 source, tests, screenshots and evidence; publish/fetch the exact reviewed tree and normally integrate.
5. Normally reconcile F59 to actual main. Qualify exact inspector/material handoff, unchanged state, invalid/locked/legacy routes, seed lifetime/polling, explicit command identity, queue preservation and authoritative refusal/recovery. Run affected automated/browser and applicable registered checks; inspect matching screenshots.
6. Complete independent F59 source/evidence review, canonical owners and docs/link/strict-budget checks. Publish/fetch exact tree, normally integrate, verify parents/tree and clean main; update #192/#193/#6/#120 and complete this plan.

Failed attempts retain their source labels. No unexecuted full-suite, LAN or physical result is implied. Stop after these selected outcomes and applicable acceptance; no F60 is selected.

## #192 qualification checkpoint

Clean unchanged-application `c456fec` reproduced six disabled-Cancel failures with four passing Escape controls. Corrected `198d597` changes only two Cancel bindings and passed 50 affected browser cases, 25 per viewport, plus registered lint/typecheck/build. Tests remain identical. Independent source/fixture review found no blocker; six corrected pending-dialog screenshots were inspected. The [receipt](../../evidence/tests/fixed-plan-reserve-recovery-2026-12-04.md) owns commands, source boundaries, failed baseline, preservation claims and 16 artifact hashes including three native logs. #192/#6 own final reviewed/published/merged identities.
