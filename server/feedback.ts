import type { Pool, PoolClient } from 'pg'
import { object } from './commands.ts'
import { requireRule } from './errors.ts'
import { FEEDBACK_CATEGORIES, FEEDBACK_KINDS, FEEDBACK_LIMITS, escapeControl, hasControl, isWellFormed } from './feedback-types.ts'
import type { CommandResult, FeedbackContext, FeedbackInput, FeedbackKind } from './feedback-types.ts'

const COMMAND_RESULTS: readonly string[] = ['accepted', 'rejected', 'unconfirmed']
const BUILD = /^[\w.+-]{1,40}$/
const SCREEN = /^[\w#/.\-?=&:]{0,60}$/
const COMMAND_TYPE = /^[A-Za-z0-9_.]{1,40}$/

function bad(condition: unknown, what: string): asserts condition { requireRule(condition, `Invalid ${what}.`, 400) }
const integer = (value: unknown, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
// Lone surrogates and NUL cannot be stored as PostgreSQL text or jsonb.
const clean = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
  && !hasControl(value) && isWellFormed(value)

export function decodeFeedback(body: unknown): FeedbackInput {
  const input = object(body, ['kind', 'category', 'message', 'context'])
  const kind = input.kind as FeedbackKind
  bad(typeof kind === 'string' && (FEEDBACK_KINDS as readonly string[]).includes(kind), 'report type')
  bad(typeof input.category === 'string' && FEEDBACK_CATEGORIES[kind].includes(input.category), 'category')
  bad(clean(input.message, FEEDBACK_LIMITS.message) && input.message.trim().length > 0, 'message')

  const raw = object(input.context, ['build', 'rulesVersion', 'saveVersion', 'screen', 'viewport', 'gameTime', 'includesActivity', 'commands', 'errors'])
  const viewport = object(raw.viewport, ['width', 'height'])
  bad(typeof raw.build === 'string' && BUILD.test(raw.build), 'build')
  bad(integer(raw.rulesVersion, 1000) && integer(raw.saveVersion, 1000), 'version')
  bad(typeof raw.screen === 'string' && SCREEN.test(raw.screen), 'screen')
  bad(integer(viewport.width, 20_000) && integer(viewport.height, 20_000), 'viewport')
  bad(integer(raw.gameTime, Number.MAX_SAFE_INTEGER), 'game time')
  bad(typeof raw.includesActivity === 'boolean', 'activity flag')
  bad(Array.isArray(raw.commands) && raw.commands.length <= FEEDBACK_LIMITS.commands, 'recent commands')
  bad(Array.isArray(raw.errors) && raw.errors.length <= FEEDBACK_LIMITS.errors, 'recent errors')
  const commands = raw.commands.map((entry: unknown) => {
    const command = object(entry, ['type', 'result'])
    bad(typeof command.type === 'string' && COMMAND_TYPE.test(command.type)
      && typeof command.result === 'string' && COMMAND_RESULTS.includes(command.result), 'recent command')
    return { type: command.type, result: command.result as CommandResult }
  })
  const errors = raw.errors.map((entry: unknown) => {
    bad(clean(entry, FEEDBACK_LIMITS.errorLength), 'recent error')
    return entry
  })
  bad(raw.includesActivity || (!commands.length && !errors.length), 'activity flag')

  // Rebuild from validated fields so nothing unreviewed is stored.
  const context: FeedbackContext = {
    build: raw.build, rulesVersion: raw.rulesVersion, saveVersion: raw.saveVersion, screen: raw.screen,
    viewport: { width: viewport.width, height: viewport.height }, gameTime: raw.gameTime,
    includesActivity: raw.includesActivity, commands, errors,
  }
  return { kind, category: input.category as string, message: (input.message as string).trim(), context }
}

/** Per-account limits are counted in the database so they survive restarts and hold across sessions. */
export async function storeFeedback(db: PoolClient, account: { id: string; username: string }, input: FeedbackInput) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('feedback:' || $1::text, 0))", [account.id])
  const { rows: [recent] } = await db.query<{ hour: number; errors: number }>(
    `SELECT count(*)::int AS hour,
        count(*) FILTER (WHERE kind = 'error' AND created_at > now() - interval '10 minutes')::int AS errors
      FROM feedback WHERE account_id = $1 AND created_at > now() - interval '1 hour'`, [account.id],
  )
  requireRule(recent.hour < FEEDBACK_LIMITS.perHour, 'You have sent a lot of reports. Try again later.', 429)
  requireRule(input.kind !== 'error' || recent.errors < FEEDBACK_LIMITS.errorsPerTenMinutes,
    'Crash reports are limited for now. Try again in a few minutes.', 429)
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO feedback (account_id, username, kind, category, message, context)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [account.id, account.username, input.kind, input.category, input.message, input.context],
  )
  return row.id
}

export interface FeedbackRow {
  id: string
  username: string
  kind: FeedbackKind
  category: string
  message: string
  context: FeedbackContext
  created_at: string
}

export async function allFeedback(pool: Pool): Promise<FeedbackRow[]> {
  const { rows } = await pool.query<FeedbackRow>(
    `SELECT id, username, kind, category, message, context,
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at
      FROM feedback ORDER BY feedback.created_at DESC, id`,
  )
  return rows
}

/** Player text goes in a fence longer than any backtick run inside it, so it cannot break the document. */
function fence(text: string) {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const marks = '`'.repeat(longest + 1)
  return `${marks}text\n${text}\n${marks}`
}

export function renderFeedbackMarkdown(rows: FeedbackRow[], generatedAt: string): string {
  const lines = ['# Idle Buds feedback export', '', `Generated ${generatedAt}. ${rows.length} report(s). Private player data: do not commit.`, '']
  for (const row of rows) {
    const { context } = row
    lines.push(`## ${row.created_at} · ${row.kind} / ${row.category} · ${row.username}`, '', `ID \`${row.id}\``, '', fence(row.message), '',
      `- Build ${context.build}, rules ${context.rulesVersion}, save ${context.saveVersion}`,
      `- Screen \`${context.screen}\`, viewport ${context.viewport.width}x${context.viewport.height}, game time ${context.gameTime}`)
    if (context.includesActivity) {
      lines.push(`- Recent commands: ${context.commands.length ? context.commands.map((entry) => `${entry.type} (${entry.result})`).join(', ') : 'none'}`)
      lines.push(`- Recent errors: ${context.errors.length ? '' : 'none'}`)
      for (const error of context.errors) lines.push('', fence(error))
    } else lines.push('- Recent activity was not attached.')
    lines.push('')
  }
  // Every field, not only the free text, passes through the escape so a stored control character is always inert.
  return escapeControl(lines.join('\n'))
}
