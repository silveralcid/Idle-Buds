import { randomUUID } from 'node:crypto'
import type { OutgoingHttpHeaders } from 'node:http'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../server/app.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import type { AdvanceSummary, GameCommand, PlayerView } from '../../src/game/types.ts'

// Fresh-account journeys over the real Fastify + PostgreSQL path. Every account is created by
// /api/register and earns everything through legal commands. Only the game clock is simulated.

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
const PASSWORD = 'journey-pass-phrase-1'
const CHECK_IN_MS = 30_000
const MAX_TICKS = 40
const MAX_BATTLES = 8
const ORDER_QUANTITY = 12
const ORDER_UNIT_PRICE = 3
const ORDER_COST = ORDER_QUANTITY * ORDER_UNIT_PRICE
// Mirrors server/market.ts: tax is ceil(5%) of gross, never more than gross - 1.
const EXPECTED_TAX = Math.min(ORDER_COST - 1, Math.ceil(ORDER_COST * 5 / 100))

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
  app = await buildApp({ pool, clock: () => now, allowedOrigin: origin })
})
afterEach(async () => { await app.close() })
afterAll(async () => { await pool.end() })

class Player {
  cookie = ''
  commands = 0
  rejections: { at: number; type: string; status: number; message?: string }[] = []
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

  /** A foreground check-in: reconciles the player to the simulated clock and returns state. */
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

  /** Sends one command; the caller states whether it expects acceptance. */
  async send(command: Command, expected: 'accepted' | 'rejected' = 'accepted', id: string = randomUUID()) {
    const response = await app.inject({
      method: 'POST', url: '/api/command',
      headers: { origin, cookie: this.cookie, 'content-type': 'application/json' }, payload: { id, command },
    })
    this.commands += 1
    const body = response.json<StateResponse>()
    if (response.statusCode !== 200) this.rejections.push({ at: now, type: command.type, status: response.statusCode, message: body.message })
    if (expected === 'accepted') expect(response.statusCode, `${this.name} ${command.type}: ${body.message}`).toBe(200)
    else expect(response.statusCode, `${this.name} ${command.type} should be rejected`).toBeGreaterThanOrEqual(400)
    return { status: response.statusCode, body, id }
  }
}

const items = (state: PlayerView, id: string) => state.inventory[id] ?? 0
const gatherForever = (nodeId: string): GameCommand => ({ type: 'startActivity', order: { kind: 'gather', nodeId } })

/**
 * Shared kit loop: battle when a kit is in hand, craft one kit from 3 scrap, otherwise (only when
 * allowed) mine more scrap. Never interrupts a running craft or battle.
 */
