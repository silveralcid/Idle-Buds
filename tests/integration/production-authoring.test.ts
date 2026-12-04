import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionPlanApplySnapshot } from '../../src/game/production-plans.ts'
import { productionSetupApplySnapshot } from '../../src/game/production-setups.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'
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

const initialPlan: ProductionPlan = { name: 'Tomorrow', orders: [
  { kind: 'craft', recipeId: 'capture-kit', count: 2 },
  { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
] }
const authorPlan = (plan: ProductionPlan, expected: ProductionPlan | null = null, slot = 0): GameCommand => ({
  type: 'authorProductionPlan', slot, plan, expected: JSON.stringify(expected),
})
const authorSetup = (setup: ProductionSetup, expected: ProductionSetup | null = null, slot = 0): GameCommand => ({
  type: 'authorProductionSetup', slot, setup, expected: JSON.stringify(expected),
})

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
  now = Date.parse('2026-12-03T01:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('independent production authoring through authenticated PostgreSQL commands', () => {
  it('persists both authored intent types, accepts immediate edits across JSONB ordering and retries each save exactly once', async () => {
    const fixture = progressedFixture('author_persist', now)
    const cookie = await register('author_persist', fixture)
    const planRequest = authorPlan(initialPlan)
    const planId = randomUUID()
    const planResponses = await Promise.all([send(cookie, planRequest, planId), send(cookie, planRequest, planId)])
    planResponses.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(planResponses[0].json()).toEqual(planResponses[1].json())
    const saved = planResponses[0].json<Response>()
    expect(saved.state.activities).toEqual({})
    // Use the immediate response as the edit baseline. PostgreSQL JSONB changes key order on reload.
    const revisedPlan: ProductionPlan = { name: 'Revised', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 3 }, ...initialPlan.orders] }
    const changed = await ok(cookie, authorPlan(revisedPlan, saved.state.productionPlans![0]!))
    const setup: ProductionSetup = { name: 'Team', workers: [
      { workerId: 'tender', orders: initialPlan.orders },
      { workerId: fixture.buds[1].id, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 4 }] },
    ] }
    const setupRequest = authorSetup(setup, null, 2)
    const setupId = randomUUID()
    const setupResponses = await Promise.all([send(cookie, setupRequest, setupId), send(cookie, setupRequest, setupId)])
    setupResponses.forEach(response => expect(response.statusCode, response.body).toBe(200))
    expect(setupResponses[0].json()).toEqual(setupResponses[1].json())
    const setupSaved = setupResponses[0].json<Response>()
    const revisedSetup: ProductionSetup = { name: 'Reordered team', workers: [...setup.workers].reverse() }
    const final = await ok(cookie, authorSetup(revisedSetup, setupSaved.state.productionSetups![2]!, 2))
    expect(final.state.productionPlans).toEqual(changed.state.productionPlans)
    expect(final.state.productionSetups).toEqual([null, null, revisedSetup])
    expect(final.state.activities).toEqual({})
    expect(final.state.inventory).toEqual(fixture.inventory)
    expect(final.state.pendingRewards).toEqual(fixture.pendingRewards)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(cookie)).toEqual(final.state)
    expect((await send(cookie, planRequest, planId)).json()).toEqual(saved)
    expect((await send(cookie, setupRequest, setupId)).json()).toEqual(setupSaved)
    expect(await player(cookie)).toEqual(final.state)
    const { rows } = await pool.query('SELECT command_id, count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[]) GROUP BY command_id', [[planId, setupId]])
    expect(rows).toHaveLength(2)
    expect(rows.every(row => row.n === 1)).toBe(true)
    expect((await send(cookie, authorPlan(revisedPlan), planId)).statusCode).toBe(409)
  })

  it('reconciles normal elapsed production without replacing work, spending recipe inputs or resetting its partial cycle', async () => {
    const fixture = progressedFixture('author_progress', now)
    fixture.upgrades.tool = 0
    fixture.inventory = { scrap: 10, fiber: 1 }
    const cookie = await register('author_progress', fixture)
    await ok(cookie, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
    const started = await player(cookie)
    const start = now
    now += 1_000
    const saved = await ok(cookie, authorPlan(initialPlan))
    expect(saved.state.activities).toEqual({ tender: { ...started.activities.tender, remainingMs: 3_000 } })
    expect(saved.state.activities.tender.nextAt).toBe(start + 4_000)
    expect(saved.state.inventory).toEqual({ scrap: 10, fiber: 1 })
    expect(saved.state.stats).toEqual(started.stats)
    now = start + 4_000
    const completed = await player(cookie)
    expect(completed.inventory).toEqual({ scrap: 11, fiber: 1 })
    expect(completed.activities.tender).toMatchObject({ remainingCount: 5, nextAt: start + 8_000 })
    expect(completed.stats.gathered).toBe(started.stats.gathered + 1)
    expect(completed.stats.crafted).toBe(started.stats.crafted)
    expect(completed.productionPlans).toEqual([initialPlan])
  })

  it('preserves paused partial work and full-storage pending output through both save types and invalid edits', async () => {
    let fixture = progressedFixture('author_pending', now)
    fixture.upgrades.tool = 0
    fixture.inventory = {}
    fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } }, now).state
    now += 1_000
    fixture = applyCommand(fixture, { type: 'pauseActivity' }, now).state
    for (let index = 0; index < inventoryCapacity(fixture); index++) {
      fixture.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    }
    fixture.pendingRewards = { tender: { items: { fiber: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
    const cookie = await register('author_pending', fixture)
    const before = await player(cookie)
    const saved = await ok(cookie, authorPlan(initialPlan))
    const setup: ProductionSetup = { name: 'Later', workers: [{ workerId: fixture.buds[0].id, orders: initialPlan.orders }] }
    const combined = await ok(cookie, authorSetup(setup))
    const { productionPlans: _plans, productionSetups: _setups, ...rest } = combined.state
    expect(rest).toEqual(before)
    expect(combined.state.activities.tender).toMatchObject({ status: 'paused', nextAt: null, remainingMs: 3_000 })
    const invalid = authorPlan({ name: 'Invalid later order', orders: [initialPlan.orders[0], { kind: 'craft', recipeId: 'retired', count: 1 }] }, saved.state.productionPlans![0]!)
    expect((await send(cookie, invalid)).statusCode).toBe(400)
    const foreign = authorSetup({ name: 'Foreign', workers: [...setup.workers, { workerId: 'not-owned', orders: initialPlan.orders }] }, setup)
    expect((await send(cookie, foreign)).statusCode).toBe(409)
    expect(await player(cookie)).toEqual(combined.state)
  })

  it('serializes competing editors and preserves stale failure receipts without overwriting the winner', async () => {
    const cookie = await register('author_race')
    for (const kind of ['plan', 'setup'] as const) {
      const first: ProductionPlan = { name: 'Editor one', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }
      const second: ProductionPlan = { name: 'Editor two', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 3 }] }
      const request = (intent: ProductionPlan): GameCommand => kind === 'plan' ? authorPlan(intent)
        : authorSetup({ name: intent.name, workers: [{ workerId: 'tender', orders: intent.orders }] })
      const ids = [randomUUID(), randomUUID()]
      const commands = [request(first), request(second)]
      const responses = await Promise.all(commands.map((command, index) => send(cookie, command, ids[index])))
      expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
      const success = responses.findIndex(response => response.statusCode === 200)
      const failure = 1 - success
      expect(responses[failure].json<Response>().message).toMatch(/changed/)
      const current = await player(cookie)
      const winnerName = success === 0 ? first.name : second.name
      expect(kind === 'plan' ? current.productionPlans?.[0]?.name : current.productionSetups?.[0]?.name).toBe(winnerName)
      const rename: GameCommand = kind === 'plan' ? { type: 'renameProductionPlan', slot: 0, name: 'After race' }
        : { type: 'renameProductionSetup', slot: 0, name: 'After race' }
      const renamed = await ok(cookie, rename)
      expect((await send(cookie, commands[failure], ids[failure])).json()).toEqual(responses[failure].json())
      expect(await player(cookie)).toEqual(renamed.state)
      expect(renamed.state.activities).toEqual({})
    }
  })

  it('isolates account slots and worker ownership, rejects unauthenticated or forged writes, and permits future intent', async () => {
    const fixture = progressedFixture('author_owner', now)
    fixture.discoveries = []
    fixture.formation = [fixture.buds[0].id]
    const owner = await register('author_owner', fixture)
    const other = await register('author_other')
    const locked: ProductionPlan = { name: 'Future blueprint', orders: [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }] }
    const requestId = randomUUID()
    const owned = await ok(owner, authorPlan(locked), requestId)
    // Same command id in another account has independent receipt and slot scope.
    await ok(other, authorPlan(initialPlan), requestId)
    const setup: ProductionSetup = { name: 'Committed worker', workers: [{ workerId: fixture.buds[0].id, orders: initialPlan.orders }] }
    const saved = await ok(owner, authorSetup(setup))
    expect(saved.state.productionPlans).toEqual(owned.state.productionPlans)
    expect(saved.state.activities).toEqual({})
    expect((await send(other, authorSetup(setup))).statusCode).toBe(409)
    expect((await send('', authorPlan(initialPlan))).statusCode).toBe(401)
    expect((await send(other, { ...authorPlan(initialPlan), accountId: 'author_owner' } as unknown as GameCommand)).statusCode).toBe(400)
    expect((await send(owner, { type: 'applyProductionPlan', slot: 0, expected: productionPlanApplySnapshot(saved.state, 0, 'tender') })).statusCode).toBe(409)
    expect((await send(owner, { type: 'applyProductionSetup', slot: 0, workerIds: [fixture.buds[0].id], expected: productionSetupApplySnapshot(saved.state, 0, [fixture.buds[0].id]) })).statusCode).toBe(409)
    expect(await player(owner)).toEqual(saved.state)
    const isolated = await player(other)
    expect(isolated.productionPlans).toEqual([initialPlan])
    expect(isolated.productionSetups).toBeUndefined()
    expect(isolated.activities).toEqual({})
  })

  it('applies a reloaded authored plan separately and completes exactly its ordinary finite orders', async () => {
    const fixture = progressedFixture('author_apply', now)
    fixture.inventory = { scrap: 10, fiber: 1 }
    const cookie = await register('author_apply', fixture)
    const saved = await ok(cookie, authorPlan(initialPlan))
    expect(saved.state.activities).toEqual({})
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    const applied = await ok(cookie, { type: 'applyProductionPlan', slot: 0, expected: productionPlanApplySnapshot(saved.state, 0, 'tender') })
    expect(applied.state.activities.tender).toMatchObject({ order: initialPlan.orders[0], queue: [initialPlan.orders[1]], remainingCount: 2 })
    expect(applied.state.inventory).toEqual({ scrap: 10, fiber: 1 })
    now += 17_000
    const finished = await player(cookie)
    expect(finished.inventory).toEqual({ 'capture-kit': 2 })
    expect(finished.equipment).toHaveLength(1)
    expect(finished.equipment[0]).toMatchObject({ definitionId: 'scrap-blade', maker: 'author_apply' })
    expect(finished.stats.crafted).toBe(fixture.stats.crafted + 3)
    expect(finished.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, queue: [] })
    expect(finished.productionPlans).toEqual([initialPlan])
    expect(finished.version).toBe(4)
  })
})
