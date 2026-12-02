import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function account(page: Page) {
  const username = `materials_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Material planning 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username]) }
  finally { await pool.end() }
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }

test('finite production planning shares stock, refreshes inventory, explains alternative sources and never issues commands', async ({ page }, info) => {
  const username = await account(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = { 'portal-compound': 1, greens: 2, 'portal-dust': 1 }
  await seed(username, fixture)
  await page.goto('/#synthesis/brood-tonic')
  await page.reload()
  const details = page.getByRole('region', { name: 'Brood Tonic details', exact: true })
  await expect(details).toBeVisible()
  const commands: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/api/command')) commands.push(request.url()) })
  await details.getByRole('spinbutton', { name: 'Quantity' }).fill('2')
  await details.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const preview = details.getByRole('region', { name: 'Material dependency preview' })
  await expect(preview).toContainText('2 cycles → 2 Brood Tonic')
  const greens = preview.getByRole('article', { name: 'Greens material', exact: true })
  await expect(greens).toContainText('Needed 5 · Owned 2 · Use from stock 2 · Missing 3')
  const compound = preview.getByRole('article', { name: 'Portal Compound material', exact: true })
  await compound.getByLabel('Recipe for Portal Compound').selectOption('other-source')
  await expect(greens).toContainText('Needed 4 · Owned 2 · Use from stock 2 · Missing 2')
  await expect(compound).toContainText('Acquire elsewhere: 1')
  await compound.getByLabel('Recipe for Portal Compound').selectOption('portal-compound')
  await compound.locator('summary').filter({ hasText: 'Sources for Portal Compound' }).click()
  await expect(compound.getByRole('link', { name: /Bramble Warden · First clear \(one time\)/ })).toBeVisible()
  await expect(compound).toContainText('Player-dependent supply')

  fixture.inventory.greens = 5
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(greens).toContainText('Needed 5 · Owned 5 · Use from stock 5 · Missing 0', { timeout: 15_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await preview.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('finite-materials.png') })
  await greens.locator('summary').filter({ hasText: 'Sources for Greens' }).click()
  await greens.getByRole('link', { name: /Farming · Sun Gardens/ }).click()
  await expect(page.getByRole('heading', { name: 'Farming', level: 1 })).toBeVisible()
  expect(commands).toEqual([])
  const after = await state(page)
  expect(after.activities).toEqual({})
  expect(after.inventory).toEqual(fixture.inventory)
  expect(after.pendingRewards).toEqual(fixture.pendingRewards)
})

test('locked recipe and saved finite or continuous orders can be inspected without production changes', async ({ page }, info) => {
  const username = await account(page)
  await page.goto('/#crafting/tide-resonator')
  const locked = page.getByRole('region', { name: 'Tide Resonator details', exact: true })
  await page.getByRole('button', { name: 'Select Tide Resonator', exact: true }).click()
  await locked.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(locked.getByRole('region', { name: 'Material dependency preview' })).toContainText('Crafting Lv 25 · Not met')
  await expect(locked).toContainText('Win a Hollowtide patrol · Not met')
  await expect(locked.getByRole('button', { name: 'Make Tide Resonator', exact: true })).toBeDisabled()

  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 2 }
  fixture.productionPlans = [{ name: 'Finite and continuous', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: null }] }]
  await seed(username, fixture)
  await page.reload()
  const commands: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/api/command')) commands.push(request.url()) })
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await slot.locator('summary').filter({ hasText: /^Plan materials$/ }).nth(0).click()
  await expect(slot.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 2 · Use from stock 2 · Missing 4')
  await slot.locator('summary').filter({ hasText: /^Plan materials$/ }).nth(1).click()
  await expect(slot).toContainText('Continuous work has no finite total material requirement')
  expect(commands).toEqual([])
  expect((await state(page)).productionPlans).toEqual(fixture.productionPlans)
  expect((await state(page)).activities).toEqual({})
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await slot.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('saved-materials.png') })
})
