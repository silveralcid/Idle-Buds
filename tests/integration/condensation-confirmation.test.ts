import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, progressedFixture } from '../../tools/fixtures.ts'

const url = process.env.DATABASE_URL
if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with the disposable integration runner.')
assertTestDatabase(url)
const pool = new Pool({ connectionString: url })
const origin = 'http://127.0.0.1:4173'
let now: number
let app: Awaited<ReturnType<typeof buildApp>>
interface Response { state: PlayerView; message: string }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

function fixture(name: string) {
  let state = progressedFixture(name, now - 1_000)
  state.buds = [
    { id: `${name}-recipient`, speciesId: 'pebbleback', sex: 'Female', ivs: { attack: 8, health: 7, gather: 6, craft: 5 }, trait: 'Stalwart', xp: xpForLevel(12, 'bud') + 7, protected: false, technique: 'Guard', bond: 1 },
    { id: `${name}-selected`, speciesId: 'pebbleback', sex: 'Male', ivs: { attack: 1, health: 2, gather: 3, craft: 4 }, trait: 'Keen', xp: xpForLevel(5, 'bud'), protected: false, bond: 0 },
    { id: `${name}-alternative`, speciesId: 'pebbleback', sex: 'Male', ivs: { attack: 9, health: 8, gather: 7, craft: 6 }, trait: 'Precise', xp: xpForLevel(8, 'bud'), protected: false, bond: 0 },
    { id: `${name}-worker`, speciesId: 'spriglet', sex: 'Female', ivs: { attack: 3, health: 4, gather: 5, craft: 6 }, trait: 'Diligent', xp: xpForLevel(8, 'bud'), protected: false, bond: 0 },
  ]
  state.formation = []
  state.activities = {}
  state.inventory = { scrap: 60, fiber: 8, 'trail-stew': 1 }
  state.equipment = [{ id: `${name}-kept-gear`, definitionId: 'fiber-vest', slot: 'armor', bonus: 2, maker: name }]
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: `${name}-selected`, orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }] }]
  state.presets = [{ name: 'Keep preset', budIds: [`${name}-recipient`], weapon: null, armor: `${name}-kept-gear` }]
  state = run(state, { type: 'startActivity', workerId: `${name}-worker`, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  state = run(state, { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 3 } })
  state = run(state, { type: 'queueActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
  state = run(state, { type: 'pauseActivity', workerId: `${name}-worker` }, now)
  return run(state, { type: 'pauseActivity', workerId: 'tender' })
}

async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
async function ok(cookie: string, command: GameCommand, id?: string) {
  const response = await send(cookie, command, id)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>()
}
async function player(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<Response>().state
}
async function saved(username: string) {
  const result = await pool.query<{ state: GameState }>('SELECT state FROM players WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])
  return result.rows[0].state
}

beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-04T00:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('condensation confirmation through authenticated PostgreSQL commands', () => {
  it('consumes only the named donor once across concurrent retries and restart, retaining completed pending output, protected recipient progress and account isolation', async () => {
    let original = fixture('condense_owner')
    original.buds[0].protected = true // Recipient protection is allowed; only donor protection prohibits consumption.
    original = run(original, { type: 'startActivity', workerId: 'condense_owner-selected', order: { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } })
    // The already-running final cycle earns a gear roll while storage is full.
    original.equipment.push(...Array.from({ length: inventoryCapacity(original) - 4 }, (_, index) => ({ id: `condense-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 })))
    now = original.activities['condense_owner-selected'].nextAt!
    original = advance(original, now).state
    original.pendingRewards.tender = { items: { 'portal-dust': 2 }, gear: [] }
    const owner = await register('condense_owner', original), other = await register('condense_other', fixture('condense_other'))
    const before = await player(owner), otherBefore = await player(other)
    expect(before.activities['condense_owner-selected']).toMatchObject({ status: 'blocked', remainingCount: 0, queue: [] })
    expect(before.pendingRewards.Crafting.gear).toHaveLength(1)
    expect(before.pendingRewards.Crafting.gear[0]).toMatchObject({ definitionId: 'scrap-blade', maker: 'condense_owner' })
    expect(before.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, remainingCount: 3 })

    const command = { type: 'condenseBud', budId: 'condense_owner-recipient', donorId: 'condense_owner-selected', confirm: true } as const
    const id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const accepted = replies[0].json<Response>()
    const expectedActivities = { ...before.activities }
    delete expectedActivities['condense_owner-selected']
    expect(accepted.state).toEqual({ ...before, buds: [{ ...before.buds[0], bond: 2 }, before.buds[2], before.buds[3]], activities: expectedActivities })
    expect(accepted.state.pendingRewards).toEqual(before.pendingRewards)
    expect(accepted.state.buds[1]).toEqual(before.buds[2])
    expect(await player(other)).toEqual(otherBefore)

    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(accepted.state)
    expect((await send(owner, command, id)).json()).toEqual(replies[0].json())
    expect((await send(owner, { ...command, donorId: 'condense_owner-alternative' }, id)).statusCode).toBe(409)
    expect((await send(other, command)).statusCode).toBe(409)
    expect(await player(other)).toEqual(otherBefore)
    expect((await send('', command)).statusCode).toBe(401)
    const isolated = await ok(other, { type: 'condenseBud', budId: 'condense_other-recipient', donorId: 'condense_other-selected', confirm: true }, id)
    expect(isolated.state).toEqual({ ...otherBefore, buds: [{ ...otherBefore.buds[0], bond: 2 }, otherBefore.buds[2], otherBefore.buds[3]] })
    expect(await player(owner)).toEqual(accepted.state)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(accepted.state.version).toBe(4)
  })

  it('rejects a protected selected donor after reconciling elapsed work, and durably replays that refusal after eligibility is restored', async () => {
    const owner = await register('condense_protected', fixture('condense_protected'))
    const command = { type: 'condenseBud', budId: 'condense_protected-recipient', donorId: 'condense_protected-selected', confirm: true } as const
    await ok(owner, { type: 'protectBud', budId: command.donorId, protected: true })
    const resumed = await ok(owner, { type: 'resumeActivity', workerId: 'tender' })
    const before = await saved('condense_protected')
    now += 3_000 // The preserved partial Tender cycle finishes before the rejected consumption.
    const id = randomUUID(), rejected = await send(owner, command, id)
    expect(rejected.statusCode, rejected.body).toBe(409)
    const refusal = rejected.json<Response>()
    expect(refusal.message).toBe('Both Buds must be unassigned and the donor unprotected.')
    expect(refusal.state).toEqual(publicState(advance(before, now).state))
    expect(refusal.state.inventory.scrap).toBe(62)
    expect(refusal.state.xp.Mining).toBe(resumed.state.xp.Mining + 8)
    expect(refusal.state.activities.tender.remainingCount).toBe(2)
    expect(refusal.state.buds).toEqual(resumed.state.buds)
    expect(refusal.state.activities['condense_protected-worker']).toEqual(resumed.state.activities['condense_protected-worker'])

    const restored = await ok(owner, { type: 'protectBud', budId: command.donorId, protected: false })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const replay = await send(owner, command, id)
    expect(replay.statusCode).toBe(409)
    expect(replay.json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(restored.state)
    const fresh = await ok(owner, command)
    expect(fresh.state).toEqual({ ...restored.state, buds: [{ ...restored.state.buds[0], bond: 2 }, restored.state.buds[2], restored.state.buds[3]] })
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipts.rows[0].n).toBe(1)
  })

  it('refuses the exact pair when the donor is paused at work or the recipient enters formation or breeding', async () => {
    const owner = await register('condense_committed', fixture('condense_committed'))
    const command = { type: 'condenseBud', budId: 'condense_committed-recipient', donorId: 'condense_committed-selected', confirm: true } as const
    await ok(owner, { type: 'startActivity', workerId: command.donorId, order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    const paused = await ok(owner, { type: 'pauseActivity', workerId: command.donorId })
    const workRefusal = await send(owner, command)
    expect(workRefusal.statusCode, workRefusal.body).toBe(409)
    expect(workRefusal.json<Response>().state).toEqual(paused.state)
    expect(await player(owner)).toEqual(paused.state)

    await ok(owner, { type: 'stopActivity', workerId: command.donorId })
    const formed = await ok(owner, { type: 'setFormation', budIds: [command.budId] })
    const formationRefusal = await send(owner, command)
    expect(formationRefusal.statusCode, formationRefusal.body).toBe(409)
    expect(formationRefusal.json<Response>().state).toEqual(formed.state)
    await ok(owner, { type: 'setFormation', budIds: [] })
    const breeding = await ok(owner, { type: 'breed', primaryId: command.budId, secondaryId: command.donorId })
    const breedingRefusal = await send(owner, command)
    expect(breedingRefusal.statusCode, breedingRefusal.body).toBe(409)
    expect(breedingRefusal.json<Response>().state).toEqual(breeding.state)
    expect(await player(owner)).toEqual(breeding.state)
  })

  it.each(['selected', 'recipient'] as const)('refuses the original pair when its %s Bud leaves ownership, without consuming the alternative', async (removed) => {
    const name = `missing_${removed}`, owner = await register(name, fixture(name))
    const command = { type: 'condenseBud', budId: `${name}-recipient`, donorId: `${name}-selected`, confirm: true } as const
    const released = await ok(owner, { type: 'releaseBud', budId: `${name}-${removed}`, confirm: true })
    const rejected = await send(owner, command)
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json<Response>().message).toBe('This Bud is unavailable.')
    expect(rejected.json<Response>().state).toEqual(released.state)
    expect(await player(owner)).toEqual(released.state)
    expect(released.state.buds.some(bud => bud.id === `${name}-alternative`)).toBe(true)
  })

  it('rejects a different-species donor and self-consumption without changing either asset or any unrelated work', async () => {
    const owner = await register('condense_identity', fixture('condense_identity'))
    const before = (await ok(owner, { type: 'stopActivity', workerId: 'condense_identity-worker' })).state
    for (const donorId of ['condense_identity-worker', 'condense_identity-recipient']) {
      const rejected = await send(owner, { type: 'condenseBud', budId: 'condense_identity-recipient', donorId, confirm: true })
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().message).toBe('Choose a different donor of the same species.')
      expect(rejected.json<Response>().state).toEqual(before)
      expect(await player(owner)).toEqual(before)
    }
  })

  it('preserves the selected donor when another confirmed condensation has already reached the recipient bond limit', async () => {
    const original = fixture('condense_limit')
    original.buds[0].bond = 2
    const owner = await register('condense_limit', original)
    const command = { type: 'condenseBud', budId: 'condense_limit-recipient', donorId: 'condense_limit-selected', confirm: true } as const
    const previous = await ok(owner, { ...command, donorId: 'condense_limit-alternative' })
    expect(previous.state.buds[0].bond).toBe(3)
    const rejected = await send(owner, command)
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json<Response>().message).toBe('This Bud has reached its bond limit.')
    expect(rejected.json<Response>().state).toEqual(previous.state)
    expect(await player(owner)).toEqual(previous.state)
    expect(previous.state.buds[1]).toEqual(original.buds[1])
  })

  it('serializes two new confirmations for the same pair without substituting the still-eligible alternative donor', async () => {
    const owner = await register('condense_race', fixture('condense_race')), before = await player(owner)
    const command = { type: 'condenseBud', budId: 'condense_race-recipient', donorId: 'condense_race-selected', confirm: true } as const
    const ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(ids.map(id => send(owner, command, id)))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const won = replies.findIndex(reply => reply.statusCode === 200), lost = 1 - won
    const expected = { ...before, buds: [{ ...before.buds[0], bond: 2 }, before.buds[2], before.buds[3]] }
    expect(replies[won].json<Response>().state).toEqual(expected)
    expect(replies[lost].json<Response>().state).toEqual(expected)
    expect(replies[lost].json<Response>().message).toBe('This Bud is unavailable.')
    expect(await player(owner)).toEqual(expected)
    for (const index of [won, lost]) {
      const replay = await send(owner, command, ids[index])
      expect(replay.statusCode).toBe(replies[index].statusCode)
      expect(replay.json()).toEqual(replies[index].json())
    }
    expect(await player(owner)).toEqual(expected)
  })
})
