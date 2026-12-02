# Runtime game data

The version-one catalog in `catalog.ts` is original MVP content. Stable IDs connect 15 species, four affinities, three zones and three progression tiers. Seven production tracks share gathering or recipe definitions. Four Tender combat tracks have separate XP. The rules use explicit catalog requirements for access, timers, capture supplies, gear and permanent upgrades.

The durations, prices, drops, rates, staff limits and balance values are provisional playtest inputs. Runtime data does not import research snapshots, proprietary content or legacy code.

## Reusing the idler foundations

The scheduler, command validation, inventory, progression and save/replay rules read all content from `catalog.ts`. A different game on the same loop is a data edit, not a rules edit.

Change by editing data only: items, gather nodes, recipes (any number of inputs, item or gear output), gear, species, zone names and encounters, upgrade costs, food, capture items, bonus drops and the starting zone and capture item (`STARTING`). Rules read these tables; none names an Idle Buds item or recipe except the points below.

The `CATALOG` facade also references the existing ability, challenge, skill, affinity and clan-goal registries for validation and discovery; these remain their original definitions.

One seam was moved: `createPlayer` used to hard-code the starting zone `earth` and capture item `capture-kit`. They are now `STARTING` in `catalog.ts`, with identical Idle Buds values, and the zone win counters follow the `ZONES` keys. `validateContent` checks `STARTING`.

Intentionally game-specific, not data-driven:
- The `ZoneId` union (`earth`, `glassreach`, `hollowtide`), skills, upgrade keys and the `brood-tonic` item id used by breeding. An alternate catalog renames them but keeps the keys.
- Combat, abilities, breeding, market, clans, ranked play and challenges.
- Frozen save migrations, which keep Idle Buds literals so catalog tuning cannot change old saves.
- Clan goal items, market stock, `ITEM_ROLE` and UI copy.

`tests/fixtures/alternate-catalog.ts` is a test-only catalog with different items, three recipes (two inputs, a level gate, gear) and renamed zones. `tests/unit/alternate-catalog.test.ts` swaps it in with `vi.mock` and runs a gather, craft, level-up and queue journey, command validation, inventory checks, offline partition equality, save round trip and the content validators. It does not prove balance, combat or a second game launch.


## Content authoring checks

Run `npm run lab:content` after editing definitions. The existing validator checks required text, stable IDs, registry references, supported techniques/signatures, positive durations and quantities, attainable skill requirements, encounter waves, first-clear/repeat reward contracts, upgrade costs and clan contribution targets. Malformed in-memory definitions return contextual findings instead of crashing traversal. The current content and the alternate test catalog must both pass.

Material reachability includes gathering, bonus drops, patrol wins, recipe inputs/outputs and challenge rewards. A first-clear grant can make a material reachable without providing repeatable supply. Zone prerequisite cycles and species absent from reachable encounters fail validation. These are static authoring checks, not proof of combat wins, sufficient quantities, progression pacing or human enjoyment. Duplicate declared IDs and registry-array entries are rejected; object keys overwritten before the validator runs cannot be recovered, so TypeScript's source-level duplicate-property checks still matter.

The alternate fixture deliberately omits the game-specific challenge and clan content. It exercises the shared production loop; it is not qualification of those omitted feature families in another game.

## Item relationships

`item-index.ts` derives gathering, recipe inputs/outputs, challenge first-clear/repeat rewards, clan contributions, equipment requirements, upgrades, capture devices and food uses from their owning definitions. Enhanced breeding retains its existing explicit `brood-tonic` rule. New challenge or clan definitions participate without a second relationship list.

The existing item detail view labels one-time rewards, repeatable production, victory/chance conditions and optional clan/breeding consumption. First-clear availability uses the permanent record, including timestamp zero. Purchases use the current world snapshot: General store stock is distinct from player offers, own listings are excluded, and affordability/storage/trading requirements remain visible. Without world data, market supply is unknown. These views explain options and link to existing gameplay pages; the authoritative commands still decide whether an action succeeds when submitted.
