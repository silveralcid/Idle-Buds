import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { allFeedback } from '../../server/feedback.ts'
import type { FeedbackContext } from '../../server/feedback-types.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (destination.pathname !== '/idle_buds_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)) {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const origin = 'http://127.0.0.1:4173'
let app: Awaited<ReturnType<typeof buildApp>>

const context: FeedbackContext = {
  build: '0.1.0-dev.1', rulesVersion: 2, saveVersion: 4, screen: '#overview', viewport: { width: 1280, height: 800 },
  gameTime: 1_700_000_000_000, includesActivity: true,
  commands: [{ type: 'startActivity', result: 'accepted' }, { type: 'market.list', result: 'rejected' }],
  errors: ['TypeError: boom'],
}
const report = (extra: Record<string, unknown> = {}) => ({ kind: 'bug', category: 'gameplay', message: 'Something broke', context, ...extra })

function post(path: string, body: unknown, cookie?: string) {
  return app.inject({
    method: 'POST', url: '/api/' + path, payload: body as Record<string, unknown>,
    headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  })
}

async function register(username: string) {
  const response = await post('register', { username, password: 'Feedback test password 2026!' })
  expect(response.statusCode).toBe(200)
  const entry = response.headers['set-cookie']
  return (Array.isArray(entry) ? entry[0] : entry)!.split(';')[0]
}

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts CASCADE')
  app = await buildApp({ pool, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

describe('POST /api/feedback', () => {
  it('requires a session', async () => {
    expect((await post('feedback', report())).statusCode).toBe(401)
    expect((await allFeedback(pool)).length).toBe(0)
  })

  it('stores a validated report with its context and the sender', async () => {
    const cookie = await register('reporter')
    const response = await post('feedback', report(), cookie)
    expect(response.statusCode, response.body).toBe(201)
    const [row] = await allFeedback(pool)
    expect(row).toMatchObject({ username: 'reporter', kind: 'bug', category: 'gameplay', message: 'Something broke', context })
  })

  it('trims text, and accepts a report with activity switched off', async () => {
    const cookie = await register('quiet')
    const off = { ...context, includesActivity: false, commands: [], errors: [] }
    expect((await post('feedback', report({ message: '  hello  ', context: off }), cookie)).statusCode).toBe(201)
    expect((await allFeedback(pool))[0]).toMatchObject({ message: 'hello', context: off })
  })

  it.each([
    ['unknown kind', { kind: 'spam' }],
    ['category from another kind', { kind: 'feedback', category: 'gameplay' }],
    ['empty message', { message: '   ' }],
    ['message over 2000', { message: 'a'.repeat(2001) }],
    ['NUL in message', { message: 'a\0b' }],
    ['lone surrogate', { message: 'a\ud800' }],
    ['extra field', { token: 'x' }],
    ['extra context field', { context: { ...context, cookie: 'x' } }],
    ['command with a payload', { context: { ...context, commands: [{ type: 'send', result: 'accepted', text: 'hi' }] } }],
    ['free text as a command type', { context: { ...context, commands: [{ type: 'hello world', result: 'accepted' }] } }],
    ['eleven commands', { context: { ...context, commands: Array.from({ length: 11 }, () => context.commands[0]) } }],
    ['six errors', { context: { ...context, errors: Array.from({ length: 6 }, (_, index) => `e${index}`) } }],
    ['long error', { context: { ...context, errors: ['x'.repeat(301)] } }],
    ['activity while switched off', { context: { ...context, includesActivity: false } }],
    ['full URL as screen', { context: { ...context, screen: 'http://example.com/?token=abc def' } }],
    ['fractional viewport', { context: { ...context, viewport: { width: 1.5, height: 800 } } }],
  ])('rejects %s', async (_name, extra) => {
    const cookie = await register('strict')
    expect((await post('feedback', report(extra), cookie)).statusCode).toBe(400)
    expect((await allFeedback(pool)).length).toBe(0)
  })

  it('limits each account to 10 reports an hour without affecting another account', async () => {
    const cookie = await register('chatty')
    const other = await register('calm')
    for (let index = 0; index < 10; index += 1) expect((await post('feedback', report(), cookie)).statusCode).toBe(201)
    expect((await post('feedback', report(), cookie)).statusCode).toBe(429)
    expect((await post('feedback', report(), other)).statusCode).toBe(201)
  })

  it('limits crash reports to 3 per 10 minutes and frees them as they age', async () => {
    const cookie = await register('crashy')
    const crash = report({ kind: 'error', category: 'crash' })
    for (let index = 0; index < 3; index += 1) expect((await post('feedback', crash, cookie)).statusCode).toBe(201)
    expect((await post('feedback', crash, cookie)).statusCode).toBe(429)
    expect((await post('feedback', report(), cookie)).statusCode).toBe(201)
    await pool.query("UPDATE feedback SET created_at = now() - interval '11 minutes' WHERE kind = 'error'")
    expect((await post('feedback', crash, cookie)).statusCode).toBe(201)
  })

  it('rejects other origins and non-JSON like every other write', async () => {
    const cookie = await register('guarded')
    const hostile = await app.inject({ method: 'POST', url: '/api/feedback', payload: report() as Record<string, unknown>, headers: { origin: 'http://evil.example', 'content-type': 'application/json', cookie } })
    expect(hostile.statusCode).toBe(403)
  })
})
