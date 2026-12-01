# Evidence — Notification preferences (F9) — 2026-12-01

**Status:** IMPLEMENTED and verified locally. **Kind:** TEST. **Issue:** [F9 #78](https://github.com/silveralcid/Idle-Buds/issues/78). **Branch:** `fnd/f9-notification-prefs`.

## Outcome

Settings has a Notifications section: "Mute all notifications" and one checkbox per journal kind (skill level-ups, bud level-ups, zones unlocked, new species recorded, eggs hatched, first challenge clears, maximum-bonus gear), with a note that the Journal always keeps every entry. Toasts skip muted kinds; the Journal page is unchanged. Defaults: nothing muted. Logic: `src/ui/journal-notify.ts`; storage: `journalMuted` in client preferences (`src/ui/preferences.ts`).

## Decisions

- Reset: "Reset interface preferences" keeps muting, like the seen marker. It resets layout and presentation; muting is a deliberate notification choice visible in the same dialog, and a surprise un-mute is worse than a visible persisting one.
- Seen: muted entries count as seen. The marker advances only across a run of muted entries directly after it, so an unmuted toast still waiting is never hidden. Unmuting later does not replay entries that arrived while muted. Edge: a faded but undismissed unmuted toast holds the marker until the Journal is opened or it is dismissed.
- Older stored preferences without `journalMuted`, or with unknown kinds, load as nothing muted.

## Checks (local, Windows, Node 24)

- `npm run typecheck`, `npm run lint`: pass.
- `node tools/test.mjs unit journal-notify`: 6 tests pass (filter, seen advance, parsing, old-data loading).
- Browser (real PostgreSQL, Chromium) `notifications.spec.ts`: pass on desktop and narrow. It mutes Skill level-ups, performs a real Mining level-up, asserts no toast and the Journal entry.
- `journal.spec.ts`: 2 pass. `shell-controls.spec.ts`: 5 pass on each project.
- Full suites: covered by the registered gate on the delivered head (receipt in the PR). No gameplay or fun claim.
