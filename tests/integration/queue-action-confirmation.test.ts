import { createHash, randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
import type { QueueAction } from '../../src/game/queue-actions.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, progressedFixture } from '../../tools/fixtures.ts'

const url = process.env.DATABASE_URL
if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with the disposable integration runner.')
assertTestDatabase(url)
const pool = new Pool({ connectionString: url })
const origin = 'http://127.0.0.1:4173'
let now: number
let app: Awaited<ReturnType<typeof buildApp>>
interface Response { username: string; state: PlayerView; message: string }
type QueueCommand = Extract<GameCommand, { type: 'removeQueued' | 'moveQueued' }>
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 3 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 1 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 1 } as const
const minnow = { kind: 'gather', nodeId: 'earth-minnow', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit' } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const patrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
const stale = 'This configured work changed. Review the current queue before trying again.'
const missing = 'Refresh current work before changing its queue.'
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Independent public confirmation shape; the production snapshot helper does not compute expectations.
function request(state: PlayerView, action: QueueAction, workerId = 'tender'): QueueCommand {
  const activity = state.activities[workerId]
  return { ...action, workerId, expected: JSON.stringify({ workerId, ...action,
    work: activity ? { order: activity.order, queue: activity.queue } : null,
  }) }
}
function onlyQueue(state: PlayerView, tail: ActivityOrder[], workerId = 'tender') {
  const expected = structuredClone(state)
  expected.activities[workerId].queue = structuredClone(tail)
  return expected
}
function fixture(name: string, paused = true, tail: ActivityOrder[] = [kit, blade, patrol, fiber, greens], count = 3) {
  const at = paused ? now - 1_000 : now
  let state = progressedFixture(name, at)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.productionPlans = [{ name: 'Keep plan', orders: [blade] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state.presets = [{ name: 'Keep formation', budIds: [state.buds[2].id], weapon: null, armor: null }]
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 20 } })
  state = run(state, { type: 'queueActivity', workerId: state.buds[1].id, order: fiber })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  state = run(state, { type: 'startActivity', order: { ...scrap, count } })
  for (const order of tail) state = run(state, { type: 'queueActivity', order })
  return paused ? run(state, { type: 'pauseActivity' }, now) : state
}
async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | object, id: string = randomUUID()) => app.inject({
  method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command },
})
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
  now = Date.parse('2026-12-03T22:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('confirmed queue actions through real authenticated PostgreSQL commands', () => {
  it('persists one exact removal across concurrent retries and restart while isolating accounts and preserving partial work, pending output and saved intent', async () => {
    const original = fixture('queue_guard_owner'), otherOriginal = fixture('queue_guard_other')
    original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({
      id: `queue-guard-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
    }))
    original.pendingRewards.Cooking = { items: { minnow: 2 }, gear: [] }
    const owner = await register('queue_guard_owner', original), other = await register('queue_guard_other', otherOriginal)
    const before = await player(owner), otherBefore = await player(other)
    const command = request(before, { type: 'removeQueued', index: 1 }), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const accepted = replies[0].json<Response>()
    expect(accepted.state).toEqual(onlyQueue(before, [kit, patrol, fiber, greens]))
    expect(accepted.state.activities.tender).toMatchObject({ status: 'paused', nextAt: null, remainingCount: 3, remainingMs: 3_000 })
    expect(accepted.state.pendingRewards).toEqual(original.pendingRewards)
    expect(await player(other)).toEqual(otherBefore)
    const isolated = await ok(other, request(otherBefore, { type: 'moveQueued', index: 0, to: 4 }), id)
    expect(isolated.state).toEqual(onlyQueue(otherBefore, [blade, patrol, fiber, greens, kit]))
    expect((await send(other, request(before, { type: 'removeQueued', index: 0 }, original.buds[1].id))).statusCode).toBe(409)
    expect(await player(other)).toEqual(isolated.state)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(accepted.state)
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect((await send(owner, { ...command, index: 0 }, id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    expect(await player(owner)).toEqual(accepted.state)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(accepted.state.version).toBe(4)
  })

  it('durably refuses both reviewed index-zero actions after command-time promotion, retaining every still-waiting order and earned progress', async () => {
    const original = fixture('queue_guard_promotion', false, [fiber, greens, minnow], 1)
    const owner = await register('queue_guard_promotion', original), startedAt = now
    const commands = [request(original, { type: 'removeQueued', index: 0 }), request(original, { type: 'moveQueued', index: 0, to: 1 })]
    const ids = [randomUUID(), randomUUID()]
    now = startedAt + 4_000
    const expected = publicState(advance(original, now).state)
    expect(expected.activities.tender).toMatchObject({ order: fiber, queue: [greens, minnow], remainingCount: 1 })
    expect(expected.inventory.scrap).toBe(31)
    expect(expected.stats.gathered).toBe(original.stats.gathered + 1)
    expect(expected.xp.Mining - original.xp.Mining).toBe(8)
    for (const index of [0, 1]) {
      const rejected = await send(owner, commands[index], ids[index])
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().message).toBe(stale)
      expect(rejected.json<Response>().state).toEqual(expected)
      expect(publicState(await saved('queue_guard_promotion'))).toEqual(expected)
      const replay = await send(owner, commands[index], ids[index])
      expect(replay.statusCode).toBe(409)
      expect(replay.json()).toEqual(rejected.json())
    }
    const reviewed = await player(owner)
    const removed = await ok(owner, request(reviewed, { type: 'removeQueued', index: 0 }))
    expect(removed.state).toEqual(onlyQueue(reviewed, [minnow]))
    expect(removed.state.activities.tender.order).toEqual(fiber)
  })

  it('serializes competing new remove and reorder confirmations into one mutation and one replayable refusal', async () => {
    const owner = await register('queue_guard_race', fixture('queue_guard_race')), before = await player(owner)
    const commands = [request(before, { type: 'removeQueued', index: 0 }), request(before, { type: 'moveQueued', index: 0, to: 1 })]
    const ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const winner = replies.findIndex(reply => reply.statusCode === 200)
    const expected = onlyQueue(before, winner === 0 ? [blade, patrol, fiber, greens] : [blade, kit, patrol, fiber, greens])
    expect(replies[0].json<Response>().state).toEqual(expected)
    expect(replies[1].json<Response>().state).toEqual(expected)
    expect(replies[1 - winner].json<Response>().message).toBe(stale)
    expect(await player(owner)).toEqual(expected)
    for (const index of [0, 1]) {
      const replay = await send(owner, commands[index], ids[index])
      expect(replay.statusCode).toBe(replies[index].statusCode)
      expect(replay.json()).toEqual(replies[index].json())
    }
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=ANY($1::uuid[])', [ids])
    expect(receipts.rows).toEqual([{ n: 2 }])
  })

  it('replays pre-confirmation successful and refused receipts with their original payloads while rejecting every new positional request', async () => {
    const username = 'queue_guard_legacy', original = fixture(username), owner = await register(username, original)
    const before = await player(owner), rawBefore = await saved(username)
    // Synthetic historical receipts use literal pre-change payload fingerprints and independently specified old queues.
    // They model previously processed actions whose queues were subsequently restored; replay must not re-execute them.
    const legacy = [
      { command: { type: 'removeQueued', index: 0 }, canonical: '{"index":0,"type":"removeQueued"}', status: 200,
        tail: [blade, patrol, fiber, greens], message: 'Queued order removed.' },
      { command: { type: 'moveQueued', workerId: 'tender', index: 0, to: 1 }, canonical: '{"index":0,"to":1,"type":"moveQueued","workerId":"tender"}', status: 200,
        tail: [blade, kit, patrol, fiber, greens], message: 'Queue reordered.' },
      { command: { type: 'removeQueued', index: 4 }, canonical: '{"index":4,"type":"removeQueued"}', status: 409,
        tail: [kit, blade, patrol], message: 'That queued order is no longer waiting.' },
    ]
    const records = legacy.map(entry => ({ ...entry, id: randomUUID(), response: {
      username, state: onlyQueue(before, entry.tail), summary: advance(original, now).summary, message: entry.message,
    } }))
    for (const record of records) {
      const fingerprint = createHash('sha256').update(record.canonical).digest('hex')
      await pool.query(`INSERT INTO command_receipts(account_id,command_id,fingerprint,status_code,response)
        SELECT id,$2,$3,$4,$5 FROM accounts WHERE username=$1`, [username, record.id, fingerprint, record.status, record.response])
    }
    now += 25_000
    for (const record of records) {
      const replay = await send(owner, record.command, record.id)
      expect(replay.statusCode, replay.body).toBe(record.status)
      expect(replay.json()).toEqual(record.response)
      expect(await saved(username)).toEqual(rawBefore)
    }
    const reconciled = publicState(advance(rawBefore, now).state)
    for (const record of records) {
      const id = randomUUID(), rejected = await send(owner, record.command, id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().message).toBe(missing)
      expect(rejected.json<Response>().state).toEqual(reconciled)
      expect(publicState(await saved(username))).toEqual(reconciled)
      expect((await send(owner, record.command, id)).json()).toEqual(rejected.json())
    }
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    for (const record of records) {
      const replay = await send(owner, record.command, record.id)
      expect(replay.statusCode).toBe(record.status)
      expect(replay.json()).toEqual(record.response)
    }
    expect(await player(owner)).toEqual(reconciled)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])
    expect(receipts.rows).toEqual([{ n: 6 }])
  })

  it('rejects malformed public requests and invalid confirmations atomically without changing persisted work', async () => {
    const username = 'queue_guard_invalid', owner = await register(username, fixture(username)), before = await player(owner)
    const valid = request(before, { type: 'moveQueued', index: 1, to: 0 })
    for (const invalid of [
      ...[-1, 1.5, 5, '1', null].map(index => ({ ...valid, index })),
      ...[-1, 1.5, 5, '1', null].map(to => ({ ...valid, to })),
      { ...valid, expected: '' }, { ...valid, expected: null }, { ...valid, expected: 7 },
      { ...valid, expected: 'x'.repeat(PRODUCTION_INTENT_SNAPSHOT_MAX + 1) },
      { ...valid, workerId: 'invalid worker' }, { ...valid, accountId: 'another-account' },
    ]) {
      const rejected = await send(owner, invalid)
      expect(rejected.statusCode, rejected.body).toBe(400)
      expect(publicState(await saved(username))).toEqual(before)
    }
    for (const invalid of [
      { ...valid, expected: '{' }, { ...valid, expected: '{}' }, { ...valid, expected: 'null' },
      { ...valid, expected: request(before, { type: 'removeQueued', index: 1 }).expected },
      request(before, { type: 'removeQueued', index: 0 }, 'not-owned'),
      request(before, { type: 'moveQueued', index: 1, to: 1 }),
    ]) {
      const rejected = await send(owner, invalid)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().state).toEqual(before)
      expect(publicState(await saved(username))).toEqual(before)
    }
  })

  it('keeps an earned reserve-held cycle paused during reorder and releases it exactly once after explicit floor edit and resume', async () => {
    const username = 'queue_guard_held', startedAt = now - 6_000
    let original = progressedFixture(username, startedAt)
    original.formation = []
    original.inventory = { scrap: 9, fiber: 1 }
    original = run(original, { type: 'startActivity', order: { ...kit, count: 1 } })
    for (const order of [fiber, greens, minnow]) original = run(original, { type: 'queueActivity', order })
    original = run(original, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, startedAt + 2_000)
    original = run(advance(original, startedAt + 5_000).state, { type: 'pauseActivity' }, now)
    const owner = await register(username, original), before = await player(owner)
    expect(before.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingCount: 1, remainingMs: 0, nextAt: null })
    const moved = await ok(owner, request(before, { type: 'moveQueued', index: 2, to: 0 }))
    expect(moved.state).toEqual(onlyQueue(before, [minnow, fiber, greens]))
    const released = await ok(owner, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 })
    expect(released.state.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingCount: 1, nextAt: null })
    await ok(owner, { type: 'resumeActivity' })
    const completed = await player(owner)
    expect(completed.inventory).toEqual({ scrap: 6, fiber: 1, 'capture-kit': 1 })
    expect(completed.stats.crafted - before.stats.crafted).toBe(1)
    expect(completed.xp.Crafting - before.xp.Crafting).toBe(12)
    expect(completed.activities.tender).toMatchObject({ order: minnow, remainingCount: 1, queue: [fiber, greens] })
    expect((await player(owner)).stats.crafted).toBe(completed.stats.crafted)
  })
})
