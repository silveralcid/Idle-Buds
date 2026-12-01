import type { Pool } from 'pg'
import { moderate } from '../server/moderation.ts'
import { preview } from './world-status-core.ts'

// Owner-only moderation over the existing chat reports. Hiding and restoring reuse server/moderation.ts (no new
// policy). Every write runs in one transaction, appends to moderation_log (who, when, note) and deletes nothing.
// Output never includes password hashes, session tokens or IP addresses: none are selected.

export const EXCERPT_LENGTH = 80
export const DELETED_NAME = 'Deleted Tender'
export type ReportStatus = 'pending' | 'resolved' | 'all'
type Queryable = Pick<Pool, 'query'>

export interface ReportSummary { id: number, messageId: string, createdAt: string, reporter: string, target: string, reason: string, excerpt: string, hidden: boolean, resolved: boolean }
export interface ReportDetail extends Omit<ReportSummary, 'excerpt'> {
  message: string
  sentAt: string
  targetBanned: boolean
  resolvedAt: string | null
  resolutionNote: string | null
  otherReports: number
  log: Array<{ at: string, actor: string, action: string, note: string }>
}
export interface ModerationOptions { actor?: string, now?: Date }

const clean = (text: string) => text.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim()
const NAMES = `CASE WHEN reporter.deleted_at IS NOT NULL THEN '${DELETED_NAME}' ELSE reporter.username END AS reporter,
  CASE WHEN sender.deleted_at IS NOT NULL THEN '${DELETED_NAME}' ELSE sender.username END AS target`
const FROM = `FROM chat_reports r JOIN chat_messages m ON m.id = r.message_id
  JOIN accounts sender ON sender.id = m.sender_id JOIN accounts reporter ON reporter.id = r.reporter_id`

function requireNote(note: string | undefined): string {
  const text = clean(note ?? '')
  if (!text) throw new Error('A note is required (--note "why").')
  if (text.length > 500) throw new Error('The note is limited to 500 characters.')
  return text
}
function requireId(value: number | string): number {
  const id = typeof value === 'number' ? value : /^\d{1,15}$/.test(value) ? Number(value) : NaN
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Enter the numeric report id from "list".')
  return id
}

export async function listReports(pool: Queryable, options: { status?: ReportStatus } = {}): Promise<ReportSummary[]> {
  const status = options.status ?? 'pending'
  if (!['pending', 'resolved', 'all'].includes(status)) throw new Error('Status must be pending, resolved or all.')
  const { rows } = await pool.query(
    `SELECT r.id, r.message_id, r.reported_at, r.reason, r.resolved_at, m.hidden_at, left(m.body, 400) AS body, ${NAMES} ${FROM}
      WHERE $1 = 'all' OR ($1 = 'pending') = (r.resolved_at IS NULL)
      ORDER BY r.reported_at DESC, r.id LIMIT 200`, [status])
  return rows.map((row) => ({
    id: Number(row.id), messageId: row.message_id, createdAt: row.reported_at.toISOString(), reporter: row.reporter, target: row.target,
    reason: clean(row.reason), excerpt: preview(row.body, EXCERPT_LENGTH), hidden: row.hidden_at !== null, resolved: row.resolved_at !== null,
  }))
}

export async function showReport(pool: Queryable, id: number | string): Promise<ReportDetail | null> {
  const { rows: [row] } = await pool.query(
    `SELECT r.id, r.message_id, r.reported_at, r.reason, r.resolved_at, r.resolution_note, m.hidden_at, m.body, m.sent_at,
      sender.banned_at AS target_banned_at, ${NAMES},
      (SELECT count(*) FROM chat_reports o WHERE o.message_id = r.message_id AND o.id <> r.id) AS other_reports ${FROM}
      WHERE r.id = $1`, [requireId(id)])
  if (!row) return null
  const { rows: log } = await pool.query('SELECT at, actor, action, note FROM moderation_log WHERE message_id = $1 ORDER BY at, id', [row.message_id])
  return {
    id: Number(row.id), messageId: row.message_id, createdAt: row.reported_at.toISOString(), reporter: row.reporter, target: row.target,
    reason: clean(row.reason), message: clean(row.body), sentAt: row.sent_at.toISOString(), hidden: row.hidden_at !== null,
    targetBanned: row.target_banned_at !== null, resolved: row.resolved_at !== null,
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
    resolutionNote: row.resolution_note === null ? null : clean(row.resolution_note),
    otherReports: Number(row.other_reports),
    log: log.map((entry) => ({ at: entry.at.toISOString(), actor: entry.actor, action: entry.action, note: clean(entry.note) })),
  }
}

async function write<T>(pool: Pool, action: (client: Queryable, at: Date) => Promise<T>, options: ModerationOptions): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await action(client, options.now ?? new Date())
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
const record = (client: Queryable, at: Date, actor: string | undefined, action: string, messageId: string, reportId: number | null, note: string) =>
  client.query('INSERT INTO moderation_log (at, actor, action, message_id, report_id, note) VALUES ($1, $2, $3, $4, $5, $6)',
    [at, clean(actor ?? '').slice(0, 64) || 'owner', action, messageId, reportId, note])

/** Hides or restores a chat message through the existing moderate(); false when the message does not exist. */
function setHidden(action: 'hide' | 'restore') {
  return async (pool: Pool, messageId: string, note: string, options: ModerationOptions = {}): Promise<boolean> => {
    const text = requireNote(note)
    return write(pool, async (client, at) => {
      if (!await moderate(client, action === 'hide' ? 'hide' : 'unhide', messageId)) return false
      await record(client, at, options.actor, action, messageId, null, text)
      return true
    }, options)
  }
}
export const hideMessage = setHidden('hide')
export const restoreMessage = setHidden('restore')

/** Marks a report resolved with a note; false when the id does not exist, an error when already resolved. */
export async function resolveReport(pool: Pool, reportId: number | string, note: string, options: ModerationOptions = {}): Promise<boolean> {
  const id = requireId(reportId)
  const text = requireNote(note)
  return write(pool, async (client, at) => {
    const { rows: [report] } = await client.query('SELECT message_id, resolved_at FROM chat_reports WHERE id = $1 FOR UPDATE', [id])
    if (!report) return false
    if (report.resolved_at) throw new Error('That report is already resolved.')
    await client.query('UPDATE chat_reports SET resolved_at = $2, resolution_note = $3 WHERE id = $1', [id, at, text])
    await record(client, at, options.actor, 'resolve', report.message_id, id, text)
    return true
  }, options)
}

export function renderReports(reports: ReportSummary[]): string {
  if (!reports.length) return 'No reports.'
  return reports.map((r) => `#${r.id} ${r.createdAt} ${r.reporter} -> ${r.target} [${r.reason}]${r.hidden ? ' (hidden)' : ''}${r.resolved ? ' (resolved)' : ''}\n    message ${r.messageId}: ${r.excerpt}`).join('\n')
}
export function renderReport(r: ReportDetail): string {
  return [
    `Report #${r.id} (${r.resolved ? `resolved ${r.resolvedAt}: ${r.resolutionNote}` : 'pending'})`,
    `Reported ${r.createdAt} by ${r.reporter} against ${r.target}${r.targetBanned ? ' (banned)' : ''}; reason: ${r.reason}`,
    `Message ${r.messageId} sent ${r.sentAt}${r.hidden ? ' (hidden)' : ''}; ${r.otherReports} other report(s) on it`,
    `  ${r.message}`,
    ...(r.log.length ? ['Actions:', ...r.log.map((e) => `  ${e.at} ${e.actor} ${e.action}: ${e.note}`)] : []),
  ].join('\n')
}
