import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { buildApp } from '../server/app.ts'
import { fillTax, MARKET_TAX, STORE } from '../server/market.ts'
import type { MarketListing, WorldCommand, WorldView } from '../server/world-types.ts'
import { FOOD_DURATION, ITEM_DEFINITIONS, RECIPES, SPECIES } from '../src/data/catalog.ts'
import { BREEDING_MS } from '../src/game/breeding.ts'
import { RULES_VERSION } from '../src/game/index.ts'
import type { AdvanceSummary, GameCommand, PlayerView } from '../src/game/types.ts'
import { assertTestDatabase } from './database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture, progressedFixture } from './fixtures.ts'

// empty/low/active are the scripted market-flow cohorts; specialize/self are the scripted crafting arms.
const COHORTS = ['empty', 'low', 'active', 'specialize', 'self'] as const
const ARMS = ['specialize', 'self'] as const
const MILESTONES = ['kitCrafted', 'stewEaten', 'tonicBreeding', 'gearEquipped'] as const
const ROUND_TRIP_ITEMS = ['scrap', 'greens', 'capture-kit', 'trail-stew'] as const
const ACCOUNT_NAMES = ['alpha', 'beta'] as const
const DAY_MS = 86_400_000
const START = Date.parse('2026-11-26T00:00:00Z')
const ORIGIN = 'http://127.0.0.1:3000'
const OUTPUT = '.repo-local/world-experiments.json'

type Cohort = (typeof COHORTS)[number]
type Name = (typeof ACCOUNT_NAMES)[number]
type Command = GameCommand | WorldCommand
type Items = Record<string, number>

interface StateResponse {
  state: PlayerView
  summary: AdvanceSummary
  message?: string
}

interface Ledger {
  gatherCredits: number
  npcBuybackCredits: number
  npcPurchaseCredits: number
  marketFills: number
  marketUnits: number
  marketGrossCredits: number
  marketTaxCredits: number
  gatheredItems: Items
  boughtFromNpc: Items
  soldToNpc: Items
  // Crafting and consumption: recipe outputs and inputs, meals eaten (Eat or keep-fed) and tonics spent in breeding.
  craftedItems: Items
  craftInputs: Items
  gearCrafted: number
  eaten: Items
  tonicsUsed: Items
}

interface Fill { day: number; kind: string; gross: number; tax: number; taxIfCeil: number; taxIfFloor: number }

function addCounts(target: Items, delta: Items) {
  for (const [id, amount] of Object.entries(delta)) target[id] = (target[id] ?? 0) + amount
}

function inventoryDelta(before: Items, after: Items) {
  const delta: Items = {}
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const change = (after[id] ?? 0) - (before[id] ?? 0)
    if (change) delta[id] = change
  }
  return delta
}

const maxEffective = (fills: Fill[], key: 'tax' | 'taxIfCeil' | 'taxIfFloor') =>
  Math.round(Math.max(0, ...fills.map((fill) => fill[key] / fill.gross)) * 10_000) / 10_000

