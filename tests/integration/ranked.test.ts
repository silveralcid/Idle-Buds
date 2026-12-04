import { randomUUID } from 'node:crypto'
import type { OutgoingHttpHeaders } from 'node:http'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { moderate } from '../../server/moderation.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { resolveBattle, RULES_VERSION } from '../../src/game/index.ts'
import { presetApplySnapshot } from '../../src/game/presets.ts'
import { noOpponentReason } from '../../src/game/ranked.ts'
import type { RankedAvailability } from '../../src/game/ranked.ts'
import type { BattleResult, BattleTeam, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (!['postgres:', 'postgresql:'].includes(destination.protocol)
  || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)
  || destination.pathname !== '/idle_buds_test' || destination.search || destination.hash) {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 12 })
const origin = 'http://127.0.0.1:4173'
const MATCH = { type: 'pvp.match' } as const
let now: number
let app: Awaited<ReturnType<typeof buildApp>>

type Command = GameCommand | WorldCommand
interface StateResponse { username: string; state: PlayerView; message?: string }

const headers = (cookie?: string) => cookie ? { origin, cookie, 'content-type': 'application/json' } : { origin, 'content-type': 'application/json' }
const post = (path: string, body: Record<string, unknown>, cookie?: string) =>
  app.inject({ method: 'POST', url: '/api/' + path, headers: headers(cookie), payload: body })
const sessionFrom = (response: { headers: OutgoingHttpHeaders }) => {
  const entry = response.headers['set-cookie']
  return (Array.isArray(entry) ? entry[0] : entry)?.split(';')[0] ?? ''
}
const send = (cookie: string, input: Command, id: string = randomUUID()) => post('command', { id, command: input }, cookie)

async function command(cookie: string, input: Command, id?: string) {
  const response = await send(cookie, input, id)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<StateResponse>()
}

async function ranked(cookie: string) {
  const response = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<WorldView>().ranked
}

/** A registered account whose save is a prepared fixture: these species at this level, every combat skill to match. */
async function seed(username: string, species = ['pebbleback', 'coilbit'], level = 10, patch?: (state: GameState) => void) {
  const response = await post('register', { username, password: FIXTURE_PASSWORD })
  expect(response.statusCode, response.body).toBe(200)
  const state = preparedFixture(username, now, species, level)
  patch?.(state)
  await pool.query('UPDATE players p SET state = $2 FROM accounts a WHERE p.account_id = a.id AND a.username = $1', [username, state])
  return sessionFrom(response)
}

const sql = (text: string, values: unknown[] = []) => pool.query(text, values)
const forBeta = '(SELECT id FROM accounts WHERE username = \'beta\')'
const ratings = async () => (await sql('SELECT rating FROM players')).rows.map((row: { rating: number }) => row.rating)
const matchCount = async () => (await sql('SELECT count(*)::int AS n FROM pvp_matches')).rows[0].n as number

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string; host: string }>(
    'SELECT current_database() AS name, host(inet_server_addr()) AS host',
  )
  if (target.name !== 'idle_buds_test' || !['127.0.0.1', '::1'].includes(target.host)) {
    throw new Error('Refusing to clear nonlocal or non-test data.')
  }
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-11-26T10:00:00.000Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})

afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

type Excluded = keyof RankedAvailability['excluded']

