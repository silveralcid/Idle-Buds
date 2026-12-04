import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionSetupApplySnapshot, productionSetupDeletionSnapshot } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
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

async function register(username: string, fixture?: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  if (fixture) await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username])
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

beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-02T12:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('production setups through authenticated PostgreSQL commands', () => {
  it('persists setup lifecycle across restart and atomically applies concurrent duplicate requests once', async () => {
    const fixture = progressedFixture('setup_owner', now)
    fixture.inventory = { scrap: 10, fiber: 1 }
    const worker = fixture.buds[1].id
    const cookie = await register('setup_owner', fixture)
    await ok(cookie, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
    await ok(cookie, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } })
    await ok(cookie, { type: 'startActivity', workerId: worker, order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } })
    await ok(cookie, { type: 'saveProductionPlan', slot: 0, name: 'Individual' })
    const save = { type: 'saveProductionSetup', slot: 0, name: 'Supply team', workerIds: ['tender', worker] } as const
    const saveCommand: GameCommand = { ...save, workerIds: [...save.workerIds] }
    const saveId = randomUUID()
    const saved = await ok(cookie, saveCommand, saveId)
    await ok(cookie, { type: 'stopActivity' })
    await ok(cookie, { type: 'stopActivity', workerId: worker })
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect((await player(cookie)).productionSetups).toEqual(saved.state.productionSetups)
    expect(await ok(cookie, saveCommand, saveId)).toEqual(saved)
    expect((await player(cookie)).activities).toEqual({})

    const id = randomUUID()
    const command: GameCommand = { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', worker], expected: productionSetupApplySnapshot(await player(cookie), 0, ['tender', worker]) }
    const responses = await Promise.all([send(cookie, command, id), send(cookie, command, id)])
    responses.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(responses[0].json()).toEqual(responses[1].json())
    expect(Object.keys(responses[0].json<Response>().state.activities).sort()).toEqual(['tender', worker].sort())
    expect(responses[0].json<Response>().state.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }])
    const { rows: [receipt] } = await pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1', [id])
    expect(receipt.n).toBe(1)
    const reused = await send(cookie, { ...command, workerIds: [worker, 'tender'] }, id)
    expect(reused.statusCode).toBe(409)
    now += 60_000
    const completed = await player(cookie)
    expect(completed.inventory).toMatchObject({ 'capture-kit': 2, fiber: 2 })
    expect(completed.inventory.scrap).toBeUndefined()
    expect(completed.equipment).toHaveLength(1)
    expect(completed.equipment[0]).toMatchObject({ definitionId: 'scrap-blade', maker: 'setup_owner' })
    expect(completed.stats.crafted).toBe(fixture.stats.crafted + 3)
    expect(completed.stats.gathered).toBe(fixture.stats.gathered + 2)
    expect(completed.productionPlans).toEqual(saved.state.productionPlans)
    expect((await send(cookie, command, id)).json()).toEqual(responses[0].json())
    expect(await player(cookie)).toEqual(completed)

    await ok(cookie, { type: 'renameProductionSetup', slot: 0, name: 'Use again' })
    const renamed = await player(cookie)
    expect(renamed.productionSetups![0]!.name).toBe('Use again')
    await ok(cookie, { type: 'clearProductionSetup', slot: 0, expected: productionSetupDeletionSnapshot(renamed, 0) })
    const deleted = await player(cookie)
    expect(deleted.productionSetups).toBeUndefined()
    expect(deleted.activities).toEqual(completed.activities)
    expect(deleted.productionPlans).toEqual(completed.productionPlans)
  })

  it('rejects an invalid later entry atomically and preserves its failure receipt after prerequisites change', async () => {
    const fixture = progressedFixture('setup_locked', now)
    fixture.discoveries = []
    fixture.productionSetups = [{ name: 'Later blueprint', workers: [
      { workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 6 }] },
      { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] },
    ] }]
    const cookie = await register('setup_locked', fixture)
    await ok(cookie, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 10 } })
    await ok(cookie, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-greens', count: 3 } })
    now += 1_000
    await ok(cookie, { type: 'pauseActivity' })
    const before = await player(cookie)
    const command: GameCommand = { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', fixture.buds[0].id], expected: productionSetupApplySnapshot(before, 0, ['tender', fixture.buds[0].id]) }
    const id = randomUUID()
    const failed = await send(cookie, command, id)
    expect(failed.statusCode).toBe(409)
    expect(failed.json<Response>().message).toBe('Worker 2: Discover this recipe before crafting it.')
    expect(failed.json<Response>().state).toEqual(before)
    expect(await player(cookie)).toEqual(before)
    await pool.query(`UPDATE players SET state=jsonb_set(state,'{discoveries}','["tide-resonator"]') WHERE account_id=(SELECT id FROM accounts WHERE username='setup_locked')`)
    expect((await send(cookie, command, id)).json()).toEqual(failed.json())
    expect((await player(cookie)).activities).toEqual(before.activities)
    const applied = await ok(cookie, command)
    expect(applied.state.activities.tender.order).toEqual({ kind: 'gather', nodeId: 'earth-scrap', count: 6 })
    expect(applied.state.activities[fixture.buds[0].id].queue).toEqual([{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }])
  })

  it('isolates setups and worker ownership by account and rejects forged fields and duplicate mappings', async () => {
    const fixture = progressedFixture('setup_alpha', now)
    const owner = await register('setup_alpha', fixture)
    const other = await register('setup_beta')
    await ok(owner, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } })
    await ok(owner, { type: 'saveProductionSetup', slot: 0, name: 'Mine', workerIds: ['tender'] })
    const before = await player(owner)
    const id = randomUUID()
    expect((await send('', { type: 'applyProductionSetup', slot: 0, workerIds: ['tender'] }, id)).statusCode).toBe(401)
    const foreignSetup = await send(other, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender'], expected: productionSetupApplySnapshot(await player(other), 0, ['tender']) }, id)
    expect(foreignSetup.statusCode).toBe(409)
    expect(foreignSetup.json<Response>().message).toBe('This production setup slot is empty.')
    expect((await send(other, { type: 'saveProductionSetup', slot: 0, name: 'Foreign', workerIds: [fixture.buds[0].id] })).statusCode).toBe(409)
    expect((await send(other, { type: 'applyProductionSetup', slot: 0, workerIds: ['tender'], accountId: 'setup_alpha' } as unknown as GameCommand)).statusCode).toBe(400)
    const duplicate = await send(owner, { type: 'saveProductionSetup', slot: 1, name: 'Dup', workerIds: ['tender', 'tender'] })
    expect(duplicate.statusCode).toBe(409)
    expect(duplicate.json<Response>().message).toBe('Each setup entry needs a different worker.')
    expect(await player(owner)).toEqual(before)
    expect((await player(other)).productionSetups).toBeUndefined()
  })

  it('preserves pending rewards and unrelated work, then completes the same online/offline production', async () => {
    let fixture = progressedFixture('setup_pending', now)
    fixture.inventory = {}
    fixture.upgrades.storage = 0
    fixture.upgrades.tool = 0
    const worker = fixture.buds[0].id, unrelated = fixture.buds[1].id
    fixture = applyCommand(fixture, { type: 'startActivity', workerId: unrelated, order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } }, now).state
    fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: unrelated }, now).state
    for (let index = 0; index < inventoryCapacity(fixture); index++) fixture.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    fixture.pendingRewards = { tender: { items: { fiber: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    fixture.productionSetups = [{ name: 'Recover', workers: [
      { workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 6 }] },
      { workerId: worker, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] },
    ] }]
    const offline = await register('setup_pending', fixture)
    const onlineFixture = structuredClone(fixture); onlineFixture.name = 'setup_online'
    const online = await register('setup_online', onlineFixture)
    const command: GameCommand = { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', worker], expected: productionSetupApplySnapshot(fixture, 0, ['tender', worker]) }
    const applied = await ok(offline, command)
    await ok(online, command)
    expect(applied.state.pendingRewards).toEqual(fixture.pendingRewards)
    expect(applied.state.equipment).toEqual(fixture.equipment)
    expect(applied.state.activities[unrelated]).toEqual(fixture.activities[unrelated])
    expect(applied.state.activities.tender.stopReason).toBe('Inventory full. Completed output is waiting.')
    expect(applied.state.activities[worker].stopReason).toBe('Inventory full. Completed output is waiting.')
    // Disposable-fixture edit frees four slots equally without adding a gameplay shortcut.
    await pool.query(`UPDATE players SET state=jsonb_set(state,'{equipment}',$1) WHERE account_id IN (SELECT id FROM accounts WHERE username IN ('setup_pending','setup_online'))`, [JSON.stringify(fixture.equipment.slice(4))])
    const start = now
    for (const elapsed of [2_000, 5_000, 12_000, 21_000, 50_000, 100_000]) { now = start + elapsed; await player(online) }
    const a = await player(offline), b = await player(online)
    const { name: _nameA, ...offlineState } = a, { name: _nameB, ...onlineState } = b
    expect(offlineState).toEqual(onlineState)
    expect(a.inventory.fiber).toBe(2)
    expect(a.inventory['capture-kit']).toBe(3)
    expect(a.pendingRewards).toEqual({})
    expect(a.activities[unrelated]).toEqual(fixture.activities[unrelated])
    expect(a.stats.crafted).toBe(fixture.stats.crafted + 2)
  })
})
