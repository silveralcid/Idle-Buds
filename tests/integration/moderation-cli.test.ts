import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Pool } from 'pg'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { hideMessage, listReports, renderReport, renderReports, resolveReport, restoreMessage, showReport } from '../../tools/moderation-core.ts'

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (destination.pathname !== '/idle_buds_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)) {
  throw new Error('Integration fixtures require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 4 })
const run = promisify(execFile)
const HASH = 'secret-password-hash-do-not-print'
const TOKEN = 'secret-session-token-hash'
const ids = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
const msg = (n: number) => `10000000-0000-4000-8000-00000000000${n}`
const at = new Date('2026-12-01T12:00:00Z')

async function account(index: number, username: string, deleted = false) {
  await pool.query('INSERT INTO accounts (id, username, password_hash, deleted_at) VALUES ($1, $2, $3, $4)',
    [ids[index], deleted ? `deleted_${ids[index].replaceAll('-', '')}` : username, HASH, deleted ? at : null])
}
const cli = (...args: string[]) => run(process.execPath, ['tools/moderation.mjs', ...args], { env: { ...process.env, DATABASE_URL: testUrl } })
const counts = async () => Object.fromEntries(await Promise.all(['accounts', 'chat_messages', 'chat_reports', 'moderation_log'].map(
  async (table) => [table, Number((await pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count)])))

// alpha (0) reports bravo (1); a deleted tender (2) also sends and reports.
async function seed() {
  await account(0, 'alpha'); await account(1, 'bravo'); await account(2, 'gone', true)
  const long = `${'x'.repeat(50)}\nsecond ${String.fromCharCode(27)}[2J ${'y'.repeat(80)}`
  await pool.query(`INSERT INTO chat_messages (id, sender_id, body, sent_at) VALUES
    ($1, $4, $5, $7), ($2, $6, 'from a deleted tender', $7), ($3, $4, 'quiet', $7)`, [msg(1), msg(2), msg(3), ids[1], long, ids[2], at])
  await pool.query(`INSERT INTO chat_reports (message_id, reporter_id, reason, reported_at) VALUES
    ($1, $4, 'spam', $5), ($2, $4, 'rude', $6), ($1, $3, 'again', $7)`,
  [msg(1), msg(2), ids[2], ids[0], new Date(at.getTime() + 2000), new Date(at.getTime() + 1000), new Date(at.getTime() + 1500)])
}
const reportId = async (reason: string) => Number((await pool.query('SELECT id FROM chat_reports WHERE reason = $1', [reason])).rows[0].id)

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string }>('SELECT current_database() AS name')
  if (target.name !== 'idle_buds_test') throw new Error('Refusing to clear non-test data.')
  await pool.query('TRUNCATE accounts CASCADE')
})
afterAll(() => pool.end())

