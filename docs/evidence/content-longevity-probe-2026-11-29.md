# Content-longevity pacing probe (2026-11-29)

**Status:** local simulation evidence. This is not human evidence. Source: `main` at `1b2fd88` (the rules are unchanged on the audit branch). Environment: Linux container, Node 22.23.5, installed with `npm ci --ignore-scripts --engine-strict=false`. The project normally requires Node 24.22.3. The same environment reproduced the recorded onboarding baseline exactly (29 s median, 58 s p90, 87 s max), which supports comparability. Owner of conclusions: the [gameplay roadmap](../plans/active/gameplay-roadmap.md).

## Question

How long does an *active* player take to see all the MVP content? "All content" here means three zones and 15 species, using the shipped rules and no market.

## Method

The scratch probe below drives the real `createPlayer` / `applyCommand` / `advance` rules. It checks in every 30 simulated seconds and never reads RNG or hidden genetics. Its policy:

1. Target the lowest unlocked zone that still has uncaught species.
2. Set the capture filter to "new species only" with that zone's kit tier.
3. Recursively craft or gather the kit chain. Battles supply Portal Dust; it trains a skill when a node or recipe is level-gated.
4. Put each caught Bud on its best gathering node, one per skill.

It never equips gear, sets a formation, breeds or uses food. It is therefore a **crude, slower-than-optimal** player. Human reading and navigation time is not modelled.

## Results (3 seeds)

| Milestone | greedy-0 | greedy-1 | greedy-2 |
| --- | --- | --- | --- |
| First catch | 2:00 | 2:00 | 2:00 |
| Glassreach unlocked | 2:30 | 2:30 | 2:30 |
| All 5 Earth species | 8:30 | 12:00 | 10:00 |
| Hollowtide unlocked | 18:30 | 19:00 | 23:00 |
| All 6 Glassreach species (incl. Rare Beaconorb) | 30:00 | 34:00 | 52:00 |
| **All 15 species** | **1:31:30** | **1:30:30** | **1:42:00** |
| Battles won / fought | 59 / 101 | 76 / 119 | 160 / 162 |
| Highest skill level at completion | Melee 15 | Melee 16 | Melee 22 |

At completion every production skill is level 5–8. All gates are passed, and the remaining 91–94 levels of each track unlock nothing. Hollowtide is the only place the ungeared, formation-less Tender lost a meaningful share of battles. That shows *some* PvE difficulty exists there, but a player who equips gear erases it (see G3 in the roadmap).

## Interpretation

- The design target of "first Bud within approximately five minutes" is met with margin.
- The entire MVP collection and zone journey takes about **1.5–1.7 hours of active play** for a naive policy. A human optimizing with gear and Bud workers is plausibly faster, while UI reading time pushes the other way. Unmeasured.
- Zone access uses OR conditions (`unlockEligibleZones`): production level 3 or 5 in *any* skill unlocks the next portal. Mining alone opens Glassreach in about one minute and Hollowtide in about 3.5 minutes (an earlier probe variant that only mined). The portal journey is not a goal, and the combat-win requirement is irrelevant.
- After the collection is complete, the only remaining progression is numeric (G4/G6). Idle output already exceeds every sink, so the long tail of an idle game is currently empty.

## Limits

This uses one naive policy and three seeds. There is no market, no breeding and no human time. Results bound the content *volume*; they do not measure fun. Rerun after the WP2/WP3 retunes as the before/after comparison.

## Reproduction

Save the script outside the repository and run `node greedy.mjs <repoRoot> <seed> [horizonMs]` from any directory.

