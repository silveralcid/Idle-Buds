import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { OutgoingHttpHeaders } from 'node:http'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import { fillTax } from '../../server/market.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { CHALLENGE_COOLDOWN_MS, CHALLENGES } from '../../src/data/catalog.ts'
import { activityAssigned, isBudCommitted } from '../../src/game/breeding.ts'
import { presetApplySnapshot } from '../../src/game/presets.ts'
import type { AdvanceSummary, Bud, GameCommand, PlayerView } from '../../src/game/types.ts'
import { journeyActions } from '../../tools/lab/journey-policy.ts'

// Q01 combined candidate journey: two fresh accounts, real Fastify + PostgreSQL, only legal commands and a
// simulated clock. Nothing is written to the database except by /api/register and /api/command. The two Tenders
// are driven through production, a first catch, Bud work, crafted gear and breeding by the lab's public-view
// journey policy, then through presets, a challenge, a market trade, a clan goal and a ranked match.
// Account seeds are random per registration, so every step is adaptive and bounded; outcomes are logged.

const testUrl = process.env.DATABASE_URL
if (!testUrl || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run integration tests with npm run test:integration.')
const destination = new URL(testUrl)
if (!['postgres:', 'postgresql:'].includes(destination.protocol)
  || !['127.0.0.1', 'localhost', '[::1]'].includes(destination.hostname)
  || destination.pathname !== '/idle_buds_test' || destination.search || destination.hash) {
  throw new Error('Journey tests require the disposable loopback idle_buds_test database.')
}

const pool = new Pool({ connectionString: testUrl, max: 8 })
const origin = 'http://127.0.0.1:4173'
const PASSWORD = 'candidate-pass-phrase-1'
const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
/** Server-internal RNG seeds, pinned per account after registration. Change one here if a seed fails to reach a milestone. */
const SEEDS = { cand_alpha: 'q01-alpha-1', cand_beta: 'q01-beta-1' } as const
/**
 * Real foreground check-ins as in the lab's fresh journey: every 30 s through a first session, then a short visit of
 * five check-ins each hour. Only the last check-in of a session or visit "departs" (the policy then leaves continuous
 * orders), exactly as a player sets work before leaving. Every gap stays far inside the 24 h offline cap.
 */
const CHECK_IN_MS = 30 * SECOND
const SESSION_MS = 30 * MINUTE
const VISIT_CHECK_INS = 5
const LAST_HOUR = 23

let now: number
let app: Awaited<ReturnType<typeof buildApp>>

interface StateResponse { username: string; state: PlayerView; summary: AdvanceSummary; message?: string }
type Command = GameCommand | WorldCommand

beforeEach(async () => {
  const { rows: [target] } = await pool.query<{ name: string; host: string }>(
    'SELECT current_database() AS name, host(inet_server_addr()) AS host',
  )
  if (target.name !== 'idle_buds_test' || !['127.0.0.1', '::1'].includes(target.host)) {
    throw new Error('Refusing to clear nonlocal or non-test data.')
  }
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  now = Date.parse('2026-11-30T10:00:00.000Z')
  // The per-minute request limit is wall-clock based; a simulated 24 h journey issues thousands of requests in seconds.
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin, requestLimit: 1_000_000 })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

class Player {
  cookie = ''
  commands = 0
  rejected = 0
  readonly name: string
  constructor(name: string) { this.name = name }

  async register(): Promise<StateResponse> {
    const response = await app.inject({
      method: 'POST', url: '/api/register', headers: { origin, 'content-type': 'application/json' },
      payload: { username: this.name, password: PASSWORD },
    })
    expect(response.statusCode, response.body).toBe(200)
    const entry = (response.headers as OutgoingHttpHeaders)['set-cookie']
    this.cookie = (Array.isArray(entry) ? entry[0] : entry)?.split(';')[0] ?? ''
    expect(this.cookie).toMatch(/^idle_buds_session=/)
    return response.json<StateResponse>()
  }

  /** A foreground check-in: reconciles the player to the simulated clock. */
  async state(): Promise<PlayerView> {
    const response = await app.inject({ method: 'GET', url: '/api/state', headers: { cookie: this.cookie } })
    expect(response.statusCode, response.body).toBe(200)
    return response.json<StateResponse>().state
  }

  async world(): Promise<WorldView> {
    const response = await app.inject({ method: 'GET', url: '/api/world', headers: { cookie: this.cookie } })
    expect(response.statusCode, response.body).toBe(200)
    return response.json<WorldView>()
  }

  /** One command. `any` is for the policy's speculative plans: a rule rejection is fine, a server error never is. */
  async send(command: Command, expected: 'accepted' | 'rejected' | 'any' = 'accepted', id: string = randomUUID()) {
    const response = await app.inject({
      method: 'POST', url: '/api/command',
      headers: { origin, cookie: this.cookie, 'content-type': 'application/json' }, payload: { id, command },
    })
    this.commands += 1
    const body = response.json<StateResponse>()
    if (response.statusCode !== 200) this.rejected += 1
    expect(response.statusCode, `${this.name} ${command.type}: ${body.message}`).toBeLessThan(500)
    if (expected === 'accepted') expect(response.statusCode, `${this.name} ${command.type}: ${body.message}`).toBe(200)
    else if (expected === 'rejected') expect(response.statusCode, `${this.name} ${command.type} should be rejected`).toBeGreaterThanOrEqual(400)
    return { status: response.statusCode, body, id }
  }

  /** One policy check-in from the public view only. */
  async play(departing: boolean) {
    const plan = journeyActions(await this.state(), {}, { departing })
    for (const command of plan.commands) await this.send(command, 'any')
  }
}

interface Seen {
  kit: number | null; catch: number | null; wins3: number | null; worker: number | null
  gear: number | null; breeding: number | null; hatch: number | null; zones: number
}
const blank = (): Seen => ({ kit: null, catch: null, wins3: null, worker: null, gear: null, breeding: null, hatch: null, zones: 1 })

function watch(seen: Seen, view: PlayerView, at: number) {
  const mark = (key: Exclude<keyof Seen, 'zones'>, reached: boolean) => { if (reached && seen[key] === null) seen[key] = at }
  mark('kit', (view.inventory['capture-kit'] ?? 0) > 0 || view.lastEncounter?.capture.itemId !== undefined || view.stats.catches > 0)
  mark('catch', view.stats.catches > 0)
  mark('wins3', view.stats.wins >= 3)
  mark('worker', Object.values(view.activities).some((activity) => activity.workerId !== 'tender' && activityAssigned(activity)))
  mark('gear', Object.keys(view.loadout).length > 0)
  mark('breeding', view.breeding !== null || view.eggs.some((egg) => egg.source === 'bred') || view.stats.hatched > 0)
  mark('hatch', view.stats.hatched > 0)
  seen.zones = Math.max(seen.zones, view.unlockedZones.length)
}

function* schedule(): Generator<{ at: number; departing: boolean }> {
  for (let at = 0; at <= SESSION_MS; at += CHECK_IN_MS) yield { at, departing: at + CHECK_IN_MS > SESSION_MS }
  for (let hour = 1; hour <= LAST_HOUR; hour += 1) {
    for (let visit = 0; visit < VISIT_CHECK_INS; visit += 1) yield { at: hour * HOUR + visit * CHECK_IN_MS, departing: visit === VISIT_CHECK_INS - 1 }
  }
}

const items = (view: PlayerView, id: string) => view.inventory[id] ?? 0
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Stops the patrol and makes sure the formation holds a Bud, freeing a working one if that is the only option. */
async function prepare(player: Player): Promise<PlayerView> {
  await player.send({ type: 'stopActivity' }, 'any')
  let view = await player.state()
  if (view.formation.length === 0) {
    const breeding = new Set(view.breeding ? [view.breeding.primaryId, view.breeding.secondaryId] : [])
    const bud = view.buds.find((candidate) => !isBudCommitted(view, candidate.id))
      ?? view.buds.find((candidate) => !breeding.has(candidate.id))
    expect(bud, `${player.name} has no Bud that can join the formation`).toBeDefined()
    if (isBudCommitted(view, bud!.id)) await player.send({ type: 'stopActivity', workerId: bud!.id })
    await player.send({ type: 'setFormation', budIds: [bud!.id] })
    view = await player.state()
  }
  expect(view.formation.length, `${player.name} formation`).toBeGreaterThan(0)
  return view
}

/** A Bud outside the formation, protection and breeding that a seller could part with (stopping its work if needed). */
function spareBud(view: PlayerView): Bud | undefined {
  const breeding = new Set(view.breeding ? [view.breeding.primaryId, view.breeding.secondaryId] : [])
  return view.buds.find((bud) => !view.formation.includes(bud.id) && !bud.protected && !breeding.has(bud.id))
}

describe('combined multiplayer candidate journey', () => {
  it('takes two fresh accounts from production to a ranked match through legal commands only', async () => {
    const a = new Player('cand_alpha')
    const b = new Player('cand_beta')
    const start = now
    const log: Record<string, unknown> = {}
    const wallStart = Date.now()
    const wall: Record<string, number> = {}
    let lap = wallStart
    const mark = (phase: string) => { wall[phase] = Date.now() - lap; lap = Date.now() }

    // ---- Fresh registrations ----
    for (const player of [a, b]) {
      const first = await player.register()
      // The seed is server-internal randomness, not progress: pinning it keeps the journey deterministic and is not a state write.
      await pool.query(
        "UPDATE players p SET state = jsonb_set(p.state, '{seed}', to_jsonb($2::text)) FROM accounts a WHERE a.id = p.account_id AND a.username = $1",
        [player.name, SEEDS[player.name as keyof typeof SEEDS]])
      for (const view of [first.state, await player.state()]) {
        expect(view.buds).toEqual([])
        expect(view.inventory).toEqual({})
        expect(view.eggs).toEqual([])
        expect(view.coins).toBe(0)
        expect(view.speciesLog).toEqual({})
        expect(view.challenges).toBeUndefined()
      }
    }

    // ---- Phase 1: production, first catch, Bud work, crafted gear, breeding (policy-driven, public view only) ----
    const seen = { a: blank(), b: blank() }
    let finishedAt: number | null = null
    for (const { at, departing } of schedule()) {
      now = start + at
      for (const [player, record] of [[a, seen.a], [b, seen.b]] as const) {
        await player.play(departing)
        watch(record, await player.state(), at)
      }
      const either = (key: 'worker' | 'gear' | 'hatch') => seen.a[key] !== null || seen.b[key] !== null
      if (seen.a.catch !== null && seen.b.catch !== null && seen.a.wins3 !== null && seen.b.wins3 !== null
        && either('worker') && either('gear') && either('hatch')) { finishedAt = at; break }
    }
    mark('phase1')
    log.phase1 = { finishedAtMin: finishedAt === null ? null : finishedAt / MINUTE, a: seen.a, b: seen.b, commands: { a: a.commands, b: b.commands }, rejected: { a: a.rejected, b: b.rejected } }
    for (const [name, record] of [['a', seen.a], ['b', seen.b]] as const) {
      expect(record.kit, `${name} never held a capture kit`).not.toBeNull()
      expect(record.catch, `${name} never caught a first Bud`).not.toBeNull()
      expect(record.wins3, `${name} never won three encounters`).not.toBeNull()
    }
    expect(seen.a.worker !== null || seen.b.worker !== null, 'no Bud was ever assigned work').toBe(true)
    expect(seen.a.gear !== null || seen.b.gear !== null, 'no crafted gear was ever equipped').toBe(true)
    expect(seen.a.breeding !== null || seen.b.breeding !== null, 'breeding never started').toBe(true)
    expect(seen.a.hatch !== null || seen.b.hatch !== null, 'no egg ever hatched').toBe(true)

    // The species log credits exactly the events that happened: catches and hatches, nothing migrated.
    const hatchers: string[] = []
    for (const player of [a, b]) {
      const view = await player.state()
      const records = Object.values(view.speciesLog)
      expect(sum(records.map((entry) => entry.caught)), `${player.name} caught`).toBe(view.stats.catches)
      expect(sum(records.map((entry) => entry.hatched)), `${player.name} hatched`).toBe(view.stats.hatched)
      expect(records.every((entry) => entry.migrated === undefined && entry.firstAt >= start)).toBe(true)
      for (const bud of view.buds) expect(view.speciesLog[bud.speciesId], `${player.name} ${bud.speciesId}`).toBeDefined()
      if (view.stats.hatched > 0) hatchers.push(player.name)
    }
    expect(hatchers.length).toBeGreaterThan(0)
    log.hatchedBy = hatchers

    // ---- Phase 2a: crafted preparation, a formation preset saved and applied ----
    now += 5 * SECOND
    const smith = seen.a.gear !== null ? a : b
    const smithView = await prepare(smith)
    expect(smithView.equipment.length).toBeGreaterThan(0)
    expect(Object.keys(smithView.loadout).length).toBeGreaterThan(0)
    await smith.send({ type: 'savePreset', slot: 0, name: 'Candidate' })
    const withPreset = await smith.state()
    expect(withPreset.presets).toEqual([{
      name: 'Candidate', budIds: smithView.formation, weapon: smithView.loadout.weapon ?? null, armor: smithView.loadout.armor ?? null,
    }])
    for (const slot of ['weapon', 'armor'] as const) if (smithView.loadout[slot]) await smith.send({ type: 'equip', slot, gearId: null })
    await smith.send({ type: 'setFormation', budIds: [] })
    const stripped = await smith.state()
    expect(stripped.formation).toEqual([])
    expect(stripped.loadout).toEqual({})
    await smith.send({ type: 'applyPreset', slot: 0, expected: presetApplySnapshot(withPreset, 0) })
    const restored = await smith.state()
    expect(restored.formation).toEqual(smithView.formation)
    expect(restored.loadout).toEqual(smithView.loadout)
    expect(restored.presets).toEqual(withPreset.presets)
    log.preset = { smith: smith.name, formation: restored.formation.length, loadout: Object.keys(restored.loadout) }

    mark('phase2a')
    // ---- Phase 2b: a Bramble Warden attempt (a clear is not required) ----
    now += 5 * SECOND
    const challenger = a
    // Policy v4 attempts challenges itself in phase 1, so this attempt may follow earlier ones: wait out the rest period.
    if ((await challenger.state()).challenges?.['bramble-warden']) now += CHALLENGE_COOLDOWN_MS
    const before = await prepare(challenger)
    const prior = before.challenges?.['bramble-warden']
    await challenger.send({ type: 'attemptChallenge', challengeId: 'bramble-warden' })
    const attempted = await challenger.state()
    const record = attempted.challenges!['bramble-warden']
    expect(record).toMatchObject({ attempts: (prior?.attempts ?? 0) + 1, lastAt: now })
    expect(record.last.waves).toHaveLength(1)
    expect(record.last.waves.length).toBeLessThanOrEqual(CHALLENGES['bramble-warden'].waves.length)
    expect(record.last.waves[0].winner === 'left').toBe(record.last.won)
    expect(record.clears).toBe((prior?.clears ?? 0) + (record.last.won ? 1 : 0))
    expect(attempted.coins).toBe(before.coins)
    if (record.last.won && !prior?.clears) {
      expect(record.firstClearAt).toBe(now)
      expect(items(attempted, 'portal-compound') + sum(Object.values(attempted.pendingRewards).map((entry) => entry.items['portal-compound'] ?? 0)))
        .toBe(items(before, 'portal-compound') + 6)
    } else if (!record.last.won) {
      expect(record.firstClearAt).toBe(prior?.firstClearAt)
      expect(items(attempted, 'portal-compound')).toBe(items(before, 'portal-compound'))
    }
    const early = await challenger.send({ type: 'attemptChallenge', challengeId: 'bramble-warden' }, 'rejected')
    expect(early.body.message).toContain('recovering')
    expect((await challenger.state()).challenges!['bramble-warden'].attempts).toBe((prior?.attempts ?? 0) + 1)
    log.challenge = { id: 'bramble-warden', challenger: challenger.name, cleared: record.last.won, waves: record.last.waves.length, rounds: record.last.waves.map((wave) => wave.winner) }

    mark('phase2b')
    // ---- Phase 3: a Bud trade between the two accounts ----
    now += 5 * SECOND
    const preparedA = await prepare(a)
    const preparedB = await prepare(b)
    const seller = spareBud(preparedA) ? a : b
    const buyer = seller === a ? b : a
    const sellerBefore = seller === a ? preparedA : preparedB
    const spare = spareBud(sellerBefore)
    expect(spare, `neither account has a spare Bud to sell (a: ${preparedA.buds.length}, b: ${preparedB.buds.length})`).toBeDefined()
    if (isBudCommitted(sellerBefore, spare!.id)) await seller.send({ type: 'stopActivity', workerId: spare!.id })
    const buyerBefore = await buyer.state()
    expect((await buyer.world()).budTradeUnlocked).toBe(true)
    const price = Math.max(1, Math.min(20, buyerBefore.coins))
    expect(buyerBefore.coins, `${buyer.name} has no credits to buy with`).toBeGreaterThanOrEqual(price)
    const tax = fillTax(price, false)
    const sellerCoins = (await seller.state()).coins
    const speciesBefore = buyerBefore.speciesLog[spare!.speciesId]
    await seller.send({ type: 'market.list', asset: { kind: 'bud', instanceId: spare!.id }, quantity: 1, unitPrice: price })
    const listed = await seller.state()
    expect(listed.buds.some((bud) => bud.id === spare!.id)).toBe(false)
    expect(listed.speciesLog[spare!.speciesId]).toBeDefined()
    const listing = (await buyer.world()).listings.find((entry) => entry.owner === seller.name && entry.side === 'sell')
    expect(listing).toMatchObject({ remaining: 1, unitPrice: price, asset: { kind: 'bud', instanceId: spare!.id } })
    expect(listing!.bud).toEqual(spare)
    const fill = await buyer.send({ type: 'market.fill', listingId: listing!.id, quantity: 1 })
    expect(fill.body.message).toBe(`Trade settled for ${price} credits, including ${tax} credits in tax.`)
    const buyerAfter = await buyer.state()
    const sellerAfter = await seller.state()
    expect(buyerAfter.buds.find((bud) => bud.id === spare!.id)).toEqual(spare)
    expect(buyerAfter.coins).toBe(buyerBefore.coins - price)
    expect(sellerAfter.coins).toBe(sellerCoins + price - tax)
    expect(sellerAfter.buds.some((bud) => bud.id === spare!.id)).toBe(false)
    expect(sellerAfter.storageReservations).toEqual({})
    expect(buyerAfter.speciesLog[spare!.speciesId].received).toBe((speciesBefore?.received ?? 0) + 1)
    expect(buyerAfter.speciesLog[spare!.speciesId].caught).toBe(speciesBefore?.caught ?? 0)
    expect(sellerAfter.speciesLog[spare!.speciesId]).toEqual(listed.speciesLog[spare!.speciesId])
    expect((await buyer.world()).listings.some((entry) => entry.id === listing!.id)).toBe(false)
    const replay = await buyer.send({ type: 'market.fill', listingId: listing!.id, quantity: 1 }, 'accepted', fill.id)
    expect(replay.body.message).toBe(fill.body.message)
    expect((await buyer.state()).buds.filter((bud) => bud.id === spare!.id)).toHaveLength(1)
    const { rows: fills } = await pool.query<{ gross: number; tax: number }>('SELECT gross, tax FROM market_fills')
    expect(fills).toEqual([{ gross: price, tax }])
    log.trade = { seller: seller.name, buyer: buyer.name, species: spare!.speciesId, price, tax }

    mark('phase3')
    // ---- Phase 4: clan create/join and one goal contribution ----
    now += 5 * SECOND
    const founder = seller
    const member = buyer
    const clanName = 'candidate clan'
    await founder.send({ type: 'clan.create', name: clanName })
    await member.send({ type: 'clan.join', name: clanName })
    const contributor = items(await founder.state(), 'fiber') > 0 ? founder : items(await member.state(), 'fiber') > 0 ? member : founder
    if (items(await contributor.state(), 'fiber') === 0) {
      await contributor.send({ type: 'stopActivity' }, 'any')
      const started = await contributor.send({ type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 3 } })
      now += started.body.state.activities.tender.durationMs * 3 + SECOND
    }
    const fiberBefore = items(await contributor.state(), 'fiber')
    expect(fiberBefore, `${contributor.name} has no fiber to contribute`).toBeGreaterThan(0)
    const contribution = await contributor.send({ type: 'clan.contribute', quantity: 1 })
    expect(contribution.body.state.inventory.fiber ?? 0).toBe(fiberBefore - 1)
    for (const player of [founder, member]) {
      const view = await player.world()
      expect(view.clan).toMatchObject({
        name: clanName, goal: { id: 'bramble-bundle', itemId: 'fiber', target: 40 }, progress: 1, completed: 0,
        contributed: player === contributor ? 1 : 0, stageContributed: player === contributor ? 1 : 0, bonus: false,
      })
      expect(view.clan!.history.map((entry) => [entry.itemId, entry.stage, entry.quantity])).toEqual(player === contributor ? [['fiber', 0, 1]] : []) // history is the viewer's own contributions
      expect(view.clans.find((entry) => entry.name === clanName)).toMatchObject({ members: 2, progress: 1 })
    }
    log.clan = { name: clanName, contributor: contributor.name, goal: 'bramble-bundle', progress: 1 }

    mark('phase4')
    // ---- Phase 5: ranked unlock, publish, availability, a match against the other account's defense ----
    now += 5 * SECOND
    // Ranked pairs accounts of equal progression (zones unlocked). The policy paces each account differently, so keep playing
    // both with ordinary check-ins until they match (bounded; a mismatch that never closes fails the availability check below).
    for (let extra = 0; extra < 60 && (await a.state()).unlockedZones.length !== (await b.state()).unlockedZones.length; extra += 1) {
      now += CHECK_IN_MS
      for (const player of [a, b]) await player.play(false)
    }
    for (const player of [a, b]) {
      const view = await prepare(player)
      expect(view.stats.catches).toBeGreaterThan(0)
      expect(view.stats.wins).toBeGreaterThanOrEqual(3)
      expect((await player.world()).rankedUnlocked).toBe(true)
      const published = await player.send({ type: 'pvp.publish' })
      expect(published.body.message).toBe('Defense snapshot published.')
      expect((await player.world()).ranked.defense).toMatchObject({ published: true, stale: false })
    }
    const worldA = await a.world()
    const worldB = await b.world()
    for (const view of [worldA, worldB]) {
      expect(view.ranked.availability, 'ranked availability must be shown once unlocked with a formation').not.toBeNull()
      expect(view.ranked.availability!.published).toBeGreaterThanOrEqual(1)
    }
    log.rankedAvailability = { a: worldA.ranked.availability, b: worldB.ranked.availability, progression: { a: (await a.state()).unlockedZones.length, b: (await b.state()).unlockedZones.length } }
    const attacker = worldA.ranked.availability!.eligible > 0 ? a : b
    const defender = attacker === a ? b : a
    const attackerView = attacker === a ? worldA : worldB
    expect(attackerView.ranked.availability!.eligible,
      `no eligible opponent for either account: ${JSON.stringify(log.rankedAvailability)}`).toBeGreaterThan(0)
    expect(JSON.stringify(attackerView.ranked.availability)).not.toContain(defender.name)

    const ratingsBefore = await pool.query<{ username: string; rating: number }>(
      'SELECT a.username, p.rating FROM players p JOIN accounts a ON a.id = p.account_id ORDER BY a.username')
    const ratingOf = (rows: { username: string; rating: number }[], name: string) => rows.find((row) => row.username === name)!.rating
    const played = await attacker.send({ type: 'pvp.match' })
    expect(played.body.message).toMatch(new RegExp(`^(Won|Lost|Drew) against ${defender.name} \\(`))
    const ratingsAfter = await pool.query<{ username: string; rating: number }>(
      'SELECT a.username, p.rating FROM players p JOIN accounts a ON a.id = p.account_id ORDER BY a.username')
    const change = ratingOf(ratingsAfter.rows, attacker.name) - ratingOf(ratingsBefore.rows, attacker.name)
    expect(ratingOf(ratingsAfter.rows, defender.name) - ratingOf(ratingsBefore.rows, defender.name)).toBe(-change)
    expect(sum(ratingsAfter.rows.map((row) => row.rating))).toBe(sum(ratingsBefore.rows.map((row) => row.rating)))
    const { rows: matches } = await pool.query('SELECT rules_version, attacker_change, defender_change FROM pvp_matches')
    expect(matches).toHaveLength(1)
    expect(matches[0]).toMatchObject({ attacker_change: change, defender_change: -change })

    const attackerRanked = (await attacker.world()).ranked
    const defenderRanked = (await defender.world()).ranked
    expect(attackerRanked.rating).toBe(ratingOf(ratingsAfter.rows, attacker.name))
    expect(attackerRanked.history).toHaveLength(1)
    expect(attackerRanked.history[0]).toMatchObject({ opponent: defender.name, isAttacker: true, ratingChange: change })
    expect(defenderRanked.history).toHaveLength(1)
    expect(defenderRanked.history[0]).toMatchObject({ opponent: attacker.name, isAttacker: false, ratingChange: -change })
    expect(attackerRanked.history[0].result.initial).toBeDefined()
    const outcome = attackerRanked.history[0].result.winner
    expect(played.body.message).toMatch(outcome === 'left' ? /^Won/ : outcome === 'right' ? /^Lost/ : /^Drew/)
    expect(attackerRanked.availability).toMatchObject({ eligible: 0, excluded: { recent: 1 } })
    log.ranked = { attacker: attacker.name, defender: defender.name, outcome, change, ratings: ratingsAfter.rows }

    mark('phase5')
    const report = JSON.stringify({ journey: 'q01-candidate', seeds: SEEDS, wallMs: { ...wall, total: Date.now() - wallStart }, ...log })
    console.log(report)
    // Vitest may swallow console output; keep the evidence in the ignored artifacts directory too.
    mkdirSync('artifacts', { recursive: true })
    writeFileSync('artifacts/q01-candidate-journey.json', report)
  }, 180_000)
})