describe('moderation core', () => {
  it('lists pending reports with redacted single-line excerpts and Deleted Tender names', async () => {
    await seed()
    const all = await listReports(pool)
    expect(all.map((r) => r.reason)).toEqual(['spam', 'again', 'rude'])
    expect(all[0]).toMatchObject({ reporter: 'alpha', target: 'bravo', messageId: msg(1), hidden: false, resolved: false })
    expect(all[0].excerpt).toHaveLength(80)
    expect([...all[0].excerpt].some((c) => c.charCodeAt(0) < 32)).toBe(false)
    expect(all[1]).toMatchObject({ reporter: 'Deleted Tender', target: 'bravo' })
    expect(all[2]).toMatchObject({ reporter: 'alpha', target: 'Deleted Tender' })
    const text = JSON.stringify(all) + renderReports(all)
    for (const secret of [HASH, TOKEN, 'deleted_0000']) expect(text).not.toContain(secret)
    await expect(listReports(pool, { status: 'bogus' as never })).rejects.toThrow()
  })

  it('shows a report with the full message, other reports and the action log', async () => {
    await seed()
    const id = await reportId('spam')
    await hideMessage(pool, msg(1), 'abusive', { actor: 'owner1', now: at })
    const detail = (await showReport(pool, id))!
    expect(detail).toMatchObject({ id, reporter: 'alpha', target: 'bravo', hidden: true, resolved: false, otherReports: 1, targetBanned: false })
    expect(detail.message.length).toBeGreaterThan(80)
    expect(detail.log).toEqual([{ at: at.toISOString(), actor: 'owner1', action: 'hide', note: 'abusive' }])
    expect(renderReport(detail)).toContain('owner1 hide: abusive')
    expect(await showReport(pool, 999999)).toBeNull()
    await expect(showReport(pool, 'abc')).rejects.toThrow()
    expect(JSON.stringify(detail)).not.toContain(HASH)
  })

  it('hides and restores a message through the existing rule, logs it and deletes nothing', async () => {
    await seed()
    const before = await counts()
    expect(await hideMessage(pool, msg(1), 'abusive', { actor: 'o', now: at })).toBe(true)
    expect((await pool.query('SELECT hidden_at FROM chat_messages WHERE id = $1', [msg(1)])).rows[0].hidden_at).not.toBeNull()
    expect((await listReports(pool)).find((r) => r.messageId === msg(1))?.hidden).toBe(true)
    expect(await restoreMessage(pool, msg(1), 'mistake', { actor: 'o', now: at })).toBe(true)
    expect((await pool.query('SELECT hidden_at FROM chat_messages WHERE id = $1', [msg(1)])).rows[0].hidden_at).toBeNull()
    expect(await hideMessage(pool, msg(9), 'x')).toBe(false)
    expect(await counts()).toEqual({ ...before, moderation_log: 2 })
    const { rows } = await pool.query('SELECT actor, action, note FROM moderation_log ORDER BY id')
    expect(rows.map((r) => [r.actor, r.action, r.note])).toEqual([['o', 'hide', 'abusive'], ['o', 'restore', 'mistake']])
  })

  it('requires a note and a valid id, and a failed write changes nothing', async () => {
    await seed()
    await expect(hideMessage(pool, msg(1), '  ')).rejects.toThrow(/note/)
    await expect(hideMessage(pool, 'not-a-uuid', 'x')).rejects.toThrow()
    await expect(resolveReport(pool, await reportId('spam'), 'x'.repeat(501))).rejects.toThrow(/500/)
    expect((await counts()).moderation_log).toBe(0)
    expect((await pool.query('SELECT count(*) FROM chat_messages WHERE hidden_at IS NOT NULL')).rows[0].count).toBe('0')
  })

  it('resolves a report once, removes it from pending and keeps the row', async () => {
    await seed()
    const before = await counts()
    const id = await reportId('spam')
    expect(await resolveReport(pool, id, 'handled', { actor: 'o', now: at })).toBe(true)
    expect((await listReports(pool)).map((r) => r.reason)).toEqual(['again', 'rude'])
    expect((await listReports(pool, { status: 'resolved' })).map((r) => r.reason)).toEqual(['spam'])
    expect(await listReports(pool, { status: 'all' })).toHaveLength(3)
    expect(await showReport(pool, id)).toMatchObject({ resolved: true, resolutionNote: 'handled', resolvedAt: at.toISOString() })
    await expect(resolveReport(pool, id, 'again')).rejects.toThrow(/already/)
    expect(await resolveReport(pool, 999999, 'x')).toBe(false)
    expect(await counts()).toEqual({ ...before, moderation_log: 1 })
  })
})

describe('moderation CLI', () => {
  it('runs every subcommand against the database and prints no secrets', async () => {
    await seed()
    const id = await reportId('rude')
    expect((await cli('list')).stdout).toContain('Deleted Tender')
    expect(JSON.parse((await cli('list', '--json')).stdout)).toHaveLength(3)
    expect(JSON.parse((await cli('show', String(id), '--json')).stdout)).toMatchObject({ id, reason: 'rude', reporter: 'alpha', target: 'Deleted Tender' })
    expect((await cli('show', String(id))).stdout).toContain(`Report #${id}`)
    await cli('hide', msg(2), '--note', 'cli hide')
    expect((await pool.query('SELECT hidden_at FROM chat_messages WHERE id = $1', [msg(2)])).rows[0].hidden_at).not.toBeNull()
    await cli('restore', msg(2), '--note', 'cli restore')
    await cli('resolve', String(id), '--note', 'cli resolve')
    expect(JSON.parse((await cli('list', '--json', '--status', 'resolved')).stdout).map((r: { id: number }) => r.id)).toEqual([id])
    expect((await pool.query('SELECT action FROM moderation_log ORDER BY id')).rows.map((r) => r.action)).toEqual(['hide', 'restore', 'resolve'])
    const all = (await cli('list', '--status', 'all')).stdout + (await cli('show', String(id))).stdout
    for (const secret of [HASH, TOKEN]) expect(all).not.toContain(secret)
    await expect(cli('hide', msg(2))).rejects.toMatchObject({ code: 1 })
    await expect(cli('bogus')).rejects.toMatchObject({ code: 1 })
    await expect(cli('show', '999999')).rejects.toMatchObject({ code: 1 })
  })
})