async function kitStep(player: Player, state: PlayerView, mine: boolean, progress: { battles: number }) {
  const activity = state.activities.tender
  if (activity?.status === 'running' && activity.order.kind !== 'gather') return
  if (items(state, 'capture-kit') > 0) {
    progress.battles += 1
    expect(progress.battles, `${player.name} exceeded ${MAX_BATTLES} battle attempts without a first catch`).toBeLessThanOrEqual(MAX_BATTLES)
    await player.send({ type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 1 } })
  } else if (items(state, 'scrap') >= 3) {
    await player.send({ type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
  } else if (mine && activity?.order.kind !== 'gather') {
    await player.send(gatherForever('earth-scrap'))
  } else if (!mine && !activity) {
    expect.fail(`${player.name} has no scrap, kit or work left and no first catch`)
  }
}

describe('fresh account journeys', () => {
  it('lets a trader and a self-sufficient player each reach a first Bud from a fresh registration', async () => {
    const a = new Player('journey_a')
    const b = new Player('journey_b')
    const c = new Player('journey_c')
    const start = now
    const t = () => now - start
    const obs: Record<string, number | null> = {
      tradingUnlockedB: null, orderPosted: null, orderFilled: null, bFirstKit: null, bFirstCatch: null,
      cFirstKit: null, cFirstCatch: null,
    }

    // Fresh registrations: empty roster and inventory, no credits.
    for (const player of [a, b, c]) {
      const first = await player.register()
      for (const view of [first.state, await player.state()]) {
        expect(view.buds).toEqual([])
        expect(view.inventory).toEqual({})
        expect(view.eggs).toEqual([])
        expect(view.coins).toBe(0)
        expect(view.stats.gathered).toBe(0)
      }
    }

    // Tick 0 setup: A and C mine scrap; B tries the market before progress, then fishes.
    await a.send(gatherForever('earth-scrap'))
    await c.send(gatherForever('earth-scrap'))
    expect((await b.world()).tradingUnlocked).toBe(false)
    const early = await b.send({ type: 'market.order', itemId: 'scrap', quantity: 1, unitPrice: 1 }, 'rejected')
    expect(early.body.message).toMatch(/unlock the market/)
    await b.send(gatherForever('earth-minnow'))

    const coinsMoved = { reserved: 0, paidToA: 0, tax: 0 }
    let orderId: string | null = null
    let filled = false
    let fillReplayChecked = false
    const bProgress = { battles: 0 }
    const cProgress = { battles: 0 }

    for (let tick = 0; tick <= MAX_TICKS; tick += 1) {
      if (tick > 0) now += CHECK_IN_MS

      // A (producer): check in, fill any funded buy order for scrap it can cover.
      if (!filled) {
        const stateA = await a.state()
        const view = await a.world()
        const order = view.listings.find((entry) => entry.side === 'buy' && entry.asset.kind === 'item'
          && entry.asset.itemId === 'scrap' && entry.owner === b.name && entry.remaining > 0)
        if (order && items(stateA, 'scrap') >= order.remaining) {
          expect(order.id).toBe(orderId)
          const quantity = order.remaining
          const beforeA = await a.state()
          const beforeB = await b.state()
          const fill = await a.send({ type: 'market.fill', listingId: order.id, quantity })
          expect(fill.body.message).toBe(`Trade settled for ${ORDER_COST} credits, including ${EXPECTED_TAX} credits in tax.`)
          const afterA = await a.state()
          const afterB = await b.state()
          // Exactly the ordered scrap moves A -> B; proceeds are net of tax; nothing is duplicated.
          expect(items(afterA, 'scrap')).toBe(items(beforeA, 'scrap') - ORDER_QUANTITY)
          expect(items(afterB, 'scrap')).toBe(items(beforeB, 'scrap') + ORDER_QUANTITY)
          expect(afterA.coins).toBe(beforeA.coins + ORDER_COST - EXPECTED_TAX)
          expect(afterB.coins).toBe(beforeB.coins)
          expect(items(afterB, 'minnow')).toBe(items(beforeB, 'minnow'))
          expect((await b.world()).listings.some((entry) => entry.id === order.id)).toBe(false)
          coinsMoved.paidToA = afterA.coins - beforeA.coins
          coinsMoved.tax = EXPECTED_TAX
          // Replaying the same command ID returns the stored receipt and applies nothing twice.
          const replay = await a.send({ type: 'market.fill', listingId: order.id, quantity }, 'accepted', fill.id)
          expect(replay.body.message).toBe(fill.body.message)
          const replayed = await a.state()
          expect(items(replayed, 'scrap')).toBe(items(afterA, 'scrap'))
          expect(replayed.coins).toBe(afterA.coins)
          fillReplayChecked = true
          filled = true
          obs.orderFilled = t()
        }
      }

      // B (trader): never mines scrap; buys it through the market.
      const stateB = await b.state()
      if (obs.tradingUnlockedB === null && (await b.world()).tradingUnlocked) {
        obs.tradingUnlockedB = t()
        expect(stateB.stats.gathered >= 5 || stateB.stats.crafted > 0).toBe(true)
        expect(items(stateB, 'scrap')).toBe(0)
      }
      if (obs.orderPosted === null && obs.tradingUnlockedB !== null) {
        if (items(stateB, 'minnow') > 0) await b.send({ type: 'store.sell', itemId: 'minnow', quantity: items(stateB, 'minnow') })
        const ready = await b.state()
        if (ready.coins >= ORDER_COST) {
          const view = await b.world()
          const sells = view.listings.filter((entry) => entry.side === 'sell' && entry.asset.kind === 'item' && entry.asset.itemId === 'scrap')
          expect(sells, 'no player listing should exist; the order must be posted instead').toEqual([])
          const posted = await b.send({ type: 'market.order', itemId: 'scrap', quantity: ORDER_QUANTITY, unitPrice: ORDER_UNIT_PRICE })
          expect(ready.coins - posted.body.state.coins).toBe(ORDER_COST)
          coinsMoved.reserved = ORDER_COST
          obs.orderPosted = t()
          const open = (await b.world()).listings.find((entry) => entry.side === 'buy' && entry.owner === b.name)
          expect(open).toMatchObject({ remaining: ORDER_QUANTITY, unitPrice: ORDER_UNIT_PRICE })
          orderId = open!.id
        }
      } else if (filled && obs.bFirstCatch === null) {
        if (obs.bFirstKit === null && (stateB.stats.crafted > 0 || items(stateB, 'capture-kit') > 0)) obs.bFirstKit = t()
        if (stateB.stats.catches > 0) {
          obs.bFirstCatch = t()
          expect(stateB.buds).toHaveLength(1)
        } else await kitStep(b, stateB, false, bProgress)
      }

      // C (self-sufficient control): mine, craft, battle; no market.
      const stateC = await c.state()
      if (obs.cFirstCatch === null) {
        if (obs.cFirstKit === null && (stateC.stats.crafted > 0 || items(stateC, 'capture-kit') > 0)) obs.cFirstKit = t()
        if (stateC.stats.catches > 0) {
          obs.cFirstCatch = t()
          expect(stateC.buds).toHaveLength(1)
        } else await kitStep(c, stateC, true, cProgress)
      }

      if (obs.bFirstCatch !== null && obs.cFirstCatch !== null) break
    }

    expect(obs.tradingUnlockedB, 'B never unlocked trading').not.toBeNull()
    expect(obs.orderPosted, 'B never posted its buy order').not.toBeNull()
    expect(filled && fillReplayChecked, 'A never filled the buy order').toBe(true)
    expect(obs.bFirstKit, 'B never crafted a kit from traded scrap').not.toBeNull()
    expect(obs.bFirstCatch, `B did not catch a first Bud within ${MAX_TICKS} check-ins`).not.toBeNull()
    expect(obs.cFirstKit, 'C never crafted a kit').not.toBeNull()
    expect(obs.cFirstCatch, `C did not catch a first Bud within ${MAX_TICKS} check-ins`).not.toBeNull()
    expect(obs.orderPosted!).toBeGreaterThanOrEqual(obs.tradingUnlockedB!)
    expect(obs.orderFilled!).toBeGreaterThan(obs.orderPosted!)
    // The trader never gathered scrap: all its scrap arrived by the trade (12 in, 3 per kit out).
    const finalB = await b.state()
    expect(finalB.stats.gathered).toBeGreaterThan(0)
    expect(items(finalB, 'scrap') + 3 * finalB.stats.crafted).toBe(ORDER_QUANTITY)

    console.log(JSON.stringify({
      journey: 'fresh-trade', checkInMs: CHECK_IN_MS, simulatedMs: obs,
      httpCommands: { a: a.commands, b: b.commands, c: c.commands },
      battles: { b: bProgress.battles, c: cProgress.battles },
      rejections: [...a.rejections, ...b.rejections, ...c.rejections].map((entry) => ({
        ...entry, at: entry.at - start,
      })),
      moved: { scrap: ORDER_QUANTITY, ...coinsMoved },
    }))
  }, 90_000)
})
