import { randomUUID } from 'node:crypto'
import type { OutgoingHttpHeaders } from 'node:http'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { DELETE_PHRASE, DELETED_TENDER } from '../../src/account-contract.ts'
import type { GameCommand, GameState } from '../../src/game/types.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'
import { hideMessage } from '../../tools/moderation-core.ts'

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
const NEW_PASSWORD = 'a different long password'
let now: number
let app: Awaited<ReturnType<typeof buildApp>>

type Command = GameCommand | WorldCommand

const headers = (cookie?: string) => cookie ? { origin, cookie, 'content-type': 'application/json' } : { origin, 'content-type': 'application/json' }
const post = (path: string, body: Record<string, unknown>, cookie?: string) =>
  app.inject({ method: 'POST', url: '/api/' + path, headers: headers(cookie), payload: body })
const get = (path: string, cookie?: string) => app.inject({ method: 'GET', url: '/api/' + path, headers: cookie ? { cookie } : {} })
const sessionFrom = (response: { headers: OutgoingHttpHeaders }) => {
  const entry = response.headers['set-cookie']
  return (Array.isArray(entry) ? entry[0] : entry)?.split(';')[0] ?? ''
}

async function command(cookie: string, input: Command) {
  const response = await post('command', { id: randomUUID(), command: input }, cookie)
  expect(response.statusCode, response.body).toBe(200)
}

async function world(cookie: string) {
  const response = await get('world', cookie)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<WorldView>()
}

/** A registered account on a prepared save that can trade, chat and rank. */
async function seed(username: string) {
  const response = await post('register', { username, password: FIXTURE_PASSWORD })
  expect(response.statusCode, response.body).toBe(200)
  const state = preparedFixture(username, now, ['pebbleback', 'coilbit'], 10) as GameState
  state.stats.gathered = 25
  state.inventory.fiber = 30
  state.coins = 1000
  await pool.query('UPDATE players p SET state = $2 FROM accounts a WHERE p.account_id = a.id AND a.username = $1', [username, state])
  return sessionFrom(response)
}

const count = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0].n as number

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string; host: string }>(
    'SELECT current_database() AS name, host(inet_server_addr()) AS host',
  )
  if (target.name !== 'idle_buds_test' || !['127.0.0.1', '::1'].includes(target.host)) {
    throw new Error('Refusing to clear nonlocal or non-test data.')
  }
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-12-01T10:00:00.000Z')
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})

afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('account routes need a signed-in session', () => {
  it.each([
    ['POST', 'account/password', { currentPassword: 'x', newPassword: NEW_PASSWORD }],
    ['POST', 'account/sign-out-others', { currentPassword: 'x' }],
    ['POST', 'account/delete', { currentPassword: 'x', confirmation: DELETE_PHRASE }],
    ['GET', 'account/export', undefined],
  ] as const)('refuses %s %s without a session', async (method, path, body) => {
    const response = method === 'GET' ? await get(path) : await post(path, body!)
    expect(response.statusCode).toBe(401)
  })

  it('refuses a wrong current password on every password-gated route and changes nothing', async () => {
    const cookie = await seed('alpha')
    for (const [path, body] of [
      ['account/password', { currentPassword: 'not the password', newPassword: NEW_PASSWORD }],
      ['account/sign-out-others', { currentPassword: 'not the password' }],
      ['account/delete', { currentPassword: 'not the password', confirmation: DELETE_PHRASE }],
    ] as const) expect((await post(path, body, cookie)).statusCode, path).toBe(403)
    expect((await get('state', cookie)).statusCode).toBe(200)
    expect((await post('login', { username: 'alpha', password: FIXTURE_PASSWORD })).statusCode).toBe(200)
  })

  it('rate limits password guessing on the shared credential limiter', async () => {
    const cookie = await seed('alpha')
    const codes: number[] = []
    for (let attempt = 0; attempt < 12; attempt += 1) {
      codes.push((await post('account/sign-out-others', { currentPassword: 'wrong guess' }, cookie)).statusCode)
    }
    const limited = codes.indexOf(429)
    expect(limited).toBeGreaterThan(0)
    expect(codes.slice(0, limited).every((code) => code === 403)).toBe(true)
    expect(codes.slice(limited).every((code) => code === 429)).toBe(true)
  })
})

