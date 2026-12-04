import { createHash, randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { advance, applyCommand, publicState } from '../../src/game/index.ts'
import { PRESET_INTENT_SNAPSHOT_MAX, PRODUCTION_INTENT_SNAPSHOT_MAX } from '../../src/game/limits.ts'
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
interface Response { username: string; state: PlayerView; message: string }
type Kind = 'plan' | 'setup' | 'preset'
const kinds: Kind[] = ['plan', 'setup', 'preset']
const missing: Record<Kind, string> = {
  plan: 'Refresh the saved plan review before applying.', setup: 'Refresh the saved setup review before applying.', preset: 'Review this saved preset before applying it.',
}
const stale: Record<Kind, string> = {
  plan: 'This saved plan or configured work changed. Refresh the review and confirm again.',
  setup: 'This saved setup or configured work changed. Refresh the review and confirm again.', preset: 'This saved preset changed. Review it before applying.',
}
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 3 } as const
const greens = { kind: 'gather', nodeId: 'earth-greens', count: 2 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 5 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 2 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

// Literal public contract construction is independent of the application snapshot implementations.
function request(state: PlayerView, kind: Kind, slot = 0): GameCommand {
  const work = (id: string) => state.activities[id] ? { order: state.activities[id].order, queue: state.activities[id].queue } : null
  if (kind === 'plan') return { type: 'applyProductionPlan', slot, workerId: 'tender', expected: JSON.stringify({
    type: 'applyProductionPlan', slot, workerId: 'tender', plan: state.productionPlans?.[slot] ?? null, work: work('tender'),
  }) }
  if (kind === 'setup') {
    const workerIds = state.productionSetups?.[slot]?.workers.map(entry => entry.workerId) ?? ['tender']
    return { type: 'applyProductionSetup', slot, workerIds, expected: JSON.stringify({
      type: 'applyProductionSetup', slot, workerIds, setup: state.productionSetups?.[slot] ?? null, work: workerIds.map(work),
    }) }
  }
  return { type: 'applyPreset', slot, expected: JSON.stringify({ type: 'applyPreset', slot, preset: state.presets?.[slot] ?? null }) }
}
function fixture(name: string, paused = true) {
  const at = paused ? now - 1_000 : now
  let state = progressedFixture(name, at)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.equipment = [
    { id: 'review-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 },
    { id: 'review-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1 },
    { id: 'review-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
  ]
  state.loadout = { weapon: 'review-slinger' }
  state.productionPlans = [{ name: 'Supply batch', orders: [kit, blade] }]
  state.productionSetups = [{ name: 'Supply team', workers: [
    { workerId: 'tender', orders: [kit, blade] }, { workerId: state.buds[1].id, orders: [fiber] },
  ] }]
  state.presets = [{ name: 'Raid', budIds: [state.buds[2].id, state.buds[3].id], weapon: 'review-blade', armor: 'review-vest' }]
  state = run(state, { type: 'startActivity', order: scrap })
  state = run(state, { type: 'queueActivity', order: greens })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: fiber })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  return paused ? run(state, { type: 'pauseActivity' }, now) : state
}
async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | object, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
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
const renamed = (kind: Kind, name: string): GameCommand => kind === 'plan' ? { type: 'renameProductionPlan', slot: 0, name }
  : kind === 'setup' ? { type: 'renameProductionSetup', slot: 0, name } : { type: 'renamePreset', slot: 0, name }
function manual(state: GameState, kind: Kind) {
  if (kind === 'preset') {
    const expected = structuredClone(state)
    expected.formation = [state.buds[2].id, state.buds[3].id]
    expected.loadout = { weapon: 'review-blade', armor: 'review-vest' }
    return expected
  }
  let expected = run(run(state, { type: 'startActivity', order: kit }), { type: 'queueActivity', order: blade })
  if (kind === 'setup') expected = run(expected, { type: 'startActivity', workerId: state.buds[1].id, order: fiber })
  return expected
}
beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-04T10:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('saved application confirmation through authenticated PostgreSQL transactions', () => {
  it.each(kinds)('applies reviewed %s once across concurrent identical retries, persists restart recovery and isolates the same UUID by account', async kind => {
    const username = `apply_${kind}`, original = fixture(username), otherOriginal = fixture(`${username}_other`)
    const owner = await register(username, original), other = await register(`${username}_other`, otherOriginal)
    const before = await player(owner), otherBefore = await player(other), command = request(before, kind), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const accepted = replies[0].json<Response>()
    expect(accepted.state).toEqual(publicState(manual(original, kind)))
    expect(await player(other)).toEqual(otherBefore)
    const otherAccepted = await ok(other, request(otherBefore, kind), id)
    expect(otherAccepted.state).toEqual(publicState(manual(otherOriginal, kind)))
    await ok(owner, renamed(kind, 'Changed after success'))
    const rawAfterChange = await saved(username)
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await saved(username)).toEqual(rawAfterChange)
    expect((await send(owner, request(publicState(rawAfterChange), kind), id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await saved(username)).toEqual(rawAfterChange)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(accepted.state.version).toBe(4)
  })

  it.each(kinds)('refuses the original %s review after a real saved-source edit and retains the refusal after a fresh successful application', async kind => {
    const username = `apply_changed_${kind}`, original = fixture(username), owner = await register(username, original)
    const before = await player(owner), command = request(before, kind), id = randomUUID()
    let edit: GameCommand
    if (kind === 'plan') edit = { type: 'authorProductionPlan', slot: 0, plan: { name: 'Changed source', orders: [{ ...greens, count: 7 }] }, expected: JSON.stringify(before.productionPlans![0]) }
    else if (kind === 'setup') edit = { type: 'authorProductionSetup', slot: 0, setup: { name: 'Changed source', workers: [...before.productionSetups![0]!.workers].reverse() }, expected: JSON.stringify(before.productionSetups![0]) }
    else edit = { type: 'authorPreset', slot: 0, preset: { name: 'Changed source', budIds: [...before.presets![0]!.budIds].reverse(), weapon: 'review-slinger', armor: null }, expected: JSON.stringify(before.presets![0]) }
    const changed = await ok(owner, edit)
    const refusal = await send(owner, command, id)
    expect(refusal.statusCode, refusal.body).toBe(409)
    expect(refusal.json<Response>().message).toBe(stale[kind])
    expect(refusal.json<Response>().state).toEqual(changed.state)
    expect(publicState(await saved(username))).toEqual(changed.state)
    const refreshed = await ok(owner, request(changed.state, kind))
    if (kind === 'plan') expect(refreshed.state.activities.tender.order).toEqual({ ...greens, count: 7 })
    else if (kind === 'setup') {
      expect(refreshed.state.activities.tender).toMatchObject({ order: kit, queue: [blade] })
      expect(refreshed.state.activities[original.buds[1].id].order).toEqual(fiber)
    } else {
      expect(refreshed.state.formation).toEqual([...before.presets![0]!.budIds].reverse())
      expect(refreshed.state.loadout).toEqual({ weapon: 'review-slinger' })
    }
    expect((await send(owner, command, id)).json()).toEqual(refusal.json())
    expect(await player(owner)).toEqual(refreshed.state)
  })

  it('serializes competing production applications into one complete mutation and one unchanged-work refusal', async () => {
    const username = 'apply_competing', original = fixture(username), owner = await register(username, original), before = await player(owner)
    const commands = [request(before, 'plan'), request(before, 'setup')], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const winner = replies.findIndex(reply => reply.statusCode === 200), expected = publicState(manual(original, winner === 0 ? 'plan' : 'setup'))
    for (const reply of replies) expect(reply.json<Response>().state).toEqual(expected)
    expect(replies[1 - winner].json<Response>().message).toBe(stale[winner === 0 ? 'setup' : 'plan'])
    expect(await player(owner)).toEqual(expected)
    for (const index of [0, 1]) {
      const replay = await send(owner, commands[index], ids[index])
      expect(replay.statusCode).toBe(replies[index].statusCode)
      expect(replay.json()).toEqual(replies[index].json())
    }
  })

  it('refuses plan and setup reviews after command-time promotion and persists ordinary earned progress without replacing the new current order', async () => {
    const username = 'apply_promotion'
    let original = fixture(username, false)
    original = run(original, { type: 'startActivity', order: { ...scrap, count: 1 } })
    original = run(original, { type: 'queueActivity', order: greens })
    const owner = await register(username, original), commands = [request(original, 'plan'), request(original, 'setup')]
    now += 4_000
    const expected = publicState(advance(original, now).state)
    expect(expected.activities.tender).toMatchObject({ order: greens, queue: [], remainingCount: 2 })
    expect(expected.inventory.scrap).toBe(31)
    expect(expected.stats.gathered).toBe(original.stats.gathered + 1)
    expect(expected.xp.Mining - original.xp.Mining).toBe(8)
    for (const [index, command] of commands.entries()) {
      const id = randomUUID(), rejected = await send(owner, command, id)
      expect(rejected.statusCode).toBe(409)
      expect(rejected.json<Response>().message).toBe(stale[index === 0 ? 'plan' : 'setup'])
      expect(rejected.json<Response>().state).toEqual(expected)
      expect(publicState(await saved(username))).toEqual(expected)
      expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    }
  })

  it('accepts unchanged production intent after ordinary partial progress, a pause and reserve changes', async () => {
    const username = 'apply_progress', original = fixture(username, false), owner = await register(username, original)
    const command = request(original, 'plan')
    now += 4_500
    await ok(owner, { type: 'pauseActivity' })
    const paused = await ok(owner, { type: 'setProductionReserve', itemId: 'scrap', floor: 29 })
    expect(paused.state.activities.tender).toMatchObject({ status: 'paused', remainingCount: 2, remainingMs: 3_500 })
    const applied = await ok(owner, command)
    expect(applied.state.inventory).toEqual(paused.state.inventory)
    expect(applied.state.productionReserves).toEqual({ scrap: 29 })
    expect(applied.state.stats).toEqual(paused.state.stats)
    expect(applied.state.xp).toEqual(paused.state.xp)
    expect(applied.state.activities.tender).toMatchObject({ order: kit, queue: [blade], status: 'blocked' })
    expect(applied.state.activities[original.buds[1].id]).toEqual(paused.state.activities[original.buds[1].id])
  })

  it('revalidates real ownership loss after preset review and replays that refusal without partial formation or equipment changes', async () => {
    const username = 'apply_ownership', original = fixture(username), owner = await register(username, original)
    const command = request(original, 'preset'), id = randomUUID()
    const released = await ok(owner, { type: 'releaseBud', budId: original.buds[2].id, confirm: true })
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toBe('1 Bud in this preset is no longer owned.')
    expect(rejected.json<Response>().state).toEqual(released.state)
    expect(publicState(await saved(username))).toEqual(released.state)
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
  })

  it('replays historical success and refusal receipts for every omitted-confirmation payload without re-execution, while new IDs refuse', async () => {
    const username = 'apply_legacy', original = fixture(username), owner = await register(username, original)
    const otherUsername = 'apply_legacy_other', otherOriginal = fixture(otherUsername), other = await register(otherUsername, otherOriginal)
    const before = await player(owner), rawBefore = await saved(username)
    // These synthetic immutable receipts represent commands processed before confirmation existed.
    // Literal historical fingerprints do not use any new command builder or serializer.
    const legacy = [
      { kind: 'plan' as const, command: { type: 'applyProductionPlan', slot: 0 }, canonical: '{"slot":0,"type":"applyProductionPlan"}' },
      { kind: 'setup' as const, command: { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', original.buds[1].id] }, canonical: `{"slot":0,"type":"applyProductionSetup","workerIds":["tender",${JSON.stringify(original.buds[1].id)}]}` },
      { kind: 'preset' as const, command: { type: 'applyPreset', slot: 0 }, canonical: '{"slot":0,"type":"applyPreset"}' },
    ]
    const records = legacy.flatMap(entry => [200, 409].map(status => ({ ...entry, status, id: randomUUID(), response: {
      username, state: status === 200 ? publicState(manual(original, entry.kind)) : before,
      summary: advance(original, now).summary, message: status === 200 ? 'Historical application accepted.' : 'Historical application refused.',
    } })))
    for (const record of records) await pool.query(`INSERT INTO command_receipts(account_id,command_id,fingerprint,status_code,response)
      SELECT id,$2,$3,$4,$5 FROM accounts WHERE username=$1`, [username, record.id, createHash('sha256').update(record.canonical).digest('hex'), record.status, record.response])
    now += 25_000
    for (const record of records) {
      const replay = await send(owner, record.command, record.id)
      expect(replay.statusCode, replay.body).toBe(record.status)
      expect(replay.json()).toEqual(record.response)
      expect(await saved(username)).toEqual(rawBefore)
    }
    const otherReconciled = publicState(advance(otherOriginal, now).state)
    for (const record of records.filter(entry => entry.status === 200)) {
      // The same historical UUID in another account is a fresh unconfirmed request, never the owner's receipt.
      const rejected = await send(other, record.command, record.id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().username).toBe(otherUsername)
      expect(rejected.json<Response>().message).toBe(missing[record.kind])
      expect(rejected.json<Response>().state).toEqual(otherReconciled)
      expect((await send(other, record.command, record.id)).json()).toEqual(rejected.json())
      expect(await saved(username)).toEqual(rawBefore)
    }
    const reconciled = publicState(advance(rawBefore, now).state)
    for (const record of legacy) {
      const id = randomUUID(), rejected = await send(owner, record.command, id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().message).toBe(missing[record.kind])
      expect(rejected.json<Response>().state).toEqual(reconciled)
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
    expect((await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])).rows).toEqual([{ n: 9 }])
    expect((await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [otherUsername])).rows).toEqual([{ n: 3 }])
  })

  it('rejects malformed envelopes, forged account fields and invalid confirmation JSON atomically', async () => {
    const username = 'apply_invalid', owner = await register(username, fixture(username)), before = await player(owner)
    for (const kind of kinds) {
      const valid = request(before, kind), bound = kind === 'preset' ? PRESET_INTENT_SNAPSHOT_MAX : PRODUCTION_INTENT_SNAPSHOT_MAX
      for (const invalid of [
        { ...valid, expected: '' }, { ...valid, expected: null }, { ...valid, expected: 7 },
        { ...valid, expected: 'x'.repeat(bound + 1) }, { ...valid, accountId: 'other-account' },
      ]) {
        const rejected = await send(owner, invalid)
        expect(rejected.statusCode, rejected.body).toBe(400)
        expect(publicState(await saved(username))).toEqual(before)
      }
      for (const expected of ['{', '{}', 'null']) {
        const rejected = await send(owner, { ...valid, expected })
        expect(rejected.statusCode, rejected.body).toBe(409)
        expect(rejected.json<Response>().state).toEqual(before)
        expect(publicState(await saved(username))).toEqual(before)
      }
    }
  })
})