describe('ranked availability tells the truth about the pool', () => {
  it('reports one eligible defense for a matching pair, and counts only', async () => {
    const a = await seed('alpha')
    const b = await seed('beta')
    await command(b, { type: 'pvp.publish' })
    const { availability } = await ranked(a)
    expect(availability).toEqual({ eligible: 1, published: 1, excluded: { progression: 0, strength: 0, rating: 0, blocked: 0, recent: 0 } })
    expect(JSON.stringify(availability)).not.toContain('beta')
  })

  const cases: [string, (attacker: string) => Promise<unknown>, Excluded][] = [
    ['a different portal progression', () => sql(`UPDATE pvp_defenses SET progression = 1 WHERE account_id = ${forBeta}`), 'progression'],
    ['a defense far weaker than the attacker', () => sql(`UPDATE pvp_defenses SET strength = 1 WHERE account_id = ${forBeta}`), 'strength'],
    ['a defender outside the rating band', () => sql(`UPDATE players SET rating = 1600 WHERE account_id = ${forBeta}`), 'rating'],
    ['a blocked pair', (attacker) => command(attacker, { type: 'social.block', username: 'beta' }), 'blocked'],
  ]
  it.each(cases)('excludes %s from availability and refuses the match with the same reason', async (_name, mutate, key) => {
    const a = await seed('alpha')
    const b = await seed('beta')
    await command(a, { type: 'pvp.publish' })
    await command(b, { type: 'pvp.publish' })
    expect((await ranked(a)).availability?.eligible).toBe(1)
    await mutate(a)
    const { availability } = await ranked(a)
    expect(availability).toMatchObject({ eligible: 0, published: 1 })
    expect(availability!.excluded[key]).toBe(1)
    const before = await ratings()
    const refused = await send(a, MATCH)
    expect(refused.statusCode).toBe(409)
    expect(refused.json<StateResponse>().message).toBe(noOpponentReason(availability!, now))
    expect(await ratings()).toEqual(before)
    expect(await matchCount()).toBe(0)
  })

  it('never counts yourself, a banned Tender, or a defense from older battle rules, and asks a stale defender to republish', async () => {
    const a = await seed('alpha')
    const b = await seed('beta')
    await command(a, { type: 'pvp.publish' })
    const alone = (await ranked(a)).availability
    expect(alone).toMatchObject({ eligible: 0, published: 0 })
    expect((await send(a, MATCH)).json<StateResponse>().message).toBe(noOpponentReason(alone!, now))

    await command(b, { type: 'pvp.publish' })
    await sql(`UPDATE pvp_defenses SET rules_version = ${RULES_VERSION - 1} WHERE account_id = ${forBeta}`)
    expect((await ranked(a)).availability).toMatchObject({ eligible: 0, published: 0 })
    expect((await send(a, MATCH)).statusCode).toBe(409)
    expect((await ranked(b)).defense).toMatchObject({ published: true, stale: true })
    await command(b, { type: 'pvp.publish' })
    expect((await ranked(b)).defense).toMatchObject({ published: true, stale: false })
    expect((await ranked(a)).availability?.eligible).toBe(1)

    expect(await moderate(pool, 'ban', 'beta')).toBe(true)
    expect((await ranked(a)).availability).toMatchObject({ eligible: 0, published: 0 })
    expect((await send(a, MATCH)).statusCode).toBe(409)
    expect(await matchCount()).toBe(0)
  })

  it('does not offer ranked before it is unlocked or without a Bud in the formation, and rejects publishing and matching', async () => {
    const locked = await seed('alpha', undefined, undefined, (state) => { state.stats.catches = 0 })
    const empty = await seed('beta', undefined, undefined, (state) => { state.formation = [] })
    const open = await seed('gamma')
    await command(open, { type: 'pvp.publish' })
    for (const [cookie, message] of [
      [locked, 'Catch a wild Bud and win three encounters to unlock ranked play.'],
      [empty, 'Add at least one Bud to your formation for ranked play.'],
    ] as const) {
      expect((await ranked(cookie)).availability).toBeNull()
      for (const type of ['pvp.publish', 'pvp.match'] as const) {
        const response = await send(cookie, { type })
        expect(response.statusCode).toBe(409)
        expect(response.json<StateResponse>().message).toBe(message)
      }
    }
    expect(await matchCount()).toBe(0)
  })

  it('excludes a recently fought opponent for five minutes and says when they return', async () => {
    const a = await seed('alpha')
    const b = await seed('beta')
    await command(b, { type: 'pvp.publish' })
    await command(a, MATCH)
    const playedAt = now
    now += 31_000
    const { availability } = await ranked(a)
    expect(availability).toMatchObject({ eligible: 0, published: 1, excluded: { recent: 1 }, nextAt: playedAt + 300_000 })
    expect((await send(a, MATCH)).json<StateResponse>().message).toBe('You fought everyone available recently — next opponent in 5m.')
    expect(await matchCount()).toBe(1)
    now = playedAt + 300_001
    expect((await ranked(a)).availability?.eligible).toBe(1)
  })
})

