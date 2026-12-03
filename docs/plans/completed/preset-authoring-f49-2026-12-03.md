# F49 execution: independently author formation presets

**Status:** implementation, independent review and affected/combined qualification complete; #161/#6 own exact publication and integration. The full registered result remains FAIL_OR_BLOCKED solely for the two genuine LAN prerequisite failures.
**Owner:** root, sole integration writer.
**Issue / branch:** [#161](https://github.com/silveralcid/Idle-Buds/issues/161), `prod/f49-preset-authoring`.
**Development base:** live main `6ff42fc6c63dfbae7d264fdd7f2617dd63d991da`. F48 #160 integrated through PR #162 at `568ad62632f99d5d8224a85e35ad5ffa1d4ec009`. Root normally merged that actual main as `ac1350909fbf0dbe558d63b071d8ee4f1adfa9b9` before qualification. F49's reviewed implementation/tests remain byte-identical to frozen `04497d95b02b456aaa505aad6294b365c9604ad5`; no merge conflict or runtime correction was needed.

## Scope and reuse

Create/edit one of three existing formation presets without configuring the live lineup or loadout first. Keep zero to five explicitly owned Buds, ordered through add/remove/reorder/remap, and actual owned weapon/armor references or unequipped. Preserve capture-current, rename, clear and separate apply. Preview and Cancel are local; polling retains edits. A bounded selected-slot snapshot rejects concurrent overwrite.

Saving validates shape, name, unique/count limits and current ownership/correct equipment slots. Temporary commitments, patrols, full storage and skill-locked owned gear prevent application when existing rules say so, but do not prevent preparation. Unavailable saved references require explicit removal/remapping on edit. Save changes only selected intent after normal reconciliation, never live lineup/loadout, partial work, pending output, breeding, escrow or ranked defense.

Adapt current preset storage/application, command transactions/receipts, F41's bounded conflict precedent, existing Modal and owned-asset labels. A localized requirements extraction shares application checks with a supplied draft without writing a temporary slot. No external component is justified for this small consumer. No saved shape, migration, battle rules, scheduler, dependency, content, balance, optimization or win prediction changes.

## Exclusive lanes

| Owner | Responsibility |
| --- | --- |
| root | Scope/docs/evidence, independent core/UI review, all runtime wrappers and Git/GitHub integration |
| next_connected_gap | Preset authority, localized requirements extraction, command/MCP contracts |
| next_production_gap | Formation preset entrypoints and focused local editor |
| finite_gather_tests | Independent unit/PostgreSQL/browser cases after F48 test source freezes |

Root serializes DB/browser/fixed-port tools with `VITEST_MAX_WORKERS=1`. Preserve other worktrees and source-bound earlier results. No further packet is selected.

## Acceptance and delivery

Verify literal intent and empty-solo cases, strict malformed/extra/duplicate/limit/foreign/wrong-slot rejection, busy/locked/full-storage preparation and all-live-state preservation after reconciliation. Cover selected-slot conflict versus other-slot independence, asset ownership races, detached input arrays, existing atomic apply/manual equivalence and ranked defense preservation. Real PostgreSQL must exercise persistence/restart, isolation, retries and competing updates. Desktop/narrow input must create/edit/reorder/preview/cancel/save during patrol/reload/separately apply, preserve polling drafts, reject stale edits and explicitly repair missing references.

Clean reconciled source `aa0ea240962da3ba81778f41cf07d840df914c42`, tree `b409c163d784b28906ad8029731bea354b5ffd0d`, passed 112 affected unit/real PostgreSQL/server/MCP tests and 38 desktop/narrow browser cases. The combined registered run `20261203T162922Z-07fa6d6b` passed 918 automated tests across 87 files and all 270 ordinary browser cases, 135 per viewport; two LAN cases failed at genuine interface enumeration before gameplay. All other selected registered slots passed; Lab four cases/34 assertions, content no errors/warnings, helpers 79/79. No implementation or test correction was needed. The [F49 receipt](../../evidence/tests/preset-authoring-f49-2026-12-03.md) binds exact commands, source, results, hashes and coverage limits.

Final documentation changes preserve tested runtime and tests. Publish the exact reviewed tree, fetch/compare head and base, normally merge, confirm integrated tree, then update #161/#6 and the existing continuation. LAN #120 and physical/human acceptance remain separate. A normal revert removes authoring while compatible saved presets and legitimate progress remain. No further packet is selected.
