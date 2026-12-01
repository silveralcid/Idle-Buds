import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldView } from '../../server/world-types.ts'
import { PRODUCTION_SKILLS, SKILLS, SPECIES } from '../../src/data/catalog.ts'
import { addBud, addEgg, rollGenetics } from '../../src/game/breeding.ts'
import {
  applyCommand, BREEDING_MS, budLevelForXp, levelForXp, publicState, SAVE_VERSION, xpForLevel, XP_CURVE_V1, XP_CURVE_V2,
} from '../../src/game/index.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { AdvanceSummary, Bud, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { FIXTURE_PASSWORD, progressedFixture } from '../../tools/fixtures.ts'

// Q01: representative saves written at versions 1, 2 and 3 (the shapes earlier releases stored) are loaded through
// the real API and a server restart. Conversion math is not duplicated here: old experience is expressed with the
// shipped curves (XP_CURVE_V1 / XP_CURVE_V2) and preserved levels are read back with levelForXp / budLevelForXp.

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname) || destination.pathname !== '/idle_buds_test') {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const origin = 'http://127.0.0.1:4173'
let now: number
let app: Awaited<ReturnType<typeof buildApp>>

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-11-30T10:00:00.000Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

async function register(username: string) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin, 'content-type': 'application/json' },
    payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  const entry = response.headers['set-cookie']
  const cookie = (Array.isArray(entry) ? entry[0] : entry)!.split(';')[0]
  const { rows: [account] } = await pool.query<{ id: string }>('SELECT id FROM accounts WHERE username = $1', [username])
  return { cookie, id: account.id }
}

async function load(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<{ state: PlayerView; summary: AdvanceSummary }>()
}

async function world(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<WorldView>()
}

async function command(cookie: string, input: object) {
  const response = await app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie, 'content-type': 'application/json' },
    payload: { id: randomUUID(), command: input } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<{ state: PlayerView; message?: string }>()
}

/** Old levels the saves carry: production 25, combat 6, Melee 30. Bud levels by roster index. */
const skillLevel = (skill: string) => (PRODUCTION_SKILLS as readonly string[]).includes(skill) ? 25 : skill === 'Melee' ? 30 : 6
const BUD_LEVELS = [12, 20, 7, 33, 40, 3]
const ESCROW_LEVEL = 25

interface Legacy {
  state: GameState
  worker: Bud
  escrowed: Bud
  budListing: string
  itemListing: string
}

/**
 * Builds the save a player of that release would have stored: real commands start the work order, queue and
 * breeding; later-release fields are removed; experience is on the curve of that release.
 */