async function runCohort(pool: Pool, cohort: Cohort) {
  // The runner verifies the connected database before entering the cohorts.
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  let now = START
  let day = 0
  // Thirty simulated days run in seconds of wall time; per-minute wall-clock request limits are not what this measures.
  const app = await buildApp({ pool, allowedOrigin: ORIGIN, clock: () => now, requestLimit: 1_000_000 })
  const cookies = new Map<string, string>()
  const commandLog: { day: number; account: string; id: string; command: Command; walletAfter: number }[] = []

  async function register(account: string) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/register',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      payload: { username: account, password: FIXTURE_PASSWORD },
    })
    assert.equal(response.statusCode, 200, response.body)
    const entry = response.headers['set-cookie']
    const data = Array.isArray(entry) ? entry[0] : entry
    const cookie = data?.split(';')[0]
    assert.ok(cookie)
    cookies.set(account, cookie)
  }

  async function get<T>(account: string, path: 'state' | 'world') {
    const cookie = cookies.get(account)
    assert.ok(cookie)
    const response = await app.inject({ method: 'GET', url: '/api/' + path, headers: { cookie } })
    assert.equal(response.statusCode, 200, response.body)
    return response.json<T>()
  }

  async function command(account: string, input: Command): Promise<StateResponse> {
    const cookie = cookies.get(account)
    assert.ok(cookie)
    const id = randomUUID()
    const response = await app.inject({
      method: 'POST',
      url: '/api/command',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
      payload: { id, command: input },
    })
    assert.equal(response.statusCode, 200, `${cohort} day ${day}, ${account}, ${input.type}: ${response.body}`)
    const data = response.json<StateResponse>()
    commandLog.push({ day, account, id, command: input, walletAfter: data.state.coins })
    return data
  }

  async function runActivity(account: string, order: Extract<GameCommand, { type: 'startActivity' }>['order']) {
    const response = await command(account, { type: 'startActivity', order })
    const activity = response.state.activities.tender
    assert.ok(activity)
    return activity.durationMs * (order.count ?? 1)
  }

  const ledger: Ledger = {
    gatherCredits: 0, npcBuybackCredits: 0, npcPurchaseCredits: 0,
    marketFills: 0, marketUnits: 0, marketGrossCredits: 0, marketTaxCredits: 0,
    gatheredItems: {}, boughtFromNpc: {}, soldToNpc: {},
    craftedItems: {}, craftInputs: {}, gearCrafted: 0, eaten: {}, tonicsUsed: {},
  }
  const fills: Fill[] = []
  const milestones: Partial<Record<(typeof MILESTONES)[number], number>> = {}
  const reach = (name: (typeof MILESTONES)[number]) => { milestones[name] ??= day }

  async function npc(account: Name, type: 'store.buy' | 'store.sell', itemId: string) {
    const [before, world] = await Promise.all([get<StateResponse>(account, 'state'), get<WorldView>(account, 'world')])
    const quote = world.store.find((line) => line.itemId === itemId)
    assert.ok(quote)
    assert.ok(quote.buyPrice > quote.sellPrice)
    const after = await command(account, { type, itemId, quantity: 1 })
    const buyer = type === 'store.buy'
    assert.equal(after.state.coins - before.state.coins, buyer ? -quote.buyPrice : quote.sellPrice)
    assert.equal((after.state.inventory[itemId] ?? 0) - (before.state.inventory[itemId] ?? 0), buyer ? 1 : -1)
    if (buyer) {
      ledger.npcPurchaseCredits += quote.buyPrice
      addCounts(ledger.boughtFromNpc, { [itemId]: 1 })
    } else {
      ledger.npcBuybackCredits += quote.sellPrice
      addCounts(ledger.soldToNpc, { [itemId]: 1 })
    }
    return after.state.coins
  }

  /** One scripted craft run on the Tender. Inputs, output and gear are checked against the inventory before and after. */
  async function craft(account: Name, recipeId: string, count = 1) {
    const recipe = RECIPES[recipeId]
    const before = await get<StateResponse>(account, 'state')
    now += await runActivity(account, { kind: 'craft', recipeId, count })
    const after = await get<StateResponse>(account, 'state')
    const inputs: Items = {}
    for (const [id, amount] of Object.entries(recipe.inputs)) inputs[id] = amount * count
    const expected: Items = {}
    for (const [id, amount] of Object.entries(inputs)) addCounts(expected, { [id]: -amount })
    if ('itemId' in recipe.output) {
      const produced = { [recipe.output.itemId]: recipe.output.quantity * count }
      addCounts(expected, produced)
      addCounts(ledger.craftedItems, produced)
    } else {
      assert.equal(after.state.equipment.length, before.state.equipment.length + count)
      ledger.gearCrafted += count
    }
    assert.deepEqual(inventoryDelta(before.state.inventory, after.state.inventory), expected, `${cohort} day ${day} ${recipeId}`)
    addCounts(ledger.craftInputs, inputs)
    return after.state
  }

  async function eat(account: Name, itemId: string) {
    const before = await get<StateResponse>(account, 'state')
    const after = await command(account, { type: 'eat', itemId })
    assert.equal((after.state.inventory[itemId] ?? 0), (before.state.inventory[itemId] ?? 0) - 1)
    assert.ok(after.state.foodUntil > now)
    addCounts(ledger.eaten, { [itemId]: 1 })
    reach('stewEaten')
  }

  /** Tonic-enhanced breeding of the account's first two Buds (a compatible pair in the fixture). */
  async function breedEnhanced(account: Name) {
    const before = await get<StateResponse>(account, 'state')
    const [primary, secondary] = before.state.buds
    await command(account, { type: 'breed', primaryId: primary.id, secondaryId: secondary.id, enhanced: true })
    now += BREEDING_MS
    const after = await get<StateResponse>(account, 'state')
    assert.equal(after.state.eggs.length, before.state.eggs.length + 1)
    assert.equal(inventoryDelta(before.state.inventory, after.state.inventory)['brood-tonic'], -1)
    addCounts(ledger.tonicsUsed, { 'brood-tonic': 1 })
    reach('tonicBreeding')
  }

  async function equipLast(account: Name) {
    const { state } = await get<StateResponse>(account, 'state')
    const gear = state.equipment[state.equipment.length - 1]
    assert.equal(gear.definitionId, 'scrap-blade')
    const after = await command(account, { type: 'equip', slot: gear.slot, gearId: gear.id })
    assert.equal(after.state.loadout[gear.slot], gear.id)
    reach('gearEquipped')
  }

  async function openListing(owner: Name) {
    const { listings } = await get<WorldView>(owner, 'world')
    const open = listings.filter((listing) => listing.owner === owner && listing.remaining > 0)
    assert.equal(open.length, 1)
    return open[0]
  }

  /** Fills a listing and records its gross and effective tax from the server's own settlement message. */
  async function fill(taker: Name, listing: MarketListing, quantity: number, kind: string) {
    const response = await command(taker, { type: 'market.fill', listingId: listing.id, quantity })
    const settled = /^Trade settled for (\d+) credits, including (\d+) credits in tax\.$/.exec(response.message ?? '')
    assert.ok(settled, response.message)
    const gross = Number(settled[1])
    const tax = Number(settled[2])
    assert.equal(gross, quantity * listing.unitPrice)
    assert.equal(tax, fillTax(gross, false))
    ledger.marketFills += 1
    ledger.marketUnits += quantity
    ledger.marketGrossCredits += gross
    ledger.marketTaxCredits += tax
    fills.push({ day, kind, gross, tax, taxIfCeil: fillTax(gross, false, 'ceil'), taxIfFloor: fillTax(gross, false, 'floor') })
  }

  const list = (account: Name, asset: Extract<WorldCommand, { type: 'market.list' }>['asset'], unitPrice: number) =>
    command(account, { type: 'market.list', asset, quantity: 1, unitPrice })

  /** Specialize arm: alpha crafts and sells kits-of-trade (tonic, gear); beta cooks. Demand is scripted. */
  async function specialize() {
    if (day === 1) {
      await command('beta', { type: 'setMealPlan', itemId: 'trail-stew', reserve: 0 })
      await craft('alpha', 'capture-kit')
      reach('kitCrafted')
    }
    if (day % 10 === 1) await npc('beta', 'store.buy', 'greens')
    // Beta cooks a Trail Stew daily and sells it; alpha buys it and eats it. Beta also eats via keep-fed.
    await craft('beta', 'trail-stew')
    await list('beta', { kind: 'item', itemId: 'trail-stew' }, 5)
    await fill('alpha', await openListing('beta'), 1, 'stew')
    await eat('alpha', 'trail-stew')
    // Cash-settled stew-for-Scrap: beta posts a funded Scrap order and alpha fills it from its mining.
    if (day % 5 === 2) {
      await command('beta', { type: 'market.order', itemId: 'scrap', quantity: 5, unitPrice: 5 })
      await fill('alpha', await openListing('beta'), 5, 'scrap')
    }
    if (day === 2) {
      await craft('alpha', 'brood-tonic')
      await list('alpha', { kind: 'item', itemId: 'brood-tonic' }, 8)
      await fill('beta', await openListing('alpha'), 1, 'tonic')
    }
    if (day === 3) {
      await npc('alpha', 'store.buy', 'fiber')
      const crafted = await craft('alpha', 'scrap-blade')
      const gear = crafted.equipment[crafted.equipment.length - 1]
      await list('alpha', { kind: 'gear', instanceId: gear.id }, 40)
      await fill('beta', await openListing('alpha'), 1, 'gear')
      await equipLast('beta')
      await breedEnhanced('beta')
    }
  }

  /** Self arm: alpha reaches the same milestones alone, with zero listings. */
  async function selfSufficient() {
    if (day === 1) {
      await craft('alpha', 'capture-kit')
      reach('kitCrafted')
    }
    if (day === 2) {
      await craft('alpha', 'trail-stew')
      await craft('alpha', 'brood-tonic')
      await command('alpha', { type: 'setMealPlan', itemId: 'trail-stew', reserve: 0 })
    }
    if (day === 3) {
      await npc('alpha', 'store.buy', 'fiber')
      await craft('alpha', 'scrap-blade')
      await equipLast('alpha')
      await breedEnhanced('alpha')
    }
  }

  const days = []
  const roundTripLosses: Record<string, number[]> = {}
  let pendingId: string | undefined
  let minnowRestock: { afterPurchase: number; nextDay: number; elapsedMs: number } | undefined
  let freshStart: { marketListings: number; credits: number; craftedCaptureKits: number } | undefined

  try {
    if (cohort === 'empty') {
      await register('fresh')
      now += await runActivity('fresh', { kind: 'gather', nodeId: 'earth-scrap', count: 3 })
      const gathered = await get<StateResponse>('fresh', 'state')
      assert.equal(gathered.state.inventory.scrap, 3)
      now += await runActivity('fresh', { kind: 'craft', recipeId: 'capture-kit' })
      const crafted = await get<StateResponse>('fresh', 'state')
      const world = await get<WorldView>('fresh', 'world')
      assert.equal(world.listings.length, 0)
      assert.equal(crafted.state.inventory['capture-kit'], 1)
      freshStart = { marketListings: 0, credits: crafted.state.coins, craftedCaptureKits: 1 }
    }

    for (const account of ACCOUNT_NAMES) {
      await register(account)
      await pool.query(
        'UPDATE players p SET state = $2 FROM accounts a WHERE a.id = p.account_id AND a.username = $1',
        [account, progressedFixture(account, now)],
      )
    }
    const [alpha, beta] = await Promise.all(ACCOUNT_NAMES.map((name) => get<StateResponse>(name, 'state')))
    const openingCredits = alpha.state.coins + beta.state.coins
    const openingItems = Object.fromEntries(Object.keys(ITEM_DEFINITIONS).map((id) => [
      id, (alpha.state.inventory[id] ?? 0) + (beta.state.inventory[id] ?? 0),
    ]))
    const openingGear = alpha.state.equipment.length + beta.state.equipment.length
    const openingBuds = alpha.state.buds.length + beta.state.buds.length
    const epoch = now
    let minnowPurchaseTime = now
    for (day = 1; day <= 30; day++) {
      now = epoch + (day - 1) * DAY_MS
      if (pendingId) {
        await command('alpha', { type: 'market.cancel', listingId: pendingId })
        pendingId = undefined
      }
      const gatherTime = await Promise.all([
        runActivity('alpha', { kind: 'gather', nodeId: 'earth-scrap', count: 2 }),
        runActivity('beta', { kind: 'gather', nodeId: 'earth-fiber', count: 2 }),
      ])
      now += Math.max(...gatherTime)
      const gathered = await Promise.all(ACCOUNT_NAMES.map((name) => get<StateResponse>(name, 'state')))
      for (const [index, { summary }] of gathered.entries()) {
        // A keep-fed meal shows as a negative food delta; it adds one unit to each of the two cycles.
        let meals = 0
        const gains: Items = {}
        for (const [id, delta] of Object.entries(summary.items)) {
          if (delta < 0 && Object.hasOwn(FOOD_DURATION, id)) {
            meals -= delta
            addCounts(ledger.eaten, { [id]: -delta })
          } else gains[id] = delta
        }
        assert.ok(meals <= 1)
        if (meals) reach('stewEaten')
        assert.equal(summary.items[index === 0 ? 'scrap' : 'fiber'], 2 * (2 + meals))
        assert.equal(summary.cycles, 2)
        assert.equal(summary.coins, 2)
        ledger.gatherCredits += summary.coins
        addCounts(ledger.gatheredItems, gains)
      }

      if (day % 7 === 1) {
        for (const itemId of ROUND_TRIP_ITEMS) {
          const before = (await get<StateResponse>('alpha', 'state')).state.coins
          await npc('alpha', 'store.buy', itemId)
          const after = await npc('alpha', 'store.sell', itemId)
          assert.ok(after < before, `${itemId} round trip must lose credits`)
          ;(roundTripLosses[itemId] ??= []).push(before - after)
        }
      }
      if (day % 3 === 0) await npc('beta', 'store.sell', 'fiber')
      if (day === 1) {
        const initial = (await get<WorldView>('alpha', 'world')).store.find((line) => line.itemId === 'minnow')
        assert.ok(initial)
        await npc('alpha', 'store.buy', 'minnow')
        const purchased = (await get<WorldView>('alpha', 'world')).store.find((line) => line.itemId === 'minnow')
        assert.equal(purchased?.quantity, initial.quantity - 1)
        minnowPurchaseTime = now
        minnowRestock = { afterPurchase: purchased!.quantity, nextDay: 0, elapsedMs: 0 }
      }
      if (day === 2) {
        const recovered = (await get<WorldView>('alpha', 'world')).store.find((line) => line.itemId === 'minnow')
        assert.ok(minnowRestock)
        assert.equal(recovered?.quantity, minnowRestock.afterPurchase + 1)
        minnowRestock.nextDay = recovered!.quantity
        minnowRestock.elapsedMs = now - minnowPurchaseTime
      }

      const marketDay = cohort === 'active' || (cohort === 'low' && day % 7 === 0)
      if (marketDay) {
        const sellListing = day % 2 === 1
        const unitPrice = sellListing ? 4 : 5
        const input: WorldCommand = sellListing
          ? { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 5, unitPrice }
          : { type: 'market.order', itemId: 'fiber', quantity: 5, unitPrice }
        await command('alpha', input)
        const { listings } = await get<WorldView>('beta', 'world')
        assert.equal(listings.length, 1)
        assert.equal(listings[0].remaining, 5)
        assert.equal(listings[0].side, sellListing ? 'sell' : 'buy')
        assert.equal(listings[0].unitPrice, unitPrice)
        pendingId = listings[0].id
        await fill('beta', listings[0], 3, 'scripted')
      }
      if (cohort === 'specialize') await specialize()
      if (cohort === 'self') await selfSufficient()

      const [a, b, world] = await Promise.all([
        get<StateResponse>('alpha', 'state'), get<StateResponse>('beta', 'state'), get<WorldView>('alpha', 'world'),
      ])
      assert.equal(world.listings.length, marketDay ? 1 : 0)
      if (marketDay) assert.equal(world.listings[0].remaining, 2)
      assert.deepEqual(world.store.map((line) => line.itemId), STORE.map((line) => line.itemId))
      for (const line of world.store) {
        assert.ok(line.quantity >= 0 && line.quantity <= line.maxStock)
        assert.ok(line.buyPrice > line.sellPrice)
      }

      const filled = await pool.query<{ fills: number; units: number; gross: number; tax: number }>(
        `SELECT count(*)::integer AS fills, coalesce(sum(quantity), 0)::integer AS units,
          coalesce(sum(gross), 0)::integer AS gross, coalesce(sum(tax), 0)::integer AS tax FROM market_fills`,
      )
      const expectedFills = {
        fills: ledger.marketFills, units: ledger.marketUnits,
        gross: ledger.marketGrossCredits, tax: ledger.marketTaxCredits,
      }
      assert.deepEqual(filled.rows[0], expectedFills)
      let creditEscrow = 0
      const itemEscrow: Items = {}
      for (const listing of world.listings) {
        if (listing.side === 'buy') creditEscrow += listing.remaining * listing.unitPrice
        else if (listing.asset.kind === 'item') addCounts(itemEscrow, { [listing.asset.itemId]: listing.remaining })
      }

      const walletTotal = a.state.coins + b.state.coins
      const expectedCredits = openingCredits + ledger.gatherCredits + ledger.npcBuybackCredits
        - ledger.npcPurchaseCredits - ledger.marketTaxCredits
      const creditDelta = walletTotal + creditEscrow - expectedCredits
      assert.equal(creditDelta, 0, `${cohort} day ${day} credit conservation`)
      // Items: gathering and store flows, plus recipe outputs and inputs, meals eaten and tonics spent.
      const itemTotals = Object.fromEntries(Object.keys(openingItems).map((id) => {
        const actual = (a.state.inventory[id] ?? 0) + (b.state.inventory[id] ?? 0) + (itemEscrow[id] ?? 0)
        const expected = openingItems[id] + (ledger.gatheredItems[id] ?? 0)
          + (ledger.boughtFromNpc[id] ?? 0) - (ledger.soldToNpc[id] ?? 0)
          + (ledger.craftedItems[id] ?? 0) - (ledger.craftInputs[id] ?? 0)
          - (ledger.eaten[id] ?? 0) - (ledger.tonicsUsed[id] ?? 0)
        assert.equal(actual, expected, `${cohort} day ${day} ${id} conservation`)
        return [id, actual]
      }))
      // Gear and Bud instances: totals follow crafting alone and every id is unique across wallets and escrow.
      const gearIds = [...a.state.equipment, ...b.state.equipment, ...world.listings.flatMap((listing) => listing.gear ?? [])].map((gear) => gear.id)
      const budIds = [...a.state.buds, ...b.state.buds, ...world.listings.flatMap((listing) => listing.bud ?? [])].map((bud) => bud.id)
      assert.equal(new Set(gearIds).size, gearIds.length, `${cohort} day ${day} gear ids unique`)
      assert.equal(new Set(budIds).size, budIds.length, `${cohort} day ${day} Bud ids unique`)
      assert.equal(gearIds.length, openingGear + ledger.gearCrafted, `${cohort} day ${day} gear conservation`)
      assert.equal(budIds.length, openingBuds, `${cohort} day ${day} Bud conservation`)
      days.push({
        day, time: new Date(now).toISOString(), wallets: { alpha: a.state.coins, beta: b.state.coins },
        creditEscrow, itemEscrow, totalCredits: walletTotal + creditEscrow, expectedCredits, creditDelta,
        gear: gearIds.length, buds: budIds.length,
        inventory: { alpha: a.state.inventory, beta: b.state.inventory }, itemTotals,
        npcStock: world.store, market: expectedFills, sourcesAndSinks: structuredClone(ledger),
      })
    }

    const { rows: [posted] } = await pool.query<{ total: number }>('SELECT count(*)::integer AS total FROM market_listings')
    const sinks = ledger.npcPurchaseCredits + ledger.marketTaxCredits
    const sources = ledger.gatherCredits + ledger.npcBuybackCredits
    const sinkShare = { sinks, sources, share: Math.round(sinks / sources * 10_000) / 10_000, taxCredits: ledger.marketTaxCredits, npcPurchaseCredits: ledger.npcPurchaseCredits }
    if ((ARMS as readonly string[]).includes(cohort)) {
      for (const name of MILESTONES) assert.ok(milestones[name], `${cohort} arm never reached ${name}`)
      if (cohort === 'self') assert.equal(posted.total + ledger.marketFills, 0, 'the self-sufficient arm must post no listings')
      else assert.ok(ledger.marketFills >= 1, 'the specialize arm must complete at least one fill')
    }
    return {
      cohort,
      opening: { credits: openingCredits, items: openingItems },
      freshStart, minnowRestock, npcRoundTripCreditLosses: roundTripLosses,
      milestoneDays: milestones, listingsPosted: posted.total, sinkShare,
      tax: {
        rounding: MARKET_TAX.rounding, fills,
        maxEffectiveTax: fills.length
          ? { actual: maxEffective(fills, 'tax'), ceil: maxEffective(fills, 'taxIfCeil'), floor: maxEffective(fills, 'taxIfFloor') }
          : null,
      },
      days, commandLog,
    }
  } finally {
    await app.close()
  }
}

