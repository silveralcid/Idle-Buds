import { Pool } from 'pg'
import { expect, test, type Browser, type Page } from '@playwright/test'
import type { GameState, Gear, PlayerView } from '../../src/game/types.ts'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })
const invalid = 'This market definition is unavailable. Clear the definition filter to browse loaded listings.'
const unavailable = 'Current market data is unavailable. Previous matching offers are not shown.'

async function register(page: Page) {
  const name = `focus_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(name)
  await page.getByLabel('Password').fill('Market focus acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return name
}

async function seed(name: string, equipment: Gear[] = []) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const fixture: GameState = progressedFixture(name, Date.now())
  fixture.inventory = { scrap: 40, fiber: 40 }
  fixture.equipment = equipment
  fixture.loadout = {}
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1,foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, name]) }
  finally { await pool.end() }
}

async function post(page: Page, command: WorldCommand) {
  const reply = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command },
  })
  expect(reply.status(), await reply.text()).toBe(200)
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

async function world(page: Page): Promise<WorldView> {
  const reply = await page.request.get('/api/world')
  expect(reply.status(), await reply.text()).toBe(200)
  return reply.json()
}

function withoutTime(value: PlayerView) { return { ...value, lastAt: 0 } }

function observeCommands(page: Page) {
  const sent: { id: string; command: WorldCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}

async function pair(page: Page, browser: Browser) {
  const name = await register(page)
  await seed(name)
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize() })
  try {
    const seller = await context.newPage()
    const sellerName = await register(seller)
    const equipment: Gear[] = [
      { id: `${sellerName}-low-blade`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1, technique: 'Guard', maker: sellerName },
      { id: `${sellerName}-high-blade`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike', maker: sellerName },
      // The instance ID deliberately resembles the desired definition, but the offered definition differs.
      { id: 'scrap-blade', definitionId: 'fiber-vest', slot: 'armor', bonus: 2, technique: 'Guard' },
    ]
    await seed(sellerName, equipment)
    return { name, seller, sellerName, equipment, context }
  } catch (error) { await context.close(); throw error }
}

async function watch(page: Page, id: string, label: string) {
  await page.goto(`/#inventory/${id}`)
  await page.getByRole('region', { name: 'Item details', exact: true }).getByRole('button', { name: `Watch market for ${label}`, exact: true }).click()
}