function legacySave(name: string, version: 1 | 2 | 3): Legacy {
  const curve = version === 3 ? XP_CURVE_V2 : XP_CURVE_V1
  let state = progressedFixture(name, now)
  for (const skill of SKILLS) state.xp[skill] = xpForLevel(skillLevel(skill), 'tender', curve)
  state.buds.forEach((bud, index) => { bud.xp = xpForLevel(BUD_LEVELS[index], 'bud', curve) })
  const run = (input: GameCommand) => { state = applyCommand(state, input, now).state }

  if (version === 3) run({ type: 'attemptChallenge', challengeId: 'bramble-warden' })
  const worker = state.buds[4] // shardram: a Mining aptitude
  run({ type: 'startActivity', workerId: worker.id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } })
  run({ type: 'queueActivity', workerId: worker.id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 5 } })
  run({ type: 'breed', primaryId: state.buds[0].id, secondaryId: state.buds[1].id })
  addEgg(state, 'latticelark', rollGenetics(SPECIES.latticelark, eventRandom(state, 'legacy-egg')), now, 'wild')

  state.equipment = [
    { id: 'gear-legacy-weapon', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'gear-legacy-armor', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
  ]
  state.loadout = { weapon: 'gear-legacy-weapon', armor: 'gear-legacy-armor' }
  state.pendingRewards = {
    legacy: { items: { scrap: 3 }, gear: [{ id: 'gear-legacy-pending', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Strike' }] },
  }
  if (version === 3) {
    run({ type: 'savePreset', slot: 0, name: 'Duo' })
    state.mealPlan = { itemId: 'trail-stew', reserve: 1 }
  }

  // Escrow: a Bud and five Scrap sit in open listings. Escrowed Bud experience was already converted by migration
  // 003 in the database, so it is stored on the current curve whatever the owner's save version.
  addBud(state, 'breakwater', rollGenetics(SPECIES.breakwater, eventRandom(state, 'legacy-escrow')))
  const escrowed = { ...state.buds.pop()!, xp: xpForLevel(ESCROW_LEVEL, 'bud', XP_CURVE_V2) }
  const budListing = randomUUID()
  const itemListing = randomUUID()
  state.storageReservations[budListing] = { kind: 'bud' }
  state.storageReservations[itemListing] = { kind: 'item', itemId: 'scrap' }
  state.inventory.scrap -= 5

  state.version = version
  Reflect.deleteProperty(state, 'speciesLog')
  if (version < 3) {
    Reflect.deleteProperty(state, 'presets')
    Reflect.deleteProperty(state, 'mealPlan')
    Reflect.deleteProperty(state, 'challenges')
  }
  if (version === 1) {
    Reflect.deleteProperty(state, 'pendingRewards')
    Reflect.deleteProperty(state, 'storageReservations')
  }
  return { state, worker, escrowed, budListing, itemListing }
}

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe('representative existing saves reach the combined candidate intact', () => {
  it.each([1, 2, 3] as const)('loads, restarts and keeps a version %i save: ownership, progress, commitments, escrow and clan', async (version) => {
    const wallStart = Date.now()
    const name = `legacy_v${version}`
    const { cookie, id: accountId } = await register(name)
    const built = legacySave(name, version)
    const saved = json(publicState(built.state))
    await pool.query('UPDATE players p SET state = $2 FROM accounts a WHERE p.account_id = a.id AND a.username = $1', [name, built.state])
    for (const [listing, kind, itemId, instance, remaining, price] of [
      [built.budListing, 'bud', null, built.escrowed, 1, 40],
      [built.itemListing, 'item', 'scrap', null, 5, 3],
    ] as const) {
      await pool.query(
        `INSERT INTO market_listings (id, owner_id, side, asset_kind, item_id, instance_id, instance, remaining, unit_price, created_at)
         VALUES ($1,$2,'sell',$3,$4,$5,$6,$7,$8,$9)`,
        [listing, accountId, kind, itemId, instance?.id ?? null, instance, remaining, price, new Date(now)],
      )
    }
    const clanId = randomUUID()
    const clanName = `legacy clan v${version}`
    await pool.query('INSERT INTO clans (id, name, stage, progress, contributions) VALUES ($1,$2,0,12,12)', [clanId, clanName])
    await pool.query('INSERT INTO clan_members (account_id, clan_id, contributed) VALUES ($1,$2,12)', [accountId, clanId])
    await pool.query(
      `INSERT INTO clan_contributions (id, account_id, clan_id, quantity, contributed_at, item_id, stage) VALUES ($1,$2,$3,12,$4,'fiber',0)`,
      [randomUUID(), accountId, clanId, new Date(now)],
    )

    // ---- First load through the real API ----
    const first = await load(cookie)
    const after = first.state
    expect(after.version).toBe(SAVE_VERSION)
    expect(first.summary.xp).toEqual({})
    expect(first.summary.budXp).toEqual({})
    const { rows: [stored] } = await pool.query('SELECT state FROM players p JOIN accounts a ON a.id = p.account_id WHERE a.username = $1', [name])
    expect(stored.state.version).toBe(SAVE_VERSION)

    // Species log: one zero-count migrated record per owned species; unhatched eggs and escrowed Buds are not credited.
    expect(Object.keys(after.speciesLog).sort()).toEqual([...new Set(saved.buds.map((bud) => bud.speciesId))].sort())
    for (const record of Object.values(after.speciesLog)) {
      expect(record).toEqual({ caught: 0, hatched: 0, received: 0, firstAt: saved.lastAt, migrated: true })
    }

    // Progress and ownership.
    expect(after.buds.map((bud) => bud.id)).toEqual(saved.buds.map((bud) => bud.id))
    saved.buds.forEach((bud, index) => {
      const loaded = after.buds[index]
      expect({ ...loaded, xp: 0 }).toEqual({ ...bud, xp: 0 })
      expect(budLevelForXp(loaded.xp), `${bud.speciesId} level`).toBe(BUD_LEVELS[index])
      if (version === 3) expect(loaded.xp).toBe(bud.xp)
    })
    for (const skill of SKILLS) {
      expect(levelForXp(after.xp[skill]), `${skill} level`).toBe(skillLevel(skill))
      if (version === 3) expect(after.xp[skill]).toBe(saved.xp[skill])
    }
    expect(after.coins).toBe(saved.coins)
    expect(after.unlockedZones).toEqual(saved.unlockedZones)
    expect(after.discoveries).toEqual(saved.discoveries)
    expect(after.upgrades).toEqual(saved.upgrades)
    expect(after.stats).toEqual(saved.stats)
    // A pending piece may be claimed into the bag by an earlier command (v3 runs savePreset after the reward exists), so compare only the pieces that are never pending.
    const never = (gear: { id: string }) => gear.id !== 'gear-legacy-pending'
    expect(after.equipment.filter(never)).toEqual(saved.equipment.filter(never))
    expect(after.loadout).toEqual(saved.loadout)
    expect(after.formation).toEqual(saved.formation)

    // Pending rewards are never lost: each item is in the inventory or still pending, and the gear is owned or pending.
    const total = (view: PlayerView, item: string) => (view.inventory[item] ?? 0)
      + Object.values(view.pendingRewards ?? {}).reduce((count, pending) => count + (pending.items[item] ?? 0), 0)
    for (const item of new Set([...Object.keys(saved.inventory), 'scrap'])) {
      expect(total(after, item), item).toBe(total(saved, item))
    }
    if (version > 1) {
      const owned = (view: PlayerView) => [...view.equipment, ...Object.values(view.pendingRewards).flatMap((pending) => pending.gear)].map((gear) => gear.id).sort()
      expect(owned(after)).toEqual(owned(saved))
    }

    // Commitments: the Bud work order and its queue, the breeding in progress, the egg.
    const work = after.activities[built.worker.id]
    expect(work, 'Bud work order').toBeDefined()
    expect(work).toMatchObject({
      status: 'running', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 }, queue: [{ kind: 'gather', nodeId: 'earth-scrap', count: 5 }],
      remainingCount: saved.activities[built.worker.id].remainingCount,
    })
    expect(after.breeding).toEqual(saved.breeding)
    expect(after.eggs).toEqual(saved.eggs)
    expect(after.eggs).toHaveLength(1)

    // v3-only features.
    if (version === 3) {
      expect(after.presets).toEqual(saved.presets)
      expect(after.presets).toHaveLength(1)
      expect(after.mealPlan).toEqual({ itemId: 'trail-stew', reserve: 1 })
      expect(after.challenges).toEqual(saved.challenges)
      expect(after.challenges!['bramble-warden']).toMatchObject({ attempts: 1 })
    } else {
      expect(after.presets).toBeUndefined()
      expect(after.mealPlan).toBeUndefined()
      expect(after.challenges).toBeUndefined()
    }

    // Market escrow and clan membership.
    const view = await world(cookie)
    expect(view.listings.map((entry) => [entry.id, entry.owner, entry.side, entry.remaining]).sort())
      .toEqual([[built.budListing, name, 'sell', 1], [built.itemListing, name, 'sell', 5]].sort())
    const budListing = view.listings.find((entry) => entry.id === built.budListing)!
    expect(budListing.bud).toEqual(json(built.escrowed))
    expect(budLevelForXp(budListing.bud!.xp)).toBe(ESCROW_LEVEL)
    expect(view.listings.find((entry) => entry.id === built.itemListing)).toMatchObject({ asset: { kind: 'item', itemId: 'scrap' }, unitPrice: 3 })
    expect(view.clan).toMatchObject({ name: clanName, progress: 12, completed: 0, contributed: 12, stageContributed: 12, goal: { id: 'bramble-bundle' } })
    expect(after.buds.some((bud) => bud.id === built.escrowed.id)).toBe(false)

    // ---- Restart: a new app on the same database loads the same state ----
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const restarted = await load(cookie)
    expect(restarted.state).toEqual(after)
    expect(restarted.summary.cycles).toBe(0)
    expect((await world(cookie)).listings.map((entry) => entry.id).sort()).toEqual([built.budListing, built.itemListing].sort())
    expect((await world(cookie)).clan).toEqual(view.clan)

    // ---- Cancelling the escrow returns the Bud (experience intact, species noted) and the Scrap ----
    const scrap = total(after, 'scrap')
    const cancelledBud = await command(cookie, { type: 'market.cancel', listingId: built.budListing })
    const returned = cancelledBud.state.buds.find((bud) => bud.id === built.escrowed.id)
    expect(returned).toEqual(json(built.escrowed))
    expect(cancelledBud.state.speciesLog.breakwater).toEqual({ caught: 0, hatched: 0, received: 0, firstAt: now, migrated: true })
    const cancelledItems = await command(cookie, { type: 'market.cancel', listingId: built.itemListing })
    expect(total(cancelledItems.state, 'scrap')).toBe(scrap + 5)
    expect(cancelledItems.state.storageReservations).toEqual({})
    expect((await world(cookie)).listings).toEqual([])

    // ---- Time advance: breeding completes into an egg and the Bud keeps working ----
    now += BREEDING_MS + 1_000
    const later = await load(cookie)
    expect(later.state.breeding).toBeNull()
    expect(later.state.eggs).toHaveLength(2)
    expect(later.state.eggs.some((egg) => egg.source === 'bred' && egg.speciesId === saved.breeding!.speciesId)).toBe(true)
    expect(later.summary.cycles).toBeGreaterThanOrEqual(2)
    expect(later.state.buds.find((bud) => bud.id === built.worker.id)).toBeDefined()
    expect(later.state.speciesLog.breakwater).toBeDefined()
    console.log(JSON.stringify({ journey: 'q01-representative-save', version, wallMs: Date.now() - wallStart }))
  }, 60_000)
})