const RANKED_ACCOUNTS = 30
const RANKED_ROUNDS = 6
const RANKED_LEVELS = [1, 5, 10, 15, 20, 25, 30, 40]
// Assumed spread of portal progression (1-3 zones) and gear tiers (none, then three bonus steps). A modeling choice, not data.
const RANKED_ZONES = [3, 3, 2, 1, 3, 2, 3, 1, 3, 2]
const RANKED_GEAR = [[0, 0], [2, 3], [5, 6], [9, 10]]
const ALL_ZONES = ['earth', 'glassreach', 'hollowtide'] as const

/** About thirty legal accounts with varied lineups all publish and fight. Reports pool coverage and spread, not fairness. */
async function runRankedCohort(pool: Pool) {
  await pool.query('TRUNCATE accounts, clans, store_stock CASCADE')
  let now = START
  const app = await buildApp({ pool, allowedOrigin: ORIGIN, clock: () => now, requestLimit: 1_000_000 })
  try {
    const speciesIds = Object.keys(SPECIES).sort()
    const accounts: { name: string; cookie: string }[] = []
    for (let index = 0; index < RANKED_ACCOUNTS; index += 1) {
      const name = `ranked_${String(index).padStart(2, '0')}`
      const response = await app.inject({
        method: 'POST', url: '/api/register', headers: { origin: ORIGIN, 'content-type': 'application/json' },
        // Registration is rate limited per client address; each synthetic account registers from its own.
        remoteAddress: `127.0.0.${index + 2}`, payload: { username: name, password: FIXTURE_PASSWORD },
      })
      assert.equal(response.statusCode, 200, response.body)
      const entry = response.headers['set-cookie']
      const cookie = (Array.isArray(entry) ? entry[0] : entry)?.split(';')[0]
      assert.ok(cookie)
      const species = Array.from({ length: index % 5 + 1 }, (_, slot) => speciesIds[(index * 7 + slot * 3) % speciesIds.length])
      const state = preparedFixture(name, now, species, RANKED_LEVELS[(index * 3) % RANKED_LEVELS.length])
      state.unlockedZones = ALL_ZONES.slice(0, RANKED_ZONES[index % RANKED_ZONES.length])
      const [weapon, armor] = RANKED_GEAR[(index >> 1) % RANKED_GEAR.length]
      if (weapon === 0) { state.equipment = []; state.loadout = {} } else { state.equipment[0].bonus = weapon; state.equipment[1].bonus = armor }
      await pool.query('UPDATE players p SET state = $2 FROM accounts a WHERE p.account_id = a.id AND a.username = $1', [name, state])
      accounts.push({ name, cookie })
    }
    const send = async (cookie: string, type: 'pvp.publish' | 'pvp.match') => {
      const response = await app.inject({
        method: 'POST', url: '/api/command', headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
        payload: { id: randomUUID(), command: { type } },
      })
      assert.ok(response.statusCode < 500, response.body)
      return response
    }
    const world = async (cookie: string) => (await app.inject({ method: 'GET', url: '/api/world', headers: { cookie } })).json<WorldView>()
    for (const { cookie } of accounts) assert.equal((await send(cookie, 'pvp.publish')).statusCode, 200)

    const { rows: defenses } = await pool.query<{ username: string; strength: number; progression: number }>(
      'SELECT a.username, d.strength, d.progression FROM pvp_defenses d JOIN accounts a ON a.id = d.account_id',
    )
    const range = (values: number[]) => ({ min: Math.min(...values), max: Math.max(...values) })
    const excluded = { progression: 0, strength: 0, rating: 0, blocked: 0, recent: 0 }
    let withOpponent = 0
    for (const { cookie } of accounts) {
      const { availability } = (await world(cookie)).ranked
      assert.ok(availability)
      if (availability.eligible > 0) withOpponent += 1
      for (const key of Object.keys(excluded) as (keyof typeof excluded)[]) excluded[key] += availability.excluded[key]
    }
    // What the opening coverage would be with a different strength band; the shipped band is not changed.
    const coverageAt = (ratio: number) => defenses.filter((me) => defenses.some((other) => other !== me
      && other.progression === me.progression && other.strength >= Math.ceil(me.strength * ratio) && other.strength <= Math.floor(me.strength / ratio))).length / defenses.length
    const opening = {
      coverage: withOpponent / accounts.length, withOpponent, accounts: accounts.length,
      strength: range(defenses.map((row) => row.strength)), progression: range(defenses.map((row) => row.progression)),
      excludedDefenseCounts: excluded,
      strengthBandWhatIf: { current065: coverageAt(0.65), wider050: coverageAt(0.5) },
    }

    const outcomes: Record<string, number> = {}
    let completed = 0
    for (let round = 0; round < RANKED_ROUNDS; round += 1) {
      for (const { cookie } of accounts) {
        const response = await send(cookie, 'pvp.match')
        const key = response.statusCode === 200 ? 'matched' : `${response.statusCode}: ${response.json<{ message: string }>().message.replace(/ \d+[ms]\.$/, '.')}`
        outcomes[key] = (outcomes[key] ?? 0) + 1
        if (response.statusCode === 200) completed += 1
      }
      now += 60_000
    }
    const { rows: ratings } = await pool.query<{ rating: number }>('SELECT rating FROM players')
    const values = ratings.map((row) => row.rating)
    const mean = values.reduce((sum, rating) => sum + rating, 0) / values.length
    assert.equal(values.reduce((sum, rating) => sum + rating, 0), 1_000 * RANKED_ACCOUNTS, 'ranked rating is conserved')
    const { rows: [counts] } = await pool.query<{ matches: number }>('SELECT count(*)::int AS matches FROM pvp_matches')
    assert.equal(counts.matches, completed)
    return {
      opening, rounds: RANKED_ROUNDS, matchesCompleted: completed, outcomes,
      rating: { ...range(values), mean, deviation: Math.sqrt(values.reduce((sum, rating) => sum + (rating - mean) ** 2, 0) / values.length) },
      limitation: 'Thirty scripted accounts at one moment: pool coverage and refusal reasons only. No claim about live fairness, convergence or population behavior.',
    }
  } finally {
    await app.close()
  }
}