describe('change password and sign out elsewhere', () => {
  it('changes the password, keeps this session and signs every other one out', async () => {
    const first = await seed('alpha')
    const second = sessionFrom(await post('login', { username: 'alpha', password: FIXTURE_PASSWORD }))
    expect((await get('state', second)).statusCode).toBe(200)
    expect((await post('account/password', { currentPassword: FIXTURE_PASSWORD, newPassword: 'short' }, first)).statusCode).toBe(400)
    expect((await post('account/password', { currentPassword: FIXTURE_PASSWORD, newPassword: FIXTURE_PASSWORD }, first)).statusCode).toBe(400)
    const changed = await post('account/password', { currentPassword: FIXTURE_PASSWORD, newPassword: NEW_PASSWORD }, first)
    expect(changed.statusCode, changed.body).toBe(200)
    expect((await get('state', first)).statusCode).toBe(200)
    expect((await get('state', second)).statusCode).toBe(401)
    expect((await post('login', { username: 'alpha', password: FIXTURE_PASSWORD })).statusCode).toBe(401)
    expect((await post('login', { username: 'alpha', password: NEW_PASSWORD })).statusCode).toBe(200)
  })

  it('signs out other sessions only, after checking the password', async () => {
    const first = await seed('alpha')
    const second = sessionFrom(await post('login', { username: 'alpha', password: FIXTURE_PASSWORD }))
    const response = await post('account/sign-out-others', { currentPassword: FIXTURE_PASSWORD }, first)
    expect(response.statusCode, response.body).toBe(200)
    expect((await get('state', first)).statusCode).toBe(200)
    expect((await get('state', second)).statusCode).toBe(401)
  })
})

describe('data export', () => {
  it('contains the player data and none of the secrets', async () => {
    const alpha = await seed('alpha')
    const beta = await seed('beta')
    await command(alpha, { type: 'market.list', asset: { kind: 'item', itemId: 'fiber' }, quantity: 5, unitPrice: 10 })
    await command(alpha, { type: 'clan.create', name: 'Cinder' })
    await command(alpha, { type: 'social.friend', username: 'beta' })
    await command(alpha, { type: 'chat.send', text: 'hello from alpha' })
    await command(alpha, { type: 'pvp.publish' })
    await command(beta, { type: 'pvp.publish' })
    await command(alpha, { type: 'pvp.match' })
    const { rows: [secret] } = await pool.query(
      `SELECT a.password_hash, p.state->>'seed' AS seed FROM accounts a JOIN players p ON p.account_id = a.id WHERE a.username = 'alpha'`,
    )
    const response = await get('account/export', alpha)
    expect(response.statusCode).toBe(200)
    expect(response.headers['content-disposition']).toContain('attachment')
    const body = response.body
    const data = response.json()
    expect(data.account.username).toBe('alpha')
    expect(data.account.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/)
    expect(data.market.listings).toHaveLength(1)
    expect(data.clan.name).toBe('cinder')
    expect(data.friends).toEqual([{ username: 'beta', status: 'outgoing' }])
    expect(data.chatMessages.map((entry: { text: string }) => entry.text)).toEqual(['hello from alpha'])
    expect(data.ranked.matches).toHaveLength(1)
    expect(data.ranked.matches[0].opponent).toBe('beta')
    expect(secret.seed).toBeTruthy()
    for (const forbidden of [secret.password_hash, secret.seed, alpha.split('=')[1]]) expect(body).not.toContain(forbidden)
    expect(body).not.toMatch(/"(seed|rngCounter|password_hash|passwordHash|password|token|token_hash)"\s*:/)
  })
})

