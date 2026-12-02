import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })
const password = 'Acquisition acceptance 2026!'

async function register(page: Page) {
  const username = `acquire_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, state: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1,foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username]) }
  finally { await pool.end() }
}

async function state(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

function protectedState(value: PlayerView) {
  return { inventory: value.inventory, equipment: value.equipment, loadout: value.loadout, presets: value.presets, productionPlans: value.productionPlans, activities: value.activities, coins: value.coins }
}

function watchCommands(page: Page) {
  const commands: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') commands.push(request.postData() ?? '')
  })
  return commands
}

async function tracking(page: Page) {
  const panel = page.locator('details[aria-label="Acquisition tracking"]')
  if (!await panel.getAttribute('open').then(value => value !== null)) await panel.locator('summary').first().click()
  return panel
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

async function post(page: Page, command: WorldCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
}

test('equipment wishes track definitions, respect three slots and plan finite materials without changing owned rolls', async ({ page }, info) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 3, fiber: 1 }
  fixture.xp.Crafting = 0
  fixture.xp.Resonance = 0
  fixture.discoveries = []
  fixture.equipment = [
    { id: 'wish-low-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard' },
    { id: 'wish-high-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike' },
  ]
  fixture.loadout.weapon = 'wish-high-blade'
  await seed(username, fixture)
  await page.goto('/#inventory')
  const commands = watchCommands(page)
  const before = protectedState(await state(page))
  const details = page.getByRole('region', { name: 'Item details', exact: true })
  await page.getByRole('button', { name: 'Inspect Scrap Blade +1', exact: true }).click()
  await details.getByRole('button', { name: 'Wishlist Scrap Blade', exact: true }).click()
  await details.getByLabel('Acquisition recipe').selectOption('scrap-blade')
  await details.getByLabel('Acquisition cycles').fill('2')
  await details.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const plan = details.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(plan.getByText('2 cycles → 2 Scrap Blade', { exact: true })).toBeVisible()
  await expect(plan.getByText('Scrap ×8 · 3 owned', { exact: true })).toBeVisible()
  await expect(plan.getByText('Fiber ×2 · 1 owned', { exact: true })).toBeVisible()
  await expect(plan.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Use from stock 3 · Missing 5')
  await details.getByLabel('Acquisition cycles').fill('0')
  await expect(details.getByText('Choose a whole cycle count from 1 to 10,000.', { exact: true })).toBeVisible()
  await expect(plan).toHaveCount(0)
  await details.getByLabel('Acquisition cycles').fill('2')
  await details.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await details.getByRole('button', { name: 'Watch market for Scrap Blade', exact: true }).click()

  await tracking(page)
  const wishlist = page.getByRole('region', { name: 'Equipment wishlist', exact: true })
  await expect(wishlist.getByText('2 in inventory or equipped', { exact: true })).toBeVisible()
  await wishlist.getByLabel('Desired equipment').selectOption('scrap-blade')
  await expect(wishlist.getByRole('button', { name: 'Add equipment to wishlist', exact: true })).toBeDisabled()
  for (const id of ['tide-resonator', 'bolt-slinger']) {
    await wishlist.getByLabel('Desired equipment').selectOption(id)
    await wishlist.getByRole('button', { name: 'Add equipment to wishlist', exact: true }).click()
  }
  await expect(wishlist.getByText('3/3 desired definitions', { exact: true })).toBeVisible()
  await wishlist.getByLabel('Desired equipment').selectOption('fiber-vest')
  await expect(wishlist.getByRole('button', { name: 'Add equipment to wishlist', exact: true })).toBeDisabled()
  const saved = await page.evaluate(name => JSON.parse(localStorage.getItem(`idle-buds:ui:v1:${name}`)!), username)
  expect(saved.equipmentWishes).toEqual(['scrap-blade', 'tide-resonator', 'bolt-slinger'])
  expect(saved.marketWatches).toEqual(['gear:scrap-blade'])
  await page.reload()
  await tracking(page)
  await expect(wishlist.getByText('3/3 desired definitions', { exact: true })).toBeVisible()
  await wishlist.getByRole('button', { name: 'Remove Bolt Slinger from wishlist', exact: true }).click()
  await expect(wishlist.getByText('2/3 desired definitions', { exact: true })).toBeVisible()
  await wishlist.getByRole('link', { name: 'Plan acquisition of Tide Resonator', exact: true }).click()
  await expect(details.getByRole('heading', { name: 'Tide Resonator', exact: true })).toBeVisible()
  await details.getByLabel('Acquisition recipe').selectOption('tide-resonator')
  await expect(details.getByText('Equip: Resonance Lv 3 · Not met (current 1)', { exact: true })).toBeVisible()
  await expect(details.getByText('Craft: Crafting Lv 25 · Not met', { exact: true })).toBeVisible()
  await expect(details.getByText(/Craft: .* · Not met/)).toHaveCount(2)
  await details.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(details.getByRole('region', { name: 'Material dependency preview', exact: true })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('equipment-acquisition.png'), fullPage: true })
  await details.getByRole('link', { name: 'Open Tide Resonator production', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  expect(commands).toEqual([])
  expect(protectedState(await state(page))).toEqual(before)
})

test('market watches use actual current store and player offers, refresh live and enforce six slots without buying', async ({ page, browser }, info) => {
  const username = await register(page)
  await seed(username, progressedFixture(username, Date.now()))
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize() })
  const seller = await other.newPage()
  try {
    const sellerName = await register(seller)
    const sellerFixture = progressedFixture(sellerName, Date.now())
    sellerFixture.equipment = [{ id: 'watch-offered-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike' }]
    await seed(sellerName, sellerFixture)
    await post(seller, { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 3, unitPrice: 9 })
    await post(seller, { type: 'market.list', asset: { kind: 'gear', instanceId: 'watch-offered-blade' }, quantity: 1, unitPrice: 21 })
    await page.goto('/#market')
    const commands = watchCommands(page)
    const before = protectedState(await state(page))
    const listing = page.getByRole('article', { name: `Scrap Blade by ${sellerName}`, exact: true })
    await expect(listing.getByText('+3 Attack · Strike', { exact: true })).toBeVisible()
    await listing.getByRole('button', { name: 'Watch market for Scrap Blade', exact: true }).click()
    await page.getByRole('button', { name: 'General store', exact: true }).click()
    await page.getByRole('article', { name: 'Scrap general store', exact: true }).getByRole('button', { name: 'Watch market for Scrap', exact: true }).click()
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click()
    const watches = page.getByRole('region', { name: 'Market watchlist', exact: true })
    const scrap = watches.getByRole('article', { name: 'Scrap market watch', exact: true })
    const gear = watches.getByRole('article', { name: 'Scrap Blade market watch', exact: true })
    await expect(watches.getByText(/The loaded market snapshot may not include every offer\./)).toBeVisible()
    await expect(scrap.getByText('Shown player offers: 3 for sale in 1 offer · lowest shown offer 9 coins each', { exact: true })).toBeVisible()
    await expect(scrap.getByText(/General store: \d+ in stock · 6 coins each/)).toBeVisible()
    await expect(gear.getByText('Shown player offers: 1 for sale in 1 offer · lowest shown offer 21 coins each', { exact: true })).toBeVisible()
    await expect(gear.getByText('Not sold by the general store.', { exact: true })).toBeVisible()
    for (const id of ['item:fiber', 'item:minnow', 'item:greens', 'item:portal-dust']) {
      await watches.getByLabel('Watch a supply or equipment definition').selectOption(id)
      await watches.getByRole('button', { name: 'Add market watch', exact: true }).click()
    }
    await expect(watches.getByText('6/6 watched definitions', { exact: true })).toBeVisible()
    await watches.getByLabel('Watch a supply or equipment definition').selectOption('item:scrap')
    await expect(watches.getByRole('button', { name: 'Add market watch', exact: true })).toBeDisabled()
    await watches.getByLabel('Watch a supply or equipment definition').selectOption('item:resin')
    await expect(watches.getByRole('button', { name: 'Add market watch', exact: true })).toBeDisabled()
    const currentWorld = await (await seller.request.get('/api/world')).json() as WorldView
    const sell = currentWorld.listings.find(entry => entry.owner === sellerName && entry.asset.kind === 'item' && entry.asset.itemId === 'scrap')!
    await post(seller, { type: 'market.cancel', listingId: sell.id })
    await expect(scrap.getByText('No matching sell offers in the loaded market snapshot.', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(gear.getByText('Shown player offers: 1 for sale in 1 offer · lowest shown offer 21 coins each', { exact: true })).toBeVisible()
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('market-watchlist.png'), fullPage: true })
    await watches.getByRole('button', { name: 'Stop watching Portal Dust', exact: true }).click()
    await expect(watches.getByText('5/6 watched definitions', { exact: true })).toBeVisible()
    await gear.getByRole('link', { name: 'Inspect Scrap Blade sources', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Item details', exact: true }).getByRole('link', { name: 'Get Scrap Blade from Crafting · Scrap Blade', exact: true })).toBeVisible()
    await page.reload()
    await tracking(page)
    await expect(watches.getByText('5/6 watched definitions', { exact: true })).toBeVisible()
    await expect(gear).toBeVisible()
    expect(commands).toEqual([])
    expect(protectedState(await state(page))).toEqual(before)
  } finally { await other.close() }
})

test('tracking isolates accounts and safely removes malformed or retired references across reloads', async ({ page }) => {
  const first = await register(page)
  const commands = watchCommands(page)
  await page.goto('/#inventory/scrap-blade')
  const details = page.getByRole('region', { name: 'Item details', exact: true })
  await details.getByRole('button', { name: 'Wishlist Scrap Blade', exact: true }).click()
  await details.getByRole('button', { name: 'Watch market for Scrap Blade', exact: true }).click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  const second = await register(page)
  await page.goto('/#inventory/fiber-vest')
  await tracking(page)
  const wishlist = page.getByRole('region', { name: 'Equipment wishlist', exact: true })
  const watches = page.getByRole('region', { name: 'Market watchlist', exact: true })
  await expect(wishlist.getByText('0/3 desired definitions', { exact: true })).toBeVisible()
  await expect(watches.getByText('0/6 watched definitions', { exact: true })).toBeVisible()
  await details.getByRole('button', { name: 'Wishlist Fiber Vest', exact: true }).click()
  await details.getByRole('button', { name: 'Watch market for Fiber Vest', exact: true }).click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(first)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in to outpost', exact: true }).click()
  await page.goto('/#inventory')
  await tracking(page)
  await expect(wishlist.getByRole('article', { name: 'Scrap Blade wishlist', exact: true })).toBeVisible()
  await expect(wishlist.getByRole('article', { name: 'Fiber Vest wishlist', exact: true })).toHaveCount(0)
  await expect(watches.getByRole('article', { name: 'Scrap Blade market watch', exact: true })).toBeVisible()
  await page.evaluate(({ first, second }) => {
    const key = `idle-buds:ui:v1:${first}`
    const saved = JSON.parse(localStorage.getItem(key)!)
    saved.equipmentWishes = [null, {}, 'scrap-blade', 'scrap-blade', 'retired-definition']
    saved.marketWatches = ['gear:scrap-blade', 'gear:scrap-blade', null, 'bud:pebbleback', 'item:retired-supply']
    localStorage.setItem(key, JSON.stringify(saved))
    const other = JSON.parse(localStorage.getItem(`idle-buds:ui:v1:${second}`)!)
    if (other.equipmentWishes[0] !== 'fiber-vest' || other.marketWatches[0] !== 'gear:fiber-vest') throw new Error('Other account tracking was overwritten')
  }, { first, second })
  await page.reload()
  await tracking(page)
  await expect(wishlist.getByText('2/3 desired definitions', { exact: true })).toBeVisible()
  await expect(watches.getByText('2/6 watched definitions', { exact: true })).toBeVisible()
  await expect(wishlist.getByRole('article', { name: 'Unavailable equipment wish', exact: true })).toBeVisible()
  await expect(watches.getByRole('article', { name: 'Unavailable market watch', exact: true })).toBeVisible()
  await wishlist.getByRole('button', { name: 'Remove unavailable equipment wish', exact: true }).click()
  await watches.getByRole('button', { name: 'Remove unavailable market watch', exact: true }).click()
  await page.reload()
  await tracking(page)
  await expect(wishlist.getByText('1/3 desired definitions', { exact: true })).toBeVisible()
  await expect(watches.getByText('1/6 watched definitions', { exact: true })).toBeVisible()
  expect(commands).toEqual([])
  await noOverflow(page)
})

test('watches distinguish initial loading and a failed world refresh from empty supply', async ({ page }) => {
  await register(page)
  await page.goto('/#inventory/scrap')
  await page.getByRole('region', { name: 'Item details', exact: true }).getByRole('button', { name: 'Watch market for Scrap', exact: true }).click()
  const commands = watchCommands(page)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/world', async route => { await gate; await route.continue() })
  try {
    await page.reload()
    await tracking(page)
    const watched = page.getByRole('article', { name: 'Scrap market watch', exact: true })
    await expect(watched.getByText('Current market data has not loaded yet.', { exact: true })).toBeVisible()
    await expect(watched.getByText('No matching sell offers in the loaded market snapshot.', { exact: true })).toHaveCount(0)
    release()
    await expect(watched.getByText(/General store: \d+ in stock · 6 coins each/)).toBeVisible()
    await page.unroute('**/api/world')
    await page.route('**/api/world', route => route.abort())
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(watched.getByText('Current market data is unavailable. Previous stock and offers are not shown.', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(watched.locator('[aria-label="Current market supply"]')).toHaveCount(0)
    await expect(watched.getByText(/General store:/)).toHaveCount(0)
    await page.unroute('**/api/world')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(watched.getByText(/General store: \d+ in stock · 6 coins each/)).toBeVisible({ timeout: 15_000 })
    expect(commands).toEqual([])
  } finally { release(); await page.unroute('**/api/world') }
})