async function tracking(page: Page) {
  const details = page.locator('details[aria-label="Acquisition tracking"]')
  if (await details.getAttribute('open') === null) await details.locator('summary').first().click()
  return page.getByRole('region', { name: 'Market watchlist', exact: true })
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('watched definitions open exact listings with side filters, same-target return, reload, back and clear without trading', async ({ page, browser }, info) => {
  const { name, seller, sellerName, equipment, context } = await pair(page, browser)
  try {
    await post(seller, { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 3, unitPrice: 9 })
    await post(seller, { type: 'market.order', itemId: 'scrap', quantity: 2, unitPrice: 4 })
    await post(seller, { type: 'market.list', asset: { kind: 'item', itemId: 'fiber' }, quantity: 4, unitPrice: 7 })
    for (const [instanceId, unitPrice] of [[equipment[0].id, 18], [equipment[1].id, 35], [equipment[2].id, 12]] as const) {
      await post(seller, { type: 'market.list', asset: { kind: 'gear', instanceId }, quantity: 1, unitPrice })
    }
    await post(page, { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 5, unitPrice: 8 })
    await post(page, { type: 'market.order', itemId: 'scrap', quantity: 3, unitPrice: 3 })
    const before = withoutTime(await state(page))
    const sent = observeCommands(page)
    await watch(page, 'scrap-blade', 'Scrap Blade')
    await watch(page, 'scrap', 'Scrap')
    const watches = await tracking(page)
    await watches.getByRole('link', { name: 'View Scrap listings', exact: true }).click()
    await expect(page).toHaveURL(/#market\/item:scrap$/)
    const listings = page.getByRole('region', { name: 'Market listings', exact: true })
    const focus = page.getByRole('region', { name: 'Market definition filter', exact: true })
    const sellerScrap = listings.getByRole('article', { name: `Scrap by ${sellerName}`, exact: true })
    const ownScrap = listings.getByRole('article', { name: `Scrap by ${name}`, exact: true })
    await expect(focus.getByRole('heading', { name: 'Listings for Scrap', exact: true })).toBeVisible()
    await expect(focus).toContainText('The loaded market snapshot may not include every offer.')
    await expect(sellerScrap).toHaveCount(2)
    await expect(ownScrap).toHaveCount(2)
    expect((await listings.getByRole('article').getByRole('heading', { level: 3 }).allTextContents()).every(text => text === 'Scrap')).toBe(true)
    await listings.getByRole('combobox', { name: 'Show', exact: true }).selectOption('sell')
    await expect(sellerScrap).toHaveCount(1)
    await expect(sellerScrap).toContainText('3 available · 9 coins each')
    await expect(ownScrap).toContainText('5 available · 8 coins each')
    await listings.getByRole('combobox', { name: 'Show', exact: true }).selectOption('buy')
    await expect(sellerScrap).toHaveCount(1)
    await expect(sellerScrap).toContainText('2 available · 4 coins each')
    await expect(ownScrap).toContainText('3 available · 3 coins each')
    await listings.getByRole('combobox', { name: 'Show', exact: true }).selectOption('mine')
    await expect(listings.getByRole('article')).toHaveCount(2)
    await expect(sellerScrap).toHaveCount(0)
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click()
    await page.getByRole('link', { name: 'View Scrap listings', exact: true }).click()
    await expect(listings.getByRole('combobox', { name: 'Show', exact: true })).toHaveValue('mine')
    await expect(ownScrap).toHaveCount(2)
    await page.getByRole('button', { name: 'Watchlist', exact: true }).click()
    await page.getByRole('link', { name: 'View Scrap Blade listings', exact: true }).click()
    await expect(page).toHaveURL(/#market\/gear:scrap-blade$/)
    await expect(listings.getByRole('combobox', { name: 'Show', exact: true })).toHaveValue('all')
    const blades = listings.getByRole('article', { name: `Scrap Blade by ${sellerName}`, exact: true })
    await expect(blades).toHaveCount(2)
    await expect(blades.filter({ hasText: '+1 Attack · Guard' })).toContainText(`Made by ${sellerName}`)
    await expect(blades.filter({ hasText: '+3 Attack · Strike' })).toContainText('35 coins each')
    await expect(listings.getByRole('article', { name: `Fiber Vest by ${sellerName}`, exact: true })).toHaveCount(0)
    await expect(sellerScrap).toHaveCount(0)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('watched-gear-listings.png'), fullPage: true })
    await page.reload()
    await expect(focus.getByRole('heading', { name: 'Listings for Scrap Blade', exact: true })).toBeVisible()
    await expect(blades).toHaveCount(2)
    await page.goBack()
    await expect(focus.getByRole('heading', { name: 'Listings for Scrap', exact: true })).toBeVisible()
    await expect(listings.getByRole('combobox', { name: 'Show', exact: true })).toHaveValue('all')
    await expect(sellerScrap).toHaveCount(2)
    await focus.getByRole('link', { name: 'Clear definition filter', exact: true }).click()
    await expect(page).toHaveURL(/#market$/)
    await expect(focus).toHaveCount(0)
    await expect(listings.getByRole('article', { name: `Fiber by ${sellerName}`, exact: true })).toBeVisible()
    await expect(listings.getByRole('article', { name: `Fiber Vest by ${sellerName}`, exact: true })).toBeVisible()
    await expect(blades).toHaveCount(2)
    expect(sent).toEqual([])
    expect(withoutTime(await state(page))).toEqual(before)
  } finally { await context.close() }
})

test('invalid and empty definition routes never substitute unrelated offers, while a valid empty filter stays explicit', async ({ page }, info) => {
  const name = await register(page)
  await seed(name)
  await post(page, { type: 'market.list', asset: { kind: 'item', itemId: 'fiber' }, quantity: 3, unitPrice: 2 })
  await page.goto('/#market')
  const listings = page.getByRole('region', { name: 'Market listings', exact: true })
  await expect(listings.getByRole('article', { name: `Fiber by ${name}`, exact: true })).toBeVisible()
  const sent = observeCommands(page)
  const before = withoutTime(await state(page))
  for (const target of ['', 'item:retired-supply', 'gear:retired-gear', 'gear:focus-high-blade', 'bud:pebbleback', 'item:constructor', 'item:scrap/extra']) {
    await page.evaluate(value => { location.hash = `market/${value}` }, target)
    await expect(listings.getByText(invalid, { exact: true })).toBeVisible()
    await expect(listings.getByRole('article')).toHaveCount(0)
  }
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('invalid-market-focus.png'), fullPage: true })
  await page.evaluate(() => { location.hash = 'market/item:quartz' })
  await expect(listings.getByRole('heading', { name: 'Listings for Quartz', exact: true })).toBeVisible()
  await listings.getByRole('combobox', { name: 'Show', exact: true }).selectOption('mine')
  await expect(listings.getByText('No Quartz listings match this filter in the loaded market snapshot.', { exact: true })).toBeVisible()
  await expect(listings.getByText(invalid, { exact: true })).toHaveCount(0)
  await listings.getByRole('link', { name: 'Clear definition filter', exact: true }).click()
  await expect(listings.getByRole('combobox', { name: 'Show', exact: true })).toHaveValue('all')
  await expect(listings.getByRole('article', { name: `Fiber by ${name}`, exact: true })).toBeVisible()
  expect(sent).toEqual([])
  expect(withoutTime(await state(page))).toEqual(before)
})

