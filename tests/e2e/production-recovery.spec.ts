import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import { inventoryCapacity } from '../../src/game/progression.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

async function account(page: Page) {
  const username = `recovery_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production recovery 2026!')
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
function watchCommands(page: Page) {
  const sent: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/api/command')) sent.push(request.url()) })
  return sent
}

test('Active work explains exact next-cycle shortages and remaining materials without commands', async ({ page }, info) => {
  const username = await account(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 1 }
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'tide-resonator', count: 1 } }, fixture.lastAt).state
  fixture.discoveries = []
  fixture.activities.tender.remainingCount = 2
  await seed(username, fixture)
  await page.reload()
  const sent = watchCommands(page)
  await page.getByRole('button', { name: 'Active work', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Active work', exact: true })
  await dialog.locator('summary').filter({ hasText: /^Requirements and recovery for Tender$/ }).click()
  const recovery = dialog.getByRole('region', { name: 'Tender production recovery', exact: true })
  await expect(recovery).toContainText('Scrap: need 3 · own 1 · missing 2')
  await expect(recovery).toContainText('Material and storage blocks resume automatically')
  const current = recovery.getByRole('article', { name: 'Current Capture Kit recovery', exact: true })
  await current.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(current.getByRole('region', { name: 'Material dependency preview' })).toContainText('2 cycles → 2 Capture Kit')
  await expect(recovery.getByRole('article', { name: 'Queued 1 Tide Resonator recovery', exact: true })).toContainText('Missing prerequisites: Win a Hollowtide patrol')
  fixture.inventory.scrap = 2
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(current).toContainText('Scrap: need 3 · own 2 · missing 1', { timeout: 15_000 })
  await expect(current.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 2 · Use from stock 2 · Missing 4')
  await current.locator('summary').filter({ hasText: /^Sources for Scrap$/ }).first().click()
  await expect(current.getByRole('link', { name: /Get Scrap from Mining/ }).first()).toBeVisible()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(fixture.activities)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('shortage-recovery.png') })
  await current.getByRole('link', { name: /Get Scrap from Mining/ }).first().click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Mining', level: 1 })).toBeVisible()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(fixture.activities)
})

test('waiting output is visible without an assignment, remains preserved and links to storage recovery', async ({ page }, info) => {
  const username = await account(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.equipment = Array.from({ length: inventoryCapacity(fixture) }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1, technique: 'Strike' as const }))
  fixture.pendingRewards.Crafting = { items: { 'capture-kit': 2 }, gear: [] }
  await seed(username, fixture)
  await page.reload()
  const sent = watchCommands(page)
  await page.getByRole('button', { name: 'Active work', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Active work', exact: true })
  const pending = dialog.getByRole('region', { name: 'Pending production output', exact: true })
  await expect(pending).toContainText('Completed output waiting for space')
  await expect(pending).toContainText('Crafting output')
  await expect(pending).toContainText('Capture Kit')
  expect((await state(page)).activities).toEqual({})
  expect((await state(page)).pendingRewards).toEqual(fixture.pendingRewards)
  expect(sent).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('pending-without-worker.png') })
  await pending.getByRole('link', { name: 'Manage inventory space' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible()
  expect((await state(page)).pendingRewards).toEqual(fixture.pendingRewards)
  expect(sent).toEqual([])
})