```js
// Scratch probe: a greedy "see everything" active player. Not repository code.
// Usage: node greedy.mjs <repoRoot> <seed>
const root = process.argv[2]
const seed = process.argv[3] ?? 'greedy-0'
const g = await import(`${root}/src/game/index.ts`)
const { SPECIES, ZONES, NODES, RECIPES } = await import(`${root}/src/data/catalog.ts`)
const { levelForXp } = await import(`${root}/src/game/progression.ts`)

let now = 0
let state = g.createPlayer('Greedy', now, seed)
const milestones = {}
const mark = (key) => { if (!(key in milestones)) milestones[key] = Math.round(now / 1000) }
const tryCmd = (command) => { try { state = g.applyCommand(state, command, now).state; return true } catch { return false } }
const inv = (id) => state.inventory[id] ?? 0
const zoneOrder = ['earth', 'glassreach', 'hollowtide']
const kitFor = { earth: 'capture-kit', glassreach: 'prism-kit', hollowtide: 'tide-kit' }
const STEP = 30_000
const HORIZON = Number(process.argv[4] ?? 6 * 3600_000)

while (now < HORIZON) {
  now += STEP
  state = g.advance(state, now).state
  for (const z of state.unlockedZones) mark(`unlock:${z}`)
  if (state.stats.catches > 0) mark('firstCatch')
  const owned = new Set(state.buds.map((b) => b.speciesId))
  for (const s of owned) mark(`species:${s}`)
  if (owned.size === Object.keys(SPECIES).length) { mark('allSpecies'); break }
  // Assign Buds to distinct production skills greedily (best node in their skill).
  const used = new Set()
  for (const bud of state.buds) {
    for (const skill of SPECIES[bud.speciesId].aptitudes) {
      if (used.has(skill) || !['Mining', 'Woodcutting', 'Fishing', 'Farming'].includes(skill)) continue
      const node = Object.entries(NODES).filter(([, n]) => n.skill === skill && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[skill]) >= n.level)
        .sort((a, b) => b[1].level - a[1].level)[0]
      if (!node) continue
      const current = state.activities[bud.id]
      if (current?.order?.nodeId === node[0] && current.status === 'running') { used.add(skill); break }
      if (tryCmd({ type: 'startActivity', workerId: bud.id, order: { kind: 'gather', nodeId: node[0] } })) { used.add(skill); break }
    }
  }
  // Tender: target the highest unlocked zone with uncaught species; craft its kit chain when short.
  const zone = zoneOrder.filter((z) => state.unlockedZones.includes(z))
    .find((z) => Object.keys(ZONES[z].encounters).some((s) => !owned.has(s))) ?? 'earth'
  const kit = kitFor[zone]
  tryCmd({ type: 'setCaptureFilters', filters: [{ condition: 'new', itemId: kit }, { condition: 'any', itemId: 'skip' }] })
  const tender = state.activities.tender
  const busy = tender && tender.status === 'running'
  if (inv(kit) > 0) {
    if (!(busy && tender.order.kind === 'battle' && tender.order.zoneId === zone)) tryCmd({ type: 'startActivity', order: { kind: 'battle', zoneId: zone } })
    continue
  }
  if (busy && tender.order.kind === 'craft') continue
  const producers = Object.fromEntries(Object.entries(RECIPES).filter(([, r]) => r.output.itemId).map(([id, r]) => [r.output.itemId, id]))
  function obtain(item, qty, depth = 0) {
    if (depth > 8) return null
    const recipeId = producers[item]
    if (recipeId) {
      const r = RECIPES[recipeId]
      for (const [id, q] of Object.entries(r.inputs)) if (inv(id) < q) return obtain(id, q, depth + 1)
      if (levelForXp(state.xp[r.skill]) < r.level) {
        const lower = Object.entries(RECIPES).find(([, x]) => x.skill === r.skill && x.level === 1 && x.output.itemId)
        return lower ? obtain(lower[1].output.itemId, inv(lower[1].output.itemId) + 1, depth + 1) : null
      }
      return { kind: 'craft', recipeId, count: 1 }
    }
    if (item === 'portal-dust') return { kind: 'battle', zoneId: 'earth' }
    const node = Object.entries(NODES).find(([, n]) => n.itemId === item && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[n.skill]) >= n.level)
    if (node) return { kind: 'gather', nodeId: node[0], count: Math.max(1, qty - inv(item)) }
    const target = Object.values(NODES).find((n) => n.itemId === item)
    const train = target && Object.entries(NODES).filter(([, n]) => n.skill === target.skill && state.unlockedZones.includes(n.zoneId) && levelForXp(state.xp[n.skill]) >= n.level)
      .sort((a, b) => b[1].level - a[1].level)[0]
    return train ? { kind: 'gather', nodeId: train[0], count: 5 } : null
  }
  const order = obtain(kit, 1)
  if (!order) continue
  if (busy && JSON.stringify(tender.order.kind === 'gather' ? { k: tender.order.nodeId } : tender.order.kind === 'battle' ? { b: tender.order.zoneId } : {}) === JSON.stringify(order.kind === 'gather' ? { k: order.nodeId } : order.kind === 'battle' ? { b: order.zoneId } : { c: 1 })) continue
  tryCmd({ type: 'startActivity', order })
}
const levels = Object.fromEntries(Object.entries(state.xp).map(([k, v]) => [k, levelForXp(v)]))
console.log(JSON.stringify({ seed, simulatedHours: +(now / 3600_000).toFixed(2), milestones, catches: state.stats.catches, battles: state.stats.battles, wins: state.stats.wins, coins: state.coins, levels }))
```
