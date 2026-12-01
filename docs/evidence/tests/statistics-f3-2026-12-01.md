# Evidence — Statistics page and completion log (F3) — 2026-12-01

**Status:** IMPLEMENTED and verified locally. **Kind:** TEST. **Issue:** [F3 #64](https://github.com/silveralcid/Idle-Buds/issues/64). **Branch:** `fnd/f3-statistics`.

## Outcome

A `#statistics` page (Account navigation group) shows a completion log, skill levels and lifetime totals. It is derived only from existing save fields and the catalog: no new game state, no save change, no balance change, no dependency.

Model: `src/ui/statistics-model.ts` (beside the other panel models; it is a presentation roll-up that no rule reads, so it is not in `src/game/`). Panel: `src/ui/statistics.tsx`.

## Completion definitions

Every total comes from the catalog. Overall is the plain mean of the category percentages, rounded down; each percentage is rounded down.

| Category | Done | Total |
| --- | --- | --- |
| Species discovered | species with a `speciesLog` record or owned now | `SPECIES` |
| Skill levels | per skill, levels above 1 up to its content cap | per skill, cap minus 1 |
| Zones unlocked | `unlockedZones` | `ZONES` |
| Recipes discovered | `discoveries` | `DISCOVERIES` |
| Challenges cleared | challenges with at least one clear | `CHALLENGES` |
| Titles earned | the same clears, one title per challenge | `CHALLENGES` |

Skill content cap = the highest level any node, recipe, upgrade rank or (combat skills) gear piece asks of that skill. Today: Crafting 25, other production skills 22, Melee/Ranged/Resonance 22, Vitality none (shown as level only, excluded from the percentage). It is not 99. The Crafting row notes that gear roll mastery caps at level 41; it is not a separate category, since it would double-count Crafting. Total level is a plain informational sum; there is no combat level or power score.

## Left out (not derivable without new state)

- Gear recipes crafted at least once: the save keeps only a total `crafted` counter, not per-recipe history.
- Trades and market totals: not tracked in the save.

## Checks (local, Windows, Node 24)

- `npm run typecheck`: pass. `npm run lint`: pass.
- `npx vitest run tests/unit/statistics-model.test.ts`: 4 tests pass (fresh account, content caps, prepared fixture, each entry counted once).
- Browser: `tests/e2e/statistics.spec.ts` against an isolated temporary PostgreSQL and a production build: 2 passed (one test in each of the desktop and narrow projects). Checks the heading, completion log rows, no horizontal scroll and no page error.
- The registered gate and full suites were not run (shared machine). Gameplay feel is not claimed.