describe('account deletion', () => {
  async function scenario(name = 'alpha') {
    const alpha = await seed(name)
    const beta = await seed('beta')
    await command(alpha, { type: 'market.list', asset: { kind: 'item', itemId: 'fiber' }, quantity: 5, unitPrice: 10 })
    await command(alpha, { type: 'market.order', itemId: 'scrap', quantity: 3, unitPrice: 10 })
    await command(alpha, { type: 'clan.create', name: 'Cinder' })
    await command(beta, { type: 'clan.join', name: 'cinder' })
    await command(alpha, { type: 'social.friend', username: 'beta' })
    await command(alpha, { type: 'chat.send', text: 'goodbye soon' })
    await command(alpha, { type: 'pvp.publish' })
    await command(beta, { type: 'pvp.publish' })
    await command(beta, { type: 'pvp.match' })
    const sale = (await world(beta)).listings.find((entry) => entry.owner === name && entry.side === 'sell')!
    await command(beta, { type: 'market.fill', listingId: sale.id, quantity: 2 })
    return { alpha, beta }
  }

  it('needs the typed phrase and removes a seller and clan founder without orphaning anything', async () => {
    const { alpha, beta } = await scenario()
    expect((await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: 'delete' }, alpha)).statusCode).toBe(400)
    expect((await get('state', alpha)).statusCode).toBe(200)

    const deleted = await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: DELETE_PHRASE }, alpha)
    expect(deleted.statusCode, deleted.body).toBe(200)
    expect((await get('state', alpha)).statusCode).toBe(401)
    expect((await post('login', { username: 'alpha', password: FIXTURE_PASSWORD })).statusCode).toBe(401)

    const { rows: [tombstone] } = await pool.query(
      'SELECT id, username, password_hash, deleted_at FROM accounts WHERE deleted_at IS NOT NULL',
    )
    expect(tombstone.username).toMatch(/^deleted_[0-9a-f]{32}$/)
    expect(tombstone.password_hash).toBe('!deleted')
    for (const table of ['players', 'sessions', 'pvp_defenses', 'clan_members', 'command_receipts']) {
      expect(await count(`SELECT count(*)::int AS n FROM ${table} WHERE account_id = $1`, [tombstone.id]), table).toBe(0)
    }
    expect(await count('SELECT count(*)::int AS n FROM friendships WHERE account_a = $1 OR account_b = $1', [tombstone.id])).toBe(0)
    expect(await count('SELECT count(*)::int AS n FROM chat_messages WHERE sender_id = $1', [tombstone.id])).toBe(0)
    // Escrow: nothing stays open; the closed rows and the fill remain as history.
    expect(await count('SELECT count(*)::int AS n FROM market_listings WHERE owner_id = $1 AND remaining > 0', [tombstone.id])).toBe(0)
    expect(await count('SELECT count(*)::int AS n FROM market_listings WHERE owner_id = $1', [tombstone.id])).toBe(2)
    expect(await count('SELECT count(*)::int AS n FROM market_fills')).toBe(1)

    const view = await world(beta)
    expect(view.listings).toEqual([])
    expect(view.friends).toEqual([])
    expect(view.chat).toEqual([])
    expect(view.clan).toMatchObject({ name: 'cinder' })
    expect(view.clans.find((clan) => clan.name === 'cinder')?.members).toBe(1)
    expect(view.ranked.history).toHaveLength(1)
    expect(view.ranked.history[0]).toMatchObject({ opponent: DELETED_TENDER, isAttacker: true })
    expect(view.ranked.history[0].result.events.length).toBeGreaterThan(0)
    expect(view.ranked.leaders.map((leader) => leader.username)).toEqual(['beta'])

    // The name is free again, and the new owner is not the old history's subject.
    const again = await post('register', { username: 'alpha', password: FIXTURE_PASSWORD })
    expect(again.statusCode, again.body).toBe(200)
    expect((await world(beta)).ranked.history[0].opponent).toBe(DELETED_TENDER)
    expect((await post('register', { username: tombstone.username, password: FIXTURE_PASSWORD })).statusCode).toBe(400)
  })

  it('rewrites the old name everywhere in the opponent stored data, even after the name is registered again', async () => {
    const { beta } = await scenario('zephyrine')
    const gear = { id: 'g1', maker: 'zephyrine' }
    await pool.query(
      `UPDATE players p SET state = jsonb_set(p.state, '{equipment}', coalesce(p.state->'equipment', '[]'::jsonb) || $1::jsonb)
        FROM accounts a WHERE p.account_id = a.id AND a.username = 'beta'`, [JSON.stringify([gear])],
    )
    const { rows: [before] } = await pool.query(`SELECT count(*)::int AS n FROM pvp_matches WHERE result::text LIKE '%zephyrine%'`)
    expect(before.n).toBe(1)
    const context = {
      build: 'test', rulesVersion: 1, saveVersion: 1, screen: 'overview', viewport: { width: 1, height: 1 }, gameTime: 0,
      includesActivity: true, commands: [], errors: ['Friend request sent to zephyrine.'],
    }
    await pool.query(
      `INSERT INTO feedback (account_id, username, kind, category, message, context)
        SELECT id, username, 'bug', 'other', 'The market is slow.', $1 FROM accounts WHERE username = 'zephyrine'`, [context],
    )
    const cookie = sessionFrom(await post('login', { username: 'zephyrine', password: FIXTURE_PASSWORD }))
    const deleted = await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: DELETE_PHRASE }, cookie)
    expect(deleted.statusCode, deleted.body).toBe(200)
    expect((await post('register', { username: 'zephyrine', password: FIXTURE_PASSWORD })).statusCode).toBe(200)
    const { rows: [report] } = await pool.query('SELECT username, message, context FROM feedback')
    expect(report).toMatchObject({ username: DELETED_TENDER, message: 'The market is slow.' })
    expect(JSON.stringify(report)).not.toContain('zephyrine')
    const stored = JSON.stringify([
      (await pool.query('SELECT * FROM pvp_matches')).rows,
      (await pool.query('SELECT * FROM market_listings')).rows,
      (await pool.query(`SELECT state FROM players p JOIN accounts a ON a.id = p.account_id WHERE a.username = 'beta'`)).rows,
      (await pool.query('SELECT response FROM command_receipts')).rows,
      (await world(beta)).ranked.history,
      (await get('account/export', beta)).json(),
    ])
    expect(stored).not.toContain('zephyrine')
    expect(stored).toContain(DELETED_TENDER)
    expect(stored).toContain('"maker":"Deleted Tender"')
  })

  it('keeps moderation evidence: reports stay, reported messages are hidden, others are deleted', async () => {
    const alpha = await seed('alpha')
    const beta = await seed('beta')
    await command(alpha, { type: 'chat.send', text: 'reported words' })
    now += 5_000
    await command(alpha, { type: 'chat.send', text: 'harmless words' })
    const reportedId = (await world(beta)).chat.find((entry) => entry.text === 'reported words')!.id
    await command(beta, { type: 'chat.report', messageId: reportedId, reason: 'rude' })
    const deleted = await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: DELETE_PHRASE }, alpha)
    expect(deleted.statusCode, deleted.body).toBe(200)
    const { rows } = await pool.query('SELECT body, hidden_at FROM chat_messages')
    expect(rows.map((row) => row.body)).toEqual(['reported words'])
    expect(rows[0].hidden_at).not.toBeNull()
    expect(await count('SELECT count(*)::int AS n FROM chat_reports')).toBe(1)
  })

  it('keeps an unreported message the owner hid, hidden, instead of failing the deletion', async () => {
    const alpha = await seed('alpha')
    await command(alpha, { type: 'chat.send', text: 'owner hid this' })
    const { rows: [message] } = await pool.query('SELECT id FROM chat_messages')
    await hideMessage(pool, message.id, 'spam', { actor: 'test' })
    const deleted = await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: DELETE_PHRASE }, alpha)
    expect(deleted.statusCode, deleted.body).toBe(200)
    const { rows } = await pool.query('SELECT body, hidden_at FROM chat_messages')
    expect(rows.map((row) => row.body)).toEqual(['owner hid this'])
    expect(rows[0].hidden_at).not.toBeNull()
    expect(await count('SELECT count(*)::int AS n FROM moderation_log')).toBe(1)
  })

  it('lets an existing deleted_ account sign in while registration of that prefix stays refused', async () => {
    const hash = (await import('bcryptjs')).default.hashSync(FIXTURE_PASSWORD, 4)
    const id = randomUUID()
    await pool.query('INSERT INTO accounts (id, username, password_hash) VALUES ($1, $2, $3)', [id, 'deleted_legacy', hash])
    await pool.query('INSERT INTO players (account_id, state) VALUES ($1, $2)', [id, preparedFixture('deleted_legacy', now, ['pebbleback'], 5)])
    expect((await post('login', { username: 'deleted_legacy', password: FIXTURE_PASSWORD })).statusCode).toBe(200)
    expect((await post('register', { username: 'deleted_other', password: FIXTURE_PASSWORD })).statusCode).toBe(400)
  })

  it('disbands a clan when its last member deletes their account', async () => {
    const alpha = await seed('alpha')
    await command(alpha, { type: 'clan.create', name: 'Solo' })
    await command(alpha, { type: 'clan.contribute', quantity: 3 })
    expect(await count('SELECT count(*)::int AS n FROM clans')).toBe(1)
    const deleted = await post('account/delete', { currentPassword: FIXTURE_PASSWORD, confirmation: DELETE_PHRASE }, alpha)
    expect(deleted.statusCode, deleted.body).toBe(200)
    expect(await count('SELECT count(*)::int AS n FROM clans')).toBe(0)
    expect(await count('SELECT count(*)::int AS n FROM clan_contributions')).toBe(0)
  })
})
