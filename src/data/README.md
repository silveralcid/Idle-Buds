# Runtime game data

The version-one catalog in `catalog.ts` is original MVP content. Stable IDs connect 15 species, four affinities, three zones and three progression tiers. Seven production tracks share gathering or recipe definitions. Four Tender combat tracks have separate XP. The rules use explicit catalog requirements for access, timers, capture supplies, gear and permanent upgrades.

The durations, prices, drops, rates, staff limits and balance values are provisional playtest inputs. Runtime data does not import research snapshots, proprietary content or legacy code.

## Reusing the idler foundations

The scheduler, command validation, inventory, progression and save/replay rules read all content from `catalog.ts`. A different game on the same loop is a data edit, not a rules edit.

Change by editing data only: items, gather nodes, recipes (any number of inputs, item or gear output), gear, species, zone names and encounters, upgrade costs, food, capture items, bonus drops and the starting zone and capture item (`STARTING`). Rules read these tables; none names an Idle Buds item or recipe except the points below.

One seam was moved: `createPlayer` used to hard-code the starting zone `earth` and capture item `capture-kit`. They are now `STARTING` in `catalog.ts`, with identical Idle Buds values, and the zone win counters follow the `ZONES` keys. `validateContent` checks `STARTING`.

Intentionally game-specific, not data-driven:
- The `ZoneId` union (`earth`, `glassreach`, `hollowtide`), skills, upgrade keys and the `brood-tonic` item id used by breeding. An alternate catalog renames them but keeps the keys.
- Combat, abilities, breeding, market, clans, ranked play and challenges.
- Frozen save migrations, which keep Idle Buds literals so catalog tuning cannot change old saves.
- Clan goal items, market stock, `ITEM_ROLE` and UI copy.

`tests/fixtures/alternate-catalog.ts` is a test-only catalog with different items, three recipes (two inputs, a level gate, gear) and renamed zones. `tests/unit/alternate-catalog.test.ts` swaps it in with `vi.mock` and runs a gather, craft, level-up and queue journey, command validation, inventory checks, offline partition equality, save round trip and the content validators. It does not prove balance, combat or a second game launch.