export async function runWorldExperiments(databaseUrl: string) {
  assertTestDatabase(databaseUrl)
  const pool = new Pool({ connectionString: databaseUrl })
  const startTime = performance.now()
  try {
    const { rows: [target] } = await pool.query<{ name: string; address: string; version: string }>(
      "SELECT current_database() AS name, host(inet_server_addr()) AS address, current_setting('server_version') AS version",
    )
    assert.equal(target.name, 'idle_buds_test')
    assert.ok(['127.0.0.1', '::1'].includes(target.address))
    const results = []
    for (const cohort of COHORTS) results.push(await runCohort(pool, cohort))
    const rankedCohort = await runRankedCohort(pool)
    const checkpoints = results.flatMap(({ cohort, days }) => days.filter(({ day }) => day === 7 || day === 30)
      .map(({ day, totalCredits, creditEscrow, itemEscrow, creditDelta, market, sourcesAndSinks }) => ({
        cohort, day, totalCredits, creditEscrow, itemEscrow, creditDelta, market, sourcesAndSinks,
      })))
    const arms = results.filter(({ cohort }) => (ARMS as readonly string[]).includes(cohort))
      .map(({ cohort, milestoneDays, listingsPosted, tax, sinkShare }) => ({
        arm: cohort, milestoneDays, listingsPosted, fills: tax.fills.length, maxEffectiveTax: tax.maxEffectiveTax, sinkShare,
      }))
    const limitations = [
      'Two deterministic progressed inventories per cohort. The empty cohort also includes an independent fresh account.',
      'Each pair gathers four primary items per player each day. Fills exchange three units at assigned prices. These are scripted flows.',
      'All demand is scripted. In the specialize arm the buyer, price, quantity and day of every stew, tonic, Scrap and gear trade are fixed by the script; no player chooses to buy, so it shows that the loop closes and conserves, not that anyone wants it.',
      'The self arm repeats the same milestones on the same days with zero listings; milestone days compare scripted schedules, not player speed.',
      'Stew-for-Scrap is cash-settled: stew sells for credits and a separate funded order buys Scrap. There is no barter command.',
      'The clock advances one day per check-in. Currencies, all catalog resources (crafting inputs and outputs, meals eaten, tonics used) and gear and Bud identity are conserved daily, including open escrow.',
      'Capture Kits are crafted but not consumed in battle, and eggs are not hatched, so battle and hatching outputs are outside the ledger.',
      'Measures fixed-fixture currency flow and liquidity. Market price discovery, long-run inflation, diverse behavior and live equilibrium require playtest data.',
      'Unique-instance races and retries are covered separately by the PostgreSQL integration suite.',
    ]
    await mkdir('.repo-local', { recursive: true })
    await writeFile(OUTPUT, JSON.stringify({
      postgres: target.version, rulesVersion: RULES_VERSION, taxRounding: MARKET_TAX.rounding,
      runtimeMs: Math.round(performance.now() - startTime),
      limitations, arms, checkpoints, ranked: rankedCohort, cohorts: results,
    }, null, 2) + '\n')
    console.table(checkpoints.map(({ cohort, day, totalCredits, creditEscrow, creditDelta, market }) => ({
      cohort, day, totalCredits, creditEscrow, creditDelta, ...market,
    })))
    console.table(arms.map(({ arm, milestoneDays, listingsPosted, fills, maxEffectiveTax, sinkShare }) => ({
      arm, ...milestoneDays, listingsPosted, fills, maxTaxActual: maxEffectiveTax?.actual, maxTaxCeil: maxEffectiveTax?.ceil,
      maxTaxFloor: maxEffectiveTax?.floor, sinkShare: sinkShare.share,
    })))
    console.log('Ranked cohort:', JSON.stringify(rankedCohort, null, 2))
    console.log(`Daily ledger, inventory, NPC stock and command evidence written to ${OUTPUT}`)
  } finally {
    await pool.end()
  }
}