describe('ranked snapshots, retries and replays', () => {
  it('keeps a published defense and every stored match unchanged while the defender changes everything', async () => {
    const a = await seed('alpha')
    const b = await seed('beta', ['pebbleback', 'coilbit', 'spriglet'])
    await command(b, { type: 'pvp.publish' })
    const defense = async () => (await sql(`SELECT team, rules_version, strength, progression FROM pvp_defenses WHERE account_id = ${forBeta}`)).rows[0]
    const snapshot = await defense()
    await command(a, MATCH)
    const first = (await sql('SELECT * FROM pvp_matches')).rows[0]
    expect(first.defender_team).toEqual(snapshot.team)

    const { state } = await command(b, { type: 'equip', slot: 'weapon', gearId: null })
    await command(b, { type: 'equip', slot: 'armor', gearId: null })
    await command(b, { type: 'setFormation', budIds: [state.buds[2].id] })
    const savedPreset = await command(b, { type: 'savePreset', slot: 0, name: 'Solo' })
    await command(b, { type: 'setFormation', budIds: [] })
    await command(b, { type: 'applyPreset', slot: 0, expected: presetApplySnapshot(savedPreset.state, 0) })
    await command(b, { type: 'setFormation', budIds: [] })
    for (const bud of state.buds) await command(b, { type: 'releaseBud', budId: bud.id, confirm: true })
    expect((await command(b, { type: 'setFormation', budIds: [] })).state.buds).toHaveLength(0)

    expect(await defense()).toEqual(snapshot)
    expect((await sql('SELECT * FROM pvp_matches WHERE id = $1', [first.id])).rows[0]).toEqual(first)
    expect((await ranked(a)).history[0].result.initial?.right).toEqual(snapshot.team)
    now += 301_000
    await command(a, MATCH)
    const second = (await sql('SELECT * FROM pvp_matches WHERE id <> $1', [first.id])).rows[0]
    expect(second.defender_team).toEqual(snapshot.team)
  })

  it('creates at most one match from concurrent challenges and applies a retried command once', async () => {
    const a = await seed('alpha')
    for (const name of ['beta', 'gamma']) await command(await seed(name), { type: 'pvp.publish' })
    const results = await Promise.all([send(a, MATCH), send(a, MATCH)])
    expect(results.map((response) => response.statusCode).sort()).toEqual([200, 429])
    expect(await matchCount()).toBe(1)

    now += 31_000
    const id = randomUUID()
    const first = await command(a, MATCH, id)
    const afterFirst = await ratings()
    expect(await command(a, MATCH, id)).toEqual(first)
    expect(await ratings()).toEqual(afterFirst)
    expect(await matchCount()).toBe(2)
    expect(afterFirst.reduce((sum, rating) => sum + rating, 0)).toBe(3000)
  })

  it('serves two Tenders challenging each other at once without an error, from one match', async () => {
    const a = await seed('alpha')
    const b = await seed('beta')
    await command(a, { type: 'pvp.publish' })
    await command(b, { type: 'pvp.publish' })
    const results = await Promise.all([send(a, MATCH), send(b, MATCH)])
    expect(results.map((response) => response.statusCode).sort()).toEqual([200, 409])
    expect(await matchCount()).toBe(1)
    expect((await ratings()).reduce((sum, rating) => sum + rating, 0)).toBe(2000)
  })

  it('reproduces a stored result from its stored teams and seed under the current rules', async () => {
    const a = await seed('alpha', ['pebbleback', 'coilbit', 'spriglet'], 20)
    const b = await seed('beta', ['shardram', 'tinwhisker'], 20)
    await command(b, { type: 'pvp.publish' })
    await command(a, MATCH)
    const { rows: [match] } = await sql('SELECT attacker_team, defender_team, seed, result, rules_version FROM pvp_matches')
    expect(match.rules_version).toBe(RULES_VERSION)
    const replay = resolveBattle(match.attacker_team as BattleTeam, match.defender_team as BattleTeam, match.seed as string)
    expect(replay).toEqual(match.result as BattleResult)
    expect(replay.version).toBe(RULES_VERSION)
  })
})