test('a failed world refresh hides previous focused offers and ordinary recovery restores the same target', async ({ page, browser }, info) => {
  const { seller, sellerName, context } = await pair(page, browser)
  try {
    await post(seller, { type: 'market.list', asset: { kind: 'item', itemId: 'scrap' }, quantity: 3, unitPrice: 9 })
    await page.goto('/#market/item:scrap')
    const listings = page.getByRole('region', { name: 'Market listings', exact: true })
    const offer = listings.getByRole('article', { name: `Scrap by ${sellerName}`, exact: true })
    await expect(offer).toBeVisible()
    const sent = observeCommands(page)
    const before = withoutTime(await state(page))
    await page.route('**/api/world', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"Controlled refresh failure"}' }))
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(listings.getByText(unavailable, { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(listings.getByRole('article')).toHaveCount(0)
    await expect(listings.getByRole('heading', { name: 'Listings for Scrap', exact: true })).toBeVisible()
    await expect(listings.getByText('No Scrap listings match this filter in the loaded market snapshot.', { exact: true })).toHaveCount(0)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('unavailable-market-focus.png'), fullPage: true })
    await page.unroute('**/api/world')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(offer).toBeVisible({ timeout: 15_000 })
    await expect(listings.getByText(unavailable, { exact: true })).toHaveCount(0)
    await expect(page).toHaveURL(/#market\/item:scrap$/)
    expect(sent).toEqual([])
    expect(withoutTime(await state(page))).toEqual(before)
  } finally { await page.unroute('**/api/world'); await context.close() }
})

test('live cancellation removes a match and explicit purchase retains the exact offered roll and authoritative race refusal', async ({ page, browser }, info) => {
  const { seller, sellerName, equipment, context } = await pair(page, browser)
  try {
    for (const [instanceId, unitPrice] of [[equipment[0].id, 18], [equipment[1].id, 35]] as const) {
      await post(seller, { type: 'market.list', asset: { kind: 'gear', instanceId }, quantity: 1, unitPrice })
    }
    await page.goto('/#market/gear:scrap-blade')
    const listings = page.getByRole('region', { name: 'Market listings', exact: true })
    const blades = listings.getByRole('article', { name: `Scrap Blade by ${sellerName}`, exact: true })
    await expect(blades).toHaveCount(2)
    const snapshot = await world(seller)
    const low = snapshot.listings.find(entry => entry.owner === sellerName && entry.asset.kind === 'gear' && entry.asset.instanceId === equipment[0].id)!
    const high = snapshot.listings.find(entry => entry.owner === sellerName && entry.asset.kind === 'gear' && entry.asset.instanceId === equipment[1].id)!
    expect(low).toBeDefined()
    expect(high).toBeDefined()
    const before = withoutTime(await state(page))
    const sent = observeCommands(page)
    await post(seller, { type: 'market.cancel', listingId: low.id })
    await expect(blades.filter({ hasText: '+1 Attack · Guard' })).toHaveCount(0, { timeout: 15_000 })
    await expect(blades.filter({ hasText: '+3 Attack · Strike' })).toBeVisible()
    expect(sent).toEqual([])
    const reply = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/command')
    await blades.filter({ hasText: '+3 Attack · Strike' }).getByRole('button', { name: 'Buy', exact: true }).click()
    const purchase = await reply
    expect(purchase.status()).toBe(200)
    expect(sent).toHaveLength(1)
    expect(sent[0].id).toMatch(/^[0-9a-f-]{36}$/i)
    expect(sent[0].command).toEqual({ type: 'market.fill', listingId: high.id, quantity: 1 })
    const bought = (await purchase.json()).state as PlayerView
    expect(withoutTime(bought)).toEqual({ ...before, coins: before.coins - 35, equipment: [equipment[1]] })
    await expect(blades).toHaveCount(0)

    // Repost the low roll, then cancel only after the browser submits that exact listing ID.
    await post(seller, { type: 'market.list', asset: { kind: 'gear', instanceId: equipment[0].id }, quantity: 1, unitPrice: 18 })
    await expect(blades.filter({ hasText: '+1 Attack · Guard' })).toBeVisible({ timeout: 15_000 })
    const repost = (await world(seller)).listings.find(entry => entry.owner === sellerName && entry.asset.kind === 'gear' && entry.asset.instanceId === equipment[0].id)!
    const beforeRefusal = withoutTime(await state(page))
    await page.route('**/api/command', async route => {
      await post(seller, { type: 'market.cancel', listingId: repost.id })
      await route.continue()
    }, { times: 1 })
    const refusalReply = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/command')
    await blades.filter({ hasText: '+1 Attack · Guard' }).getByRole('button', { name: 'Buy', exact: true }).click()
    const refusal = await refusalReply
    expect(refusal.status()).toBe(404)
    expect((await refusal.json()).message).toBe('This listing is no longer open.')
    await expect(page.getByText('This listing is no longer open.', { exact: true })).toBeVisible()
    expect(sent).toHaveLength(2)
    expect(sent[1].command).toEqual({ type: 'market.fill', listingId: repost.id, quantity: 1 })
    expect(sent[1].id).not.toBe(sent[0].id)
    expect(withoutTime(await state(page))).toEqual(beforeRefusal)
    await expect(blades).toHaveCount(0, { timeout: 15_000 })
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath('market-focus-authoritative-refusal.png'), fullPage: true })
  } finally { await page.unroute('**/api/command'); await context.close() }
})
