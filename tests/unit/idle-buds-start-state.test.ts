import { describe, expect, it } from 'vitest'
import { createPlayer } from '../../src/game/index.ts'

describe('Idle Buds starting state', () => {
  it('is byte-identical to the pre-STARTING output for a fixed seed', () => {
    // Captured from createPlayer('Tender', 1000, 'seed-a') before the starting zone and capture item moved into catalog data.
    expect(JSON.stringify(createPlayer('Tender', 1000, 'seed-a'))).toBe('{"version":4,"name":"Tender","lastAt":1000,"zoneId":"earth","unlockedZones":["earth"],"discoveries":[],"inventory":{},"pendingRewards":{},"storageReservations":{},"coins":0,"xp":{"Mining":0,"Woodcutting":0,"Fishing":0,"Farming":0,"Cooking":0,"Crafting":0,"Synthesis":0,"Melee":0,"Ranged":0,"Resonance":0,"Vitality":0},"buds":[],"equipment":[],"eggs":[],"formation":[],"loadout":{},"activities":{},"upgrades":{"tool":0,"worker":0,"storage":0,"remote":0},"captureFilters":[{"condition":"any","itemId":"capture-kit"}],"breeding":null,"lastEncounter":null,"stats":{"catches":0,"battles":0,"wins":0,"zoneWins":{"earth":0,"glassreach":0,"hollowtide":0},"gathered":0,"crafted":0,"hatched":0,"coinsEarned":0,"coinsSpent":0},"speciesLog":{},"foodUntil":0,"seed":"seed-a","rngCounter":0,"nextId":0,"eggGenetics":{}}')
  })
})
