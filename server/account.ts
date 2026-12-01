import bcrypt from 'bcryptjs'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { DELETE_PHRASE, DELETED_NAME, DELETED_PREFIX, DELETED_TENDER } from '../src/account-contract.ts'
import { publicState } from '../src/game/index.ts'
import { TENDER_ID } from '../src/game/index.ts'
import type { BattleResult, BattleTeam, GameState } from '../src/game/types.ts'
import { COOKIE_NAME, PASSWORD_ROUNDS, requirePasswordRules, sessionAccount, tokenHash } from './auth.ts'
import { object } from './commands.ts'
import { transaction } from './db.ts'
import { requireRule } from './errors.ts'
import { lockWorld } from './world.ts'

interface RouteOptions {
  pool: Pool
  clock: () => number
  secureCookies: boolean
  /** Same shape as the credential and read limits in app.ts, so the account routes share those limiters. */
  credentialLimit: object
  readLimit: object
}

type Account = { id: string; username: string }

const WRONG_PASSWORD = 'Current password is incorrect.'

function passwordField(value: unknown, label: string) {
  requireRule(typeof value === 'string' && value.length > 0, `Enter ${label}.`, 400)
  return value
}

/** Read the stored hash under a row lock for the session's own account. */
async function passwordHash(db: PoolClient, account: Account, lock: boolean) {
  const { rows: [row] } = await db.query<{ password_hash: string }>(
    `SELECT password_hash FROM accounts WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [account.id],
  )
  return row.password_hash
}

/**
 * bcrypt is slow, so it runs between two short transactions rather than while holding row or world locks.
 * The second transaction rechecks that the hash it verified is still current.
 */
async function verified<T>(
  pool: Pool, request: FastifyRequest, current: string, body: (db: PoolClient, account: Account) => Promise<T>,
  options: { world?: boolean } = {},
): Promise<T> {
  const checked = await transaction(pool, async (db) => {
    const account = await sessionAccount(db, request, false)
    return { account, hash: await passwordHash(db, account, false) }
  })
  requireRule(await bcrypt.compare(current, checked.hash), WRONG_PASSWORD, 403)
  return transaction(pool, async (db) => {
    // Lock order matches the command path (account row, then the world lock, then player rows) so a delete and a
    // concurrent world command cannot deadlock. The account row is taken FOR UPDATE up front, never upgraded from SHARE.
    const locked = await passwordHash(db, checked.account, true)
    const account = await sessionAccount(db, request)
    if (options.world) await lockWorld(db)
    requireRule(account.id === checked.account.id && locked === checked.hash, 'Your account changed. Try again.')
    return body(db, account)
  })
}

async function revokeOthers(db: PoolClient, accountId: string, request: FastifyRequest) {
  await db.query(
    `UPDATE sessions SET revoked_at = now() WHERE account_id = $1 AND token_hash <> $2 AND revoked_at IS NULL`,
    [accountId, tokenHash(request)],
  )
}

/**
 * Soft delete. The accounts row stays as an anonymous tombstone so other players' ranked history, market fills and
 * clan records keep valid foreign keys; everything personal is removed. See docs/evidence/tests/account-f5-2026-12-01.md.
 */
export async function deleteAccount(db: PoolClient, account: Account, now: number) {
  const id = account.id
  // Serialize with commands that touch this player's row.
  await db.query('SELECT 1 FROM players WHERE account_id = $1 FOR UPDATE', [id])
  // Open listings and buy orders are cancelled. Their escrow (goods, Buds, gear, order credits) is destroyed with the
  // player's state, so nothing is left holding another player's money or an open instance reservation.
  await db.query('UPDATE market_listings SET remaining = 0 WHERE owner_id = $1 AND remaining > 0', [id])
  // Moderation evidence stays: reports the player filed keep their reporter_id (the tombstone keeps it valid); the
  // player's messages with a report against them or an owner moderation entry are hidden, not deleted; others are deleted.
  await db.query(
    `UPDATE chat_messages SET hidden_at = coalesce(hidden_at, $2)
      WHERE sender_id = $1 AND (EXISTS (SELECT 1 FROM chat_reports r WHERE r.message_id = chat_messages.id)
        OR EXISTS (SELECT 1 FROM moderation_log l WHERE l.message_id = chat_messages.id))`,
    [id, new Date(now)],
  )
  await db.query(
    `DELETE FROM chat_messages WHERE sender_id = $1 AND NOT EXISTS (SELECT 1 FROM chat_reports r WHERE r.message_id = chat_messages.id)
      AND NOT EXISTS (SELECT 1 FROM moderation_log l WHERE l.message_id = chat_messages.id)`,
    [id],
  )
  await db.query('DELETE FROM social_controls WHERE account_id = $1 OR target_id = $1', [id])
  await db.query('DELETE FROM friendships WHERE account_a = $1 OR account_b = $1', [id])
  const { rows: [left] } = await db.query<{ clan_id: string }>('DELETE FROM clan_members WHERE account_id = $1 RETURNING clan_id', [id])
  if (left) {
    // Clans have no leader role in the schema; the clan lives on while any member remains and is disbanded when empty.
    const { rows: [rest] } = await db.query<{ total: number }>(
      'SELECT count(*)::integer AS total FROM clan_members WHERE clan_id = $1', [left.clan_id],
    )
    if (rest.total === 0) {
      await db.query('DELETE FROM clan_contributions WHERE clan_id = $1', [left.clan_id])
      await db.query('DELETE FROM clans WHERE id = $1', [left.clan_id])
    }
  }
  await db.query('DELETE FROM pvp_defenses WHERE account_id = $1', [id])
  await db.query('DELETE FROM command_receipts WHERE account_id = $1', [id])
  await db.query('DELETE FROM sessions WHERE account_id = $1', [id])
  const { rows: [own] } = await db.query<{ name: string | null }>("SELECT state->>'name' AS name FROM players WHERE account_id = $1", [id])
  await db.query('DELETE FROM players WHERE account_id = $1', [id])
  await anonymize(db, id, [...new Set([account.username, own?.name].filter((name): name is string => !!name))])
  await db.query(
    `UPDATE accounts SET username = $2 || replace(id::text, '-', ''), password_hash = '!deleted',
      deleted_at = $3, session_generation = session_generation + 1 WHERE id = $1`,
    [id, DELETED_PREFIX, new Date(now)],
  )
}

const escape = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whole-word replacement, so a name embedded in a longer word is left alone. */
function replaceName(text: string, names: string[]) {
  return names.reduce((result, name) => result.replace(new RegExp(`(?<![A-Za-z0-9_])${escape(name)}(?![A-Za-z0-9_])`, 'g'), DELETED_NAME), text)
}

/** Deep copy of stored JSON where every gear `maker` tag naming the deleted player is replaced. */
function scrubMaker(value: unknown, names: string[]): unknown {
  if (Array.isArray(value)) return value.map((entry) => scrubMaker(entry, names))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
      key, key === 'maker' && typeof entry === 'string' && names.includes(entry) ? DELETED_NAME : scrubMaker(entry, names),
    ]))
  }
  return value
}

function scrubTeam(team: BattleTeam | undefined, names: string[]) {
  if (team?.commander && names.includes(team.commander.name)) team.commander.name = DELETED_NAME
}

/**
 * The player's name is copied into other players' stored data: ranked snapshots and replays (commander name, event
 * text), gear `maker` tags in saves, market escrow and command receipts, and receipt messages. Rewrite all of it.
 */
async function anonymize(db: PoolClient, id: string, names: string[]) {
  const tender = (side: string) => `${side}:${TENDER_ID}`
  const { rows: matches } = await db.query<{
    id: string; attacker_id: string; attacker_team: BattleTeam; defender_team: BattleTeam; result: BattleResult
  }>(
    `SELECT id, attacker_id, attacker_team, defender_team, result FROM pvp_matches WHERE attacker_id = $1 OR defender_id = $1`, [id],
  )
  for (const match of matches) {
    const side = match.attacker_id === id ? 'left' : 'right'
    scrubTeam(side === 'left' ? match.attacker_team : match.defender_team, names)
    scrubTeam(match.result.initial?.[side], names)
    for (const event of match.result.events) {
      if (event.text && (event.actor === tender(side) || event.target === tender(side))) event.text = replaceName(event.text, names)
    }
    await db.query('UPDATE pvp_matches SET attacker_team = $2, defender_team = $3, result = $4 WHERE id = $1',
      [match.id, match.attacker_team, match.defender_team, match.result])
  }
  // Feedback keeps its text for the owner; only the identity is removed. Captured client errors may echo a name.
  await db.query('UPDATE feedback SET username = $2 WHERE account_id = $1', [id, DELETED_NAME])
  const { rows: reports } = await db.query<{ id: string; context: { errors?: string[] } }>(
    "SELECT id, context FROM feedback WHERE account_id = $1 AND jsonb_array_length(context->'errors') > 0", [id],
  )
  for (const report of reports) {
    report.context.errors = (report.context.errors ?? []).map((entry) => replaceName(entry, names))
    await db.query('UPDATE feedback SET context = $2 WHERE id = $1', [report.id, report.context])
  }
  for (const name of names) {
    const maker = `%"maker": "${name}"%`
    const { rows: saves } = await db.query<{ account_id: string; state: unknown }>(
      'SELECT account_id, state FROM players WHERE state::text LIKE $1', [maker],
    )
    for (const save of saves) {
      await db.query('UPDATE players SET state = $2 WHERE account_id = $1', [save.account_id, scrubMaker(save.state, names)])
    }
    const { rows: listings } = await db.query<{ id: string; instance: unknown }>(
      'SELECT id, instance FROM market_listings WHERE instance::text LIKE $1', [maker],
    )
    for (const listing of listings) {
      await db.query('UPDATE market_listings SET instance = $2 WHERE id = $1', [listing.id, scrubMaker(listing.instance, names)])
    }
    const { rows: receipts } = await db.query<{ account_id: string; command_id: string; response: { message?: string } }>(
      'SELECT account_id, command_id, response FROM command_receipts WHERE response::text LIKE $1', [`%${name}%`],
    )
    for (const receipt of receipts) {
      const response = scrubMaker(receipt.response, names) as { message?: string }
      if (typeof response.message === 'string') response.message = replaceName(response.message, names)
      await db.query('UPDATE command_receipts SET response = $3 WHERE account_id = $1 AND command_id = $2',
        [receipt.account_id, receipt.command_id, response])
    }
  }
}

interface ListingExport {
  id: string; side: string; asset_kind: string; item_id: string | null; instance: unknown
  remaining: number; unit_price: number; created_at: Date
}

/** Only this account's own data. Never hashes, tokens, the RNG seed or other players' private records. */
export async function exportAccount(db: PoolClient, account: Account, now: number) {
  const { rows: [row] } = await db.query<{ created_at: Date; state: GameState; rating: number; ranked_wins: number }>(
    `SELECT a.created_at, p.state, p.rating, p.ranked_wins FROM accounts a JOIN players p ON p.account_id = a.id WHERE a.id = $1`,
    [account.id],
  )
  requireRule(row, 'This player is unavailable.', 404)
  const { rows: listings } = await db.query<ListingExport>(
    `SELECT id, side, asset_kind, item_id, instance, remaining, unit_price, created_at
      FROM market_listings WHERE owner_id = $1 ORDER BY created_at, id`, [account.id],
  )
  const { rows: sold } = await db.query<{ listing_id: string; quantity: number; gross: number; tax: number; filled_at: Date }>(
    `SELECT f.listing_id, f.quantity, f.gross, f.tax, f.filled_at FROM market_fills f
      JOIN market_listings m ON m.id = f.listing_id WHERE m.owner_id = $1 ORDER BY f.filled_at, f.id`, [account.id],
  )
  const { rows: taken } = await db.query<{ listing_id: string; quantity: number; gross: number; tax: number; filled_at: Date }>(
    'SELECT listing_id, quantity, gross, tax, filled_at FROM market_fills WHERE taker_id = $1 ORDER BY filled_at, id', [account.id],
  )
  const { rows: [clan] } = await db.query<{ name: string; contributed: number }>(
    'SELECT c.name, m.contributed FROM clan_members m JOIN clans c ON c.id = m.clan_id WHERE m.account_id = $1', [account.id],
  )
  const { rows: contributions } = await db.query<{ item_id: string; stage: number; quantity: number; contributed_at: Date }>(
    'SELECT item_id, stage, quantity, contributed_at FROM clan_contributions WHERE account_id = $1 ORDER BY contributed_at, id', [account.id],
  )
  const { rows: friends } = await db.query<{ username: string; status: string }>(
    `SELECT a.username, CASE WHEN f.accepted THEN 'accepted' WHEN f.requester_id = $1 THEN 'outgoing' ELSE 'incoming' END AS status
      FROM friendships f JOIN accounts a ON a.id = CASE WHEN f.account_a = $1 THEN f.account_b ELSE f.account_a END
      WHERE (f.account_a = $1 OR f.account_b = $1) AND a.deleted_at IS NULL ORDER BY a.username`, [account.id],
  )
  const { rows: controls } = await db.query<{ username: string; kind: string }>(
    `SELECT a.username, s.kind FROM social_controls s JOIN accounts a ON a.id = s.target_id
      WHERE s.account_id = $1 AND a.deleted_at IS NULL ORDER BY a.username`, [account.id],
  )
  const { rows: chat } = await db.query<{ id: string; body: string; sent_at: Date; hidden_at: Date | null }>(
    'SELECT id, body, sent_at, hidden_at FROM chat_messages WHERE sender_id = $1 ORDER BY sent_at, id', [account.id],
  )
  const { rows: defense } = await db.query<{ team: BattleTeam; rules_version: number; published_at: Date }>(
    'SELECT team, rules_version, published_at FROM pvp_defenses WHERE account_id = $1', [account.id],
  )
  const { rows: matches } = await db.query<{
    id: string; opponent: string; is_attacker: boolean; own_team: BattleTeam; rules_version: number
    result: BattleResult; rating_change: number; played_at: Date
  }>(
    `SELECT m.id, CASE WHEN o.deleted_at IS NULL THEN o.username ELSE $2 END AS opponent, m.attacker_id = $1 AS is_attacker,
        CASE WHEN m.attacker_id = $1 THEN m.attacker_team ELSE m.defender_team END AS own_team, m.rules_version, m.result,
        CASE WHEN m.attacker_id = $1 THEN m.attacker_change ELSE m.defender_change END AS rating_change, m.played_at
      FROM pvp_matches m JOIN accounts o ON o.id = CASE WHEN m.attacker_id = $1 THEN m.defender_id ELSE m.attacker_id END
      WHERE m.attacker_id = $1 OR m.defender_id = $1 ORDER BY m.played_at, m.id`,
    [account.id, DELETED_TENDER],
  )
  const time = (date: Date) => date.toISOString()
  return {
    format: 'idle-buds-account-export', version: 1, exportedAt: new Date(now).toISOString(),
    account: { username: account.username, createdAt: time(row.created_at) },
    player: publicState(row.state),
    market: {
      listings: listings.map((entry) => ({
        id: entry.id, side: entry.side, kind: entry.asset_kind, itemId: entry.item_id, instance: entry.instance,
        remaining: entry.remaining, unitPrice: entry.unit_price, createdAt: time(entry.created_at),
      })),
      salesFromYourListings: sold.map((fill) => ({
        listingId: fill.listing_id, quantity: fill.quantity, gross: fill.gross, tax: fill.tax, filledAt: time(fill.filled_at),
      })),
      fillsYouTook: taken.map((fill) => ({
        listingId: fill.listing_id, quantity: fill.quantity, gross: fill.gross, tax: fill.tax, filledAt: time(fill.filled_at),
      })),
    },
    clan: clan ? {
      name: clan.name, contributed: clan.contributed,
      contributions: contributions.map((entry) => ({
        itemId: entry.item_id, stage: entry.stage, quantity: entry.quantity, at: time(entry.contributed_at),
      })),
    } : null,
    friends,
    blocked: controls.filter((entry) => entry.kind === 'block').map((entry) => entry.username),
    muted: controls.filter((entry) => entry.kind === 'mute').map((entry) => entry.username),
    chatMessages: chat.map((entry) => ({ id: entry.id, text: entry.body, sentAt: time(entry.sent_at), hidden: entry.hidden_at !== null })),
    ranked: {
      rating: row.rating, wins: row.ranked_wins,
      publishedDefense: defense[0] ? {
        team: defense[0].team, rulesVersion: defense[0].rules_version, publishedAt: time(defense[0].published_at),
      } : null,
      matches: matches.map((match) => ({
        id: match.id, opponent: match.opponent, role: match.is_attacker ? 'attacker' : 'defender', yourTeam: match.own_team,
        rulesVersion: match.rules_version, result: match.result, ratingChange: match.rating_change, playedAt: time(match.played_at),
      })),
    },
  }
}

export function registerAccountRoutes(app: FastifyInstance, options: RouteOptions) {
  const { pool, clock, secureCookies, credentialLimit, readLimit } = options

  app.post('/api/account/password', credentialLimit, async (request) => {
    const values = object(request.body, ['currentPassword', 'newPassword'])
    const current = passwordField(values.currentPassword, 'your current password')
    const next = passwordField(values.newPassword, 'a new password')
    requirePasswordRules(next)
    requireRule(next !== current, 'Choose a password different from your current one.', 400)
    const nextHash = await bcrypt.hash(next, PASSWORD_ROUNDS)
    await verified(pool, request, current, async (db, account) => {
      await db.query('UPDATE accounts SET password_hash = $2 WHERE id = $1', [account.id, nextHash])
      await revokeOthers(db, account.id, request)
    })
    return { message: 'Password changed. Other devices were signed out.' }
  })

  app.post('/api/account/sign-out-others', credentialLimit, async (request) => {
    const values = object(request.body, ['currentPassword'])
    const current = passwordField(values.currentPassword, 'your current password')
    await verified(pool, request, current, (db, account) => revokeOthers(db, account.id, request))
    return { message: 'Signed out everywhere else.' }
  })

  app.get('/api/account/export', readLimit, async (request, reply: FastifyReply) => {
    const data = await transaction(pool, async (db) => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
      return exportAccount(db, await sessionAccount(db, request, false), clock())
    })
    return reply.header('Content-Disposition', `attachment; filename="idle-buds-${data.account.username}.json"`)
      .type('application/json; charset=utf-8').send(JSON.stringify(data, null, 2))
  })

  app.post('/api/account/delete', credentialLimit, async (request, reply) => {
    const values = object(request.body, ['currentPassword', 'confirmation'])
    const current = passwordField(values.currentPassword, 'your current password')
    requireRule(values.confirmation === DELETE_PHRASE, `Type ${DELETE_PHRASE} to confirm.`, 400)
    await verified(pool, request, current, (db, account) => deleteAccount(db, account, clock()), { world: true })
    reply.clearCookie(COOKIE_NAME, { path: '/', httpOnly: true, sameSite: 'strict', secure: secureCookies })
    return { message: 'Account deleted.' }
  })
}
