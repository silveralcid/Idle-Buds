import type { Pool } from 'pg'
import { reconcilePlayer } from '../server/db.ts'
import { publicState } from '../src/game/index.ts'

// Owner-only save-integrity check. One READ ONLY transaction reads every player and runs each save through the
// same pure path the server runs when a player connects (reconcilePlayer: migration and catch-up, then the
// publicState view the client receives).
// Nothing is written. Output holds account ids and rule error messages only: never state bodies, hashes, tokens or IPs.

export interface WorldCheck {
  checkedAt: string
  total: number
  loaded: number
  saveVersions: Record<string, number>
  failures: Array<{ accountId: string, version: string, error: string }>
}

export const MESSAGE_LENGTH = 200

/** One line, control characters removed, bounded: an unexpected exception message never floods the report. */
function message(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MESSAGE_LENGTH) || 'Unknown error'
}

export async function worldCheck(pool: Pool, options: { now?: Date } = {}): Promise<WorldCheck> {
  const now = options.now ?? new Date()
  const client = await pool.connect()
  let rows: Array<{ account_id: string, state: unknown, foreground_at: string | null, pending_summary: unknown }>
  try {
    await client.query('BEGIN READ ONLY')
    rows = (await client.query('SELECT account_id, state, foreground_at, pending_summary FROM players ORDER BY account_id')).rows
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally { client.release() }

  const saveVersions: Record<string, number> = {}
  const failures: WorldCheck['failures'] = []
  for (const row of rows) {
    const raw = (row.state as { version?: unknown } | null)?.version
    const version = typeof raw === 'number' || typeof raw === 'string' ? String(raw) : 'unknown'
    saveVersions[version] = (saveVersions[version] ?? 0) + 1
    try {
      publicState(reconcilePlayer(row as Parameters<typeof reconcilePlayer>[0], now.getTime()).state)
    } catch (error) {
      failures.push({ accountId: row.account_id, version, error: message(error) })
    }
  }
  return { checkedAt: now.toISOString(), total: rows.length, loaded: rows.length - failures.length, saveVersions, failures }
}

export function renderWorldCheck(check: WorldCheck): string {
  const versions = Object.entries(check.saveVersions).map(([version, count]) => `v${version}: ${count}`).join(', ') || 'none'
  return [
    `World check at ${check.checkedAt}`,
    `Saves: ${check.total} (${versions})`,
    `Loading cleanly: ${check.loaded} of ${check.total}`,
    check.failures.length ? `FAILED: ${check.failures.length}` : 'All saves load.',
    ...check.failures.map((failure) => `  ${failure.accountId} (v${failure.version}): ${failure.error}`),
  ].join('\n')
}

/**
 * Decision for `npm run play` before serving a non-fixture world: start only when every save loads (or the owner
 * passed `--skip-world-check`). `check` is the result of worldCheck, or the error it threw.
 */
export function playPreflight(check: WorldCheck | Error, options: { skip?: boolean } = {}): { start: boolean, lines: string[] } {
  if (options.skip) return { start: true, lines: ['World check skipped (--skip-world-check).'] }
  const override = 'To start anyway, run npm run play -- --skip-world-check. Your automatic backup from this start is in .repo-local/backups.'
  if (check instanceof Error) return { start: false, lines: [`World check could not run: ${message(check)}`, 'Not starting the game.', override] }
  if (!check.failures.length) return { start: true, lines: [`World check: ${check.loaded} of ${check.total} saves load.`] }
  return { start: false, lines: [renderWorldCheck(check), 'Not starting the game: some saves do not load.', override] }
}
