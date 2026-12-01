import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import type { Pool } from 'pg'
import { createPlayer } from '../src/game/index.ts'
import { COMBAT_SKILLS, SPECIES, ITEM_DEFINITIONS, PRODUCTION_SKILLS, SKILLS } from '../src/data/catalog.ts'
import { xpForLevel } from '../src/game/xp-curve.ts'
import { recordSpecies } from '../src/game/collection.ts'
import { addBud, rollGenetics } from '../src/game/breeding.ts'
import { eventRandom } from '../src/game/random.ts'
import type { GameState, ProductionSkill } from '../src/game/types.ts'
import { assertTestDatabase } from './database-guard.ts'

export const FIXTURE_PASSWORD = 'Local-playtest-only-2026'

export function progressedFixture(name: string, now: number): GameState {
  const state = createPlayer(name, now, `fixture-${name}`)
  // Midgame: every tier-three recipe and node (production level 25) is open; combat stays at level 6 as before.
  for (const skill of SKILLS) state.xp[skill] = xpForLevel(PRODUCTION_SKILLS.includes(skill as ProductionSkill) ? 25 : 6, 'tender')
  state.coins = 1_000
  state.unlockedZones = ['earth', 'glassreach', 'hollowtide']
  state.discoveries = ['tide-resonator']
  state.upgrades = { tool: 1, worker: 2, storage: 1, remote: 0 }
  state.inventory = Object.fromEntries(Object.keys(ITEM_DEFINITIONS).map(id => [id, 30]))
  state.stats.catches = 6
  state.stats.gathered = 100
  state.stats.crafted = 20
  state.stats.battles = 30
  state.stats.wins = 30
  state.stats.zoneWins = { earth: 10, glassreach: 10, hollowtide: 10 }
  for (const id of ['pebbleback', 'coilbit', 'spriglet', 'tinwhisker', 'shardram', 'kelpkeeper']) {
    addBud(state, id, rollGenetics(SPECIES[id], eventRandom(state, `fixture-${id}`)))
    recordSpecies(state, id, 'caught', now)
  }
  // The first two are a compatible pair for testing primary-parent inheritance.
  state.buds[0].sex = 'Female'
  state.buds[1].sex = 'Male'
  state.formation = [state.buds[2].id, state.buds[3].id]
  return state
}

/**
 * A progressed account fielding exactly these species in this order, every Bud and combat skill at `level`,
 * with a basic weapon and armor equipped. The save seed follows `name`, so names give independent seeded samples.
 */
export function preparedFixture(name: string, now: number, species: string[], level: number): GameState {
  const state = progressedFixture(name, now)
  for (const skill of COMBAT_SKILLS) state.xp[skill] = xpForLevel(level, 'tender')
  state.buds = []
  state.activities = {}
  state.formation = species.map((id, index) => {
    addBud(state, id, rollGenetics(SPECIES[id], eventRandom(state, `prepared-${index}`)))
    recordSpecies(state, id, 'caught', now)
    const bud = state.buds[state.buds.length - 1]
    bud.xp = xpForLevel(level, 'bud')
    return bud.id
  })
  state.equipment = [
    { id: 'gear-prepared-weapon', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'gear-prepared-armor', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
  ]
  state.loadout = { weapon: 'gear-prepared-weapon', armor: 'gear-prepared-armor' }
  return state
}

export async function seedPlaytest(pool: Pool, databaseUrl: string, reset = false) {
  assertTestDatabase(databaseUrl)
  const client = await pool.connect()
  try {
    const target = await client.query('SELECT current_database() AS name, host(inet_server_addr()) AS address')
    if (target.rows[0].name !== 'idle_buds_test' || !['127.0.0.1', '::1'].includes(target.rows[0].address)) {
      throw new Error('Connected database is not the expected loopback idle_buds_test target')
    }
    await client.query('BEGIN')
    if (reset) await client.query('TRUNCATE accounts, clans, store_stock CASCADE')
    const passwordHash = await hash(FIXTURE_PASSWORD, 12)
    for (const username of ['alpha', 'beta', 'fresh']) {
      const id = randomUUID()
      const inserted = await client.query(
        'INSERT INTO accounts(id,username,password_hash) VALUES($1,$2,$3) ON CONFLICT(username) DO NOTHING RETURNING id',
        [id, username, passwordHash],
      )
      if (inserted.rowCount) {
        const state = username === 'fresh' ? createPlayer(username, Date.now(), `fixture-${username}`)
          : progressedFixture(username, Date.now())
        await client.query('INSERT INTO players(account_id,state) VALUES($1,$2)', [id, state])
      }
    }
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error }
  finally { client.release() }
  console.log(`Local disposable fixture accounts: alpha, beta, fresh. Password: ${FIXTURE_PASSWORD}`)
  console.log('Existing fixture progress is preserved unless --reset is explicitly supplied.')
}
