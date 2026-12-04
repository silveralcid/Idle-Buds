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
type DeletionRequest = Extract<GameCommand, { type: 'clearProductionPlan' | 'clearProductionSetup' | 'clearPreset' }> & { expected: string }
const kinds: Kind[] = ['plan', 'setup', 'preset']
const fields = { plan: 'productionPlans', setup: 'productionSetups', preset: 'presets' } as const
const types = { plan: 'clearProductionPlan', setup: 'clearProductionSetup', preset: 'clearPreset' } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 2 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 5 } as const
const source = (state: PlayerView, kind: Kind) => state[fields[kind]]?.[0] ?? null
const missing = (kind: Kind) => `Review this saved ${kind} before deleting it.`
const stale = (kind: Kind) => `This saved ${kind} changed. Review it before deleting.`

// Derive public wire payloads from the stated contract, without importing the new deletion helpers.
function request(state: PlayerView, kind: Kind): DeletionRequest {
  return { type: types[kind], slot: 0, expected: JSON.stringify({ type: types[kind], slot: 0, source: source(state, kind) }) }
}
function replacement(state: PlayerView, kind: Kind): GameCommand {
  const name = 'Newly authored intent', expected = JSON.stringify(source(state, kind))
  if (kind === 'plan') return { type: 'authorProductionPlan', slot: 0, plan: { name, orders: [fiber] }, expected }
  if (kind === 'setup') return { type: 'authorProductionSetup', slot: 0, setup: { name, workers: [
    { workerId: state.buds[1].id, orders: [fiber] }, { workerId: 'tender', orders: [fiber] },
  ] }, expected }
  return { type: 'authorPreset', slot: 0, preset: { name, budIds: [state.buds[3].id, state.buds[2].id], weapon: null, armor: null }, expected }
}
function withoutSelected<T extends GameState | PlayerView>(state: T, kind: Kind): T {
  const expected = structuredClone(state)
  delete expected[fields[kind]]
  return expected
}
function fixture(name: string, paused = true) {
  const at = paused ? now - 1_000 : now
  let state = progressedFixture(name, at)
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.equipment = [{ id: 'delete-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2 }]
  state.loadout = { weapon: 'delete-blade' }
  state.formation = [state.buds[2].id]
  state.productionPlans = [{ name: 'Reviewed plan', orders: [scrap] }]
  state.productionSetups = [{ name: 'Reviewed setup', workers: [
    { workerId: 'tender', orders: [scrap] }, { workerId: state.buds[1].id, orders: [fiber] },
  ] }]
  state.presets = [{ name: 'Reviewed preset', budIds: [state.buds[2].id, state.buds[3].id], weapon: 'delete-blade', armor: null }]
  state = applyCommand(state, { type: 'startActivity', order: { ...scrap, count: 6 } }, at).state
  state = applyCommand(state, { type: 'queueActivity', order: fiber }, at).state
  return paused ? applyCommand(state, { type: 'pauseActivity' }, now).state : state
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
beforeEach(async () => {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-04T12:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('reviewed saved deletion through authenticated PostgreSQL transactions', () => {
  it.each(kinds)('deletes reviewed %s exactly once, keeps a recreated source through original-ID recovery and isolates accounts', async kind => {
    const username = `delete_${kind}`, original = fixture(username), owner = await register(username, original)
    const otherUsername = `${username}_other`, otherOriginal = fixture(otherUsername), other = await register(otherUsername, otherOriginal)
    const before = await player(owner), otherBefore = await player(other), command = request(before, kind), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    const accepted = replies[0].json<Response>()
    expect(replies[1].json()).toEqual(accepted)
    expect(accepted.state).toEqual(publicState(withoutSelected(original, kind)))
    expect(await player(other)).toEqual(otherBefore)
    const otherAccepted = await ok(other, request(otherBefore, kind), id)
    expect(otherAccepted.state).toEqual(publicState(withoutSelected(otherOriginal, kind)))
    const recreated = await ok(owner, replacement(accepted.state, kind))
    expect(source(recreated.state, kind)?.name).toBe('Newly authored intent')
    const rawRecreated = await saved(username)
    // Model a response lost after commit: resubmit the same immutable request, despite newer source.
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await saved(username)).toEqual(rawRecreated)
    expect((await send(owner, request(recreated.state, kind), id)).statusCode).toBe(409)
    expect((await send('', command)).statusCode).toBe(401)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect((await send(owner, command, id)).json()).toEqual(accepted)
    expect(await saved(username)).toEqual(rawRecreated)
    const receipts = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toEqual([{ n: 1 }, { n: 1 }])
    expect(accepted.state.version).toBe(4)
  })

  it.each(kinds)('refuses the original %s deletion after a real author command and retains the refusal after refreshed deletion', async kind => {
    const username = `delete_changed_${kind}`, original = fixture(username), owner = await register(username, original)
    const before = await player(owner), command = request(before, kind), id = randomUUID()
    const changed = await ok(owner, replacement(before, kind))
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json<Response>().message).toBe(stale(kind))
    expect(rejected.json<Response>().state).toEqual(changed.state)
    expect(publicState(await saved(username))).toEqual(changed.state)
    const refreshed = await ok(owner, request(changed.state, kind))
    expect(refreshed.state).toEqual(withoutSelected(changed.state, kind))
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(refreshed.state)
  })

  it.each(kinds)('serializes an author/delete race for %s without deleting the winning replacement', async kind => {
    const username = `delete_race_${kind}`, owner = await register(username, fixture(username)), before = await player(owner)
    const commands = [replacement(before, kind), request(before, kind)], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const after = await player(owner)
    if (replies[0].statusCode === 200) {
      expect(source(after, kind)?.name).toBe('Newly authored intent')
      expect(replies[1].json<Response>().message).toBe(stale(kind))
      expect(after).toEqual(replies[0].json<Response>().state)
    } else {
      expect(source(after, kind)).toBeNull()
      expect(replies[0].json<Response>().message).toMatch(/changed/)
      expect(after).toEqual(withoutSelected(before, kind))
    }
    const selected = fields[kind]
    expect({ ...after, [selected]: before[selected] }).toEqual(before)
    for (const index of [0, 1]) {
      const replay = await send(owner, commands[index], ids[index])
      expect(replay.statusCode).toBe(replies[index].statusCode)
      expect(replay.json()).toEqual(replies[index].json())
    }
    expect(await player(owner)).toEqual(after)
  })

  it('allows unchanged reviewed intent across earned progress and preserves the reconciled gameplay exactly', async () => {
    const username = 'delete_progress', original = fixture(username, false), owner = await register(username, original)
    const commands = kinds.map(kind => request(original, kind))
    now += 4_500
    let expected = publicState(advance(original, now).state)
    expect(expected.activities.tender).toMatchObject({ remainingCount: 5, remainingMs: 3_500 })
    expect(expected.inventory.scrap).toBe(31)
    for (const [index, kind] of kinds.entries()) {
      expected = withoutSelected(expected, kind)
      const deleted = await ok(owner, commands[index])
      expect(deleted.state).toEqual(expected)
      expect(publicState(await saved(username))).toEqual(expected)
    }
  })

  it('replays historical omitted-confirmation success and refusal receipts after source changes without re-execution', async () => {
    const username = 'delete_legacy', original = fixture(username), owner = await register(username, original)
    const otherUsername = 'delete_legacy_other', otherOriginal = fixture(otherUsername), other = await register(otherUsername, otherOriginal)
    const before = await player(owner)
    // Synthetic immutable receipts from before confirmation existed, with literal historical fingerprints.
    const legacy = [
      { kind: 'plan' as const, command: { type: 'clearProductionPlan', slot: 0 }, canonical: '{"slot":0,"type":"clearProductionPlan"}',
        accepted: 'Production plan Reviewed plan deleted.', refused: 'This production plan slot is empty.' },
      { kind: 'setup' as const, command: { type: 'clearProductionSetup', slot: 0 }, canonical: '{"slot":0,"type":"clearProductionSetup"}',
        accepted: 'Production setup deleted.', refused: 'This production setup slot is empty.' },
      { kind: 'preset' as const, command: { type: 'clearPreset', slot: 0 }, canonical: '{"slot":0,"type":"clearPreset"}',
        accepted: 'Preset Reviewed preset cleared.', refused: 'This preset slot is empty.' },
    ]
    const records = legacy.flatMap(entry => [200, 409].map(status => {
      // Old clear succeeded for the populated source or refused an already empty selected slot.
      // Both responses therefore contain the selected field absent, with their real historical message.
      const empty = withoutSelected(original, entry.kind)
      return { ...entry, status, id: randomUUID(), response: {
        username, state: publicState(empty), summary: advance(status === 200 ? original : empty, now).summary,
        message: status === 200 ? entry.accepted : entry.refused,
      } }
    }))
    for (const record of records) await pool.query(`INSERT INTO command_receipts(account_id,command_id,fingerprint,status_code,response)
      SELECT id,$2,$3,$4,$5 FROM accounts WHERE username=$1`, [username, record.id, createHash('sha256').update(record.canonical).digest('hex'), record.status, record.response])
    let changed = before
    for (const kind of kinds) changed = (await ok(owner, replacement(changed, kind))).state
    const rawChanged = await saved(username)
    now += 25_000
    for (const record of records) {
      const replay = await send(owner, record.command, record.id)
      expect(replay.statusCode, replay.body).toBe(record.status)
      expect(replay.json()).toEqual(record.response)
      expect(await saved(username)).toEqual(rawChanged)
    }
    const otherReconciled = publicState(advance(otherOriginal, now).state)
    for (const record of records.filter(entry => entry.status === 200)) {
      const rejected = await send(other, record.command, record.id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().username).toBe(otherUsername)
      expect(rejected.json<Response>().message).toBe(missing(record.kind))
      expect(rejected.json<Response>().state).toEqual(otherReconciled)
      expect((await send(other, record.command, record.id)).json()).toEqual(rejected.json())
      expect(await saved(username)).toEqual(rawChanged)
    }
    const reconciled = publicState(advance(rawChanged, now).state)
    for (const record of legacy) {
      const id = randomUUID(), rejected = await send(owner, record.command, id)
      expect(rejected.statusCode, rejected.body).toBe(409)
      expect(rejected.json<Response>().message).toBe(missing(record.kind))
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
    expect((await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])).rows).toEqual([{ n: 12 }])
    expect((await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [otherUsername])).rows).toEqual([{ n: 3 }])
  })

  it('rejects forged fields, malformed envelopes and invalid confirmation JSON without deleting any saved intent', async () => {
    const username = 'delete_invalid', owner = await register(username, fixture(username)), before = await player(owner)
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
