import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, inventorySlotsUsed, publicState } from '../../src/game/index.ts'
import { presetApplySnapshot } from '../../src/game/presets.ts'
import type { FormationPreset, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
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
type Author = Extract<GameCommand, { type: 'authorPreset' }>
const solo: FormationPreset = { name: 'Solo', budIds: [], weapon: null, armor: null }
const conflict = 'This saved preset changed while you were editing. Close the editor and reopen it before saving.'
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
function authored(preset = solo, slot = 0, expected = 'null'): Author { return { type: 'authorPreset', slot, preset, expected } }
function fixture(name: string) {
  let state = progressedFixture(name, now - 1_000)
  state.inventory = { scrap: 40, fiber: 20 }
  state.equipment = [
    { id: `${name}-blade`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: `${name}-slinger`, definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1, technique: 'Guard' },
    { id: `${name}-vest`, definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
    { id: `${name}-maul`, definitionId: 'basalt-maul', slot: 'weapon', bonus: 5 },
  ]
  state.loadout = { weapon: `${name}-blade`, armor: `${name}-vest` }
  state.productionPlans = [{ name: 'Keep work', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 20 }] }]
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } })
  state = run(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
  return run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, now)
}
async function register(username: string, state: GameState) {
  const response = await app.inject({ method: 'POST', url: '/api/register', headers: { origin }, payload: { username, password: FIXTURE_PASSWORD } })
  expect(response.statusCode, response.body).toBe(200)
  await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username])
  const cookies = response.headers['set-cookie']
  return (Array.isArray(cookies) ? cookies[0] : cookies)!.split(';')[0]
}
const send = (cookie: string, command: GameCommand | WorldCommand, id: string = randomUUID()) => app.inject({ method: 'POST', url: '/api/command', headers: { origin, cookie }, payload: { id, command } })
async function ok(cookie: string, command: GameCommand | WorldCommand, id?: string) {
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
  now = Date.parse('2026-12-03T22:00:00Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('preset authoring through authenticated PostgreSQL transactions', () => {
  it('saves only the selected preset during patrol, preserves ranked defense and pending work, and persists isolated idempotent receipts across restart', async () => {
    const original = fixture('preset_draft_owner')
    original.breeding = { primaryId: original.buds[1].id, secondaryId: original.buds[4].id, speciesId: 'coilbit', readyAt: now + 100_000, enhanced: false }
    while (inventorySlotsUsed(original) < inventoryCapacity(original)) original.equipment.push({ id: `pa-full-${original.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    original.pendingRewards = { Mining: { items: { 'portal-dust': 2 }, gear: [] } }
    original.presets = [null, { ...solo, name: 'Keep slot' }]
    const owner = await register('preset_draft_owner', original), other = await register('preset_draft_other', fixture('preset_draft_other'))
    await ok(owner, { type: 'pvp.publish' })
    const defense = (await pool.query('SELECT * FROM pvp_defenses WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', ['preset_draft_owner'])).rows
    expect(defense).toHaveLength(1)
    const before = await player(owner), otherBefore = await player(other)
    const draft: FormationPreset = { name: ' Tomorrow ', budIds: [original.buds[1].id, original.buds[0].id], weapon: 'preset_draft_owner-maul', armor: null }
    const command = authored(draft), id = randomUUID()
    const replies = await Promise.all([send(owner, command, id), send(owner, command, id)])
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    expect(replies[0].json()).toEqual(replies[1].json())
    const saved = replies[0].json<Response>()
    expect(saved.state.presets).toEqual([{ ...draft, name: 'Tomorrow' }, before.presets![1]])
    expect({ ...saved.state, presets: before.presets }).toEqual(before)
    expect(saved.state.activities.tender).toMatchObject({ order: { kind: 'battle', zoneId: 'earth' }, status: 'running', nextAt: before.activities.tender.nextAt })
    expect((await send(owner, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(saved.state, 0) })).statusCode).toBe(409)
    expect(await player(other)).toEqual(otherBefore)
    const foreign = await send(other, command, id)
    expect(foreign.statusCode).toBe(409)
    expect(foreign.json<Response>().message).toContain('currently owned Buds')
    expect(foreign.json<Response>().state).toEqual(otherBefore)
    expect((await send('', command)).statusCode).toBe(401)
    await app.close()
    app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
    expect(await player(owner)).toEqual(saved.state)
    expect((await send(owner, command, id)).json()).toEqual(saved)
    expect((await send(owner, { ...command, preset: { ...draft, name: 'Different' } }, id)).statusCode).toBe(409)
    expect((await pool.query('SELECT * FROM pvp_defenses WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', ['preset_draft_owner'])).rows).toEqual(defense)
    const receipts = await pool.query('SELECT account_id,count(*)::int AS n FROM command_receipts WHERE command_id=$1 GROUP BY account_id', [id])
    expect(receipts.rows).toHaveLength(2)
    expect(receipts.rows.every(row => row.n === 1)).toBe(true)
    expect(saved.state.version).toBe(4)
  })

  it('serializes competing edits into one save and one durable conflict, while other slots remain independent', async () => {
    const owner = await register('preset_draft_race', fixture('preset_draft_race'))
    const commands = [authored({ ...solo, name: 'First' }), authored({ ...solo, name: 'Second' })], ids = [randomUUID(), randomUUID()]
    const replies = await Promise.all(commands.map((command, index) => send(owner, command, ids[index])))
    expect(replies.map(reply => reply.statusCode).sort()).toEqual([200, 409])
    const winner = replies.findIndex(reply => reply.statusCode === 200), loser = 1 - winner
    expect(replies[loser].json<Response>().message).toBe(conflict)
    const current = await player(owner)
    expect(current.presets).toEqual([commands[winner].preset])
    for (const [index, command] of commands.entries()) expect((await send(owner, command, ids[index])).json()).toEqual(replies[index].json())
    const otherSlot = await ok(owner, authored({ ...solo, name: 'Independent' }, 2))
    const source = commands[winner].preset
    const reversedKeys = JSON.stringify({ armor: source.armor, weapon: source.weapon, budIds: source.budIds, name: source.name })
    const edited = await ok(owner, authored({ ...solo, name: 'Edited winner' }, 0, reversedKeys))
    expect(edited.state.presets).toEqual([{ ...solo, name: 'Edited winner' }, null, { ...solo, name: 'Independent' }])
    expect(edited.state.activities).toEqual(otherSlot.state.activities)
    expect((await send(owner, commands[loser], ids[loser])).json()).toEqual(replies[loser].json())
    expect(await player(owner)).toEqual(edited.state)
  })

  it('rejects Bud and gear references moved into real marketplace escrow and permits only explicit owned remapping', async () => {
    const original = fixture('preset_draft_escrow'), owner = await register('preset_draft_escrow', original)
    const draft: FormationPreset = { name: 'Earlier owned', budIds: [original.buds[4].id], weapon: 'preset_draft_escrow-slinger', armor: null }
    await ok(owner, authored(draft))
    await ok(owner, { type: 'market.list', asset: { kind: 'bud', instanceId: original.buds[4].id }, quantity: 1, unitPrice: 10 })
    await ok(owner, { type: 'market.list', asset: { kind: 'gear', instanceId: 'preset_draft_escrow-slinger' }, quantity: 1, unitPrice: 10 })
    const escrowed = await player(owner), command = authored({ ...draft, name: 'Edit after sale' }, 0, JSON.stringify(draft)), id = randomUUID()
    const rejected = await send(owner, command, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().message).toContain('currently owned Buds')
    expect(rejected.json<Response>().state).toEqual(escrowed)
    const gearOnly = await send(owner, authored({ ...draft, budIds: [original.buds[5].id] }, 0, JSON.stringify(draft)))
    expect(gearOnly.statusCode).toBe(409)
    expect(gearOnly.json<Response>().message).toContain('currently owned equipment')
    const remapped: FormationPreset = { name: 'Remapped', budIds: [original.buds[5].id], weapon: 'preset_draft_escrow-blade', armor: 'preset_draft_escrow-vest' }
    const saved = await ok(owner, authored(remapped, 0, JSON.stringify(draft)))
    expect(saved.state.presets).toEqual([remapped])
    expect({ ...saved.state, presets: escrowed.presets }).toEqual(escrowed)
    expect((await send(owner, command, id)).json()).toEqual(rejected.json())
    expect(await player(owner)).toEqual(saved.state)
    expect((await pool.query('SELECT asset_kind,remaining FROM market_listings WHERE owner_id=(SELECT id FROM accounts WHERE username=$1) ORDER BY asset_kind', ['preset_draft_escrow'])).rows).toEqual([{ asset_kind: 'bud', remaining: 1 }, { asset_kind: 'gear', remaining: 1 }])
    await ok(owner, { type: 'stopActivity' })
    const applied = await ok(owner, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(saved.state, 0) })
    expect(applied.state.formation).toEqual(remapped.budIds)
    expect(applied.state.loadout).toEqual({ weapon: remapped.weapon, armor: remapped.armor })
  })

  it('retains ordinary elapsed reconciliation on rejection, strict malformed envelopes and fixed slot state', async () => {
    let original = fixture('preset_draft_reconcile')
    original = run(original, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 5 } })
    original.presets = [{ ...solo, name: 'Keep' }]
    const owner = await register('preset_draft_reconcile', original), id = randomUUID()
    now += 5_000
    const expected = publicState(advance(original, now).state)
    const invalid = authored({ ...solo, budIds: ['foreign-bud'] }, 0, JSON.stringify(original.presets[0]))
    const rejected = await send(owner, invalid, id)
    expect(rejected.statusCode).toBe(409)
    expect(rejected.json<Response>().state).toEqual(expected)
    expect(expected.activities.tender).toMatchObject({ remainingCount: 4, remainingMs: 3_000, nextAt: original.lastAt + 8_000 })
    expect(expected.inventory.scrap).toBe(42)
    const malformed = { ...authored(), accountId: 'other' } as unknown as GameCommand
    expect((await send(owner, malformed)).statusCode).toBe(400)
    expect(await player(owner)).toEqual(expected)
    const duplicateBud = authored({ ...solo, budIds: [original.buds[4].id, original.buds[4].id] }, 0, JSON.stringify(original.presets[0]))
    const duplicate = await send(owner, duplicateBud)
    expect(duplicate.statusCode).toBe(409)
    expect(duplicate.json<Response>().message).toBe('Preset Buds must be unique.')
    expect(await player(owner)).toEqual(expected)
    expect((await send(owner, invalid, id)).json()).toEqual(rejected.json())
    const accepted = await ok(owner, authored({ ...solo, name: 'After reconcile' }, 0, JSON.stringify(original.presets[0])))
    expect({ ...accepted.state, presets: expected.presets }).toEqual(expected)
  })
})
