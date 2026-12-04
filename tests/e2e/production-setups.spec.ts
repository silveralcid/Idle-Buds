import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import { productionSetupApplySnapshot } from '../../src/game/production-setups.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `setup_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production setups 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username]) }
  finally { await pool.end() }
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function crafting(page: Page) {
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('players save selected work, rename, reload, inspect mappings, confirm and delete without changing individual plans', async ({ page }, info) => {
  const username = await register(page)
  await crafting(page)
  const setups = page.getByRole('region', { name: 'Production setups', exact: true })
  const slot = setups.getByRole('article', { name: 'Production setup 1', exact: true })
  await expect(slot.getByRole('button', { name: 'Save selected work' })).toBeDisabled()
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  const worker = fixture.buds[0].id, unrelated = fixture.buds[1].id
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: unrelated, order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: unrelated }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'saveProductionPlan', slot: 0, name: 'Individual' }, fixture.lastAt).state
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
  const commands: { command: { type: string; workerIds?: string[]; expected?: string } }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') commands.push(request.postDataJSON())
  })
  await setups.locator('summary').filter({ hasText: /^Choose workers to save/ }).click()
  await setups.getByRole('checkbox', { name: /^Tender/ }).check()
  await setups.getByRole('checkbox', { name: /^Pebbleback/ }).check()
  await slot.getByRole('button', { name: 'Save selected work' }).click()
  await page.getByRole('dialog').getByLabel('Setup name').fill('Supplies')
  await page.getByRole('dialog').getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(slot.getByRole('heading', { name: 'Supplies', exact: true })).toBeVisible()
  await expect(slot).toContainText('Capture Kit · 2 cycles')
  await expect(slot).toContainText('Capture Kit · 3 cycles')
  await expect(slot).toContainText('Maker signature')
  expect((await state(page)).productionSetups![0]!.workers.map(entry => entry.workerId)).toEqual(['tender', worker])
  await slot.getByRole('button', { name: 'Rename setup' }).click()
  await page.getByRole('dialog').getByLabel('Setup name').fill('Supply team')
  await page.getByRole('dialog').getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(slot.getByRole('button', { name: 'Rename setup' })).toBeFocused()
  await page.reload()
  await crafting(page)
  await expect(slot.getByRole('heading', { name: 'Supply team', exact: true })).toBeVisible()
  await slot.locator('summary').filter({ hasText: /^Plan materials$/ }).first().click()
  await expect(slot.getByRole('region', { name: 'Material dependency preview' })).toContainText('2 cycles → 2 Capture Kit')
  await expect(slot.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 0 · Use from stock 0 · Missing 6')
  const before = await state(page)
  expect(commands.map(entry => entry.command.type)).toEqual(['saveProductionSetup', 'renameProductionSetup'])
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Apply setup: Supply team', exact: true })
  await expect(dialog).toContainText('Every selected entry must be valid before any work is replaced.')
  await dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(unrelated)
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog).toContainText('Worker 2: This Bud lacks the required work aptitude.')
  await expect(dialog.getByRole('button', { name: 'Confirm setup application' })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(fixture.buds[4].id)
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog).toContainText('Another Bud outside this setup is assigned to this skill.')
  await dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(worker)
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog).toContainText('Will wait: Missing required inputs.')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(commands).toHaveLength(2)
  const cancelled = await state(page)
  expect(cancelled.activities).toEqual(before.activities)
  expect(cancelled.inventory).toEqual(before.inventory)
  expect(cancelled.productionPlans).toEqual(before.productionPlans)
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm setup application' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const applied = await state(page)
  expect(commands[2].command).toEqual({ type: 'applyProductionSetup', slot: 0, workerIds: ['tender', worker], expected: productionSetupApplySnapshot(cancelled, 0, ['tender', worker]) })
  expect(applied.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 2 }, status: 'blocked' })
  expect(applied.activities[worker]).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, status: 'blocked' })
  expect(applied.activities[unrelated]).toEqual(before.activities[unrelated])
  expect(applied.productionPlans).toEqual(before.productionPlans)
  await noOverflow(page)
  await setups.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('production-setups.png') })
  await slot.getByRole('button', { name: 'Delete setup', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm setup deletion' }).click()
  await expect(slot.getByRole('heading', { name: 'Setup slot 1 · Empty', exact: true })).toBeVisible()
  const deleted = await state(page)
  expect(deleted.activities).toEqual(applied.activities)
  expect(deleted.productionPlans).toEqual(fixture.productionPlans)
})

test('an invalid later order prevents all replacement, while valid application preserves pending completed output', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.discoveries = []
  fixture.productionSetups = [{ name: 'Blueprint team', workers: [
    { workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 6 }] },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] },
  ] }]
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 10 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  for (let index = 0; index < inventoryCapacity(fixture); index++) fixture.equipment.push({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  fixture.pendingRewards = { tender: { items: { fiber: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
  const before = await state(page)
  const commands: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') commands.push(request.postData()!) })
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Apply setup: Blueprint team', exact: true })
  await expect(dialog).toContainText('Worker 2: Discover this recipe before crafting it.')
  await expect(dialog).toContainText('Replaces Fiber and 0 queued orders for Tender. Unfinished cycle progress is discarded.')
  await expect(dialog.getByRole('button', { name: 'Confirm setup application' })).toBeDisabled()
  expect(commands).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  fixture.discoveries = ['tide-resonator']
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(dialog.getByRole('button', { name: 'Confirm setup application' })).toBeEnabled()
  await expect(dialog.getByText('Will wait: Inventory full. Completed output is waiting.', { exact: true })).toHaveCount(2)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('production-setup-confirmation.png') })
  await dialog.getByRole('button', { name: 'Confirm setup application' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const applied = await state(page)
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(applied.equipment).toEqual(before.equipment)
  expect(applied.activities.tender).toMatchObject({ order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 }, status: 'blocked' })
  expect(applied.activities[fixture.buds[0].id]).toMatchObject({ status: 'blocked', queue: [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }] })
  expect(commands).toHaveLength(1)
})

test('an unavailable saved worker requires explicit remapping and cannot fall back to another worker', async ({ page }) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.productionSetups = [{ name: 'Missing worker', workers: [
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] },
    { workerId: 'released-worker', orders: [{ kind: 'craft', recipeId: 'scrap-blade', count: 1 }] },
  ] }]
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await expect(slot).toContainText('Unavailable worker · released-worker')
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const choice = dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true })
  await expect(choice).toHaveValue('released-worker')
  await expect(dialog).toContainText('This Bud is unavailable.')
  await expect(dialog.getByRole('button', { name: 'Confirm setup application' })).toBeDisabled()
  expect((await state(page)).activities).toEqual({})
  await choice.selectOption('tender')
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog).toContainText('Each setup entry needs a different worker.')
  await choice.selectOption(fixture.buds[4].id)
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm setup application' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Confirm setup application' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const applied = await state(page)
  expect(Object.keys(applied.activities).sort()).toEqual(['tender', fixture.buds[4].id].sort())
  expect(applied.activities[fixture.buds[4].id].order).toEqual({ kind: 'craft', recipeId: 'scrap-blade', count: 1 })
  expect(applied.productionSetups![0]!.workers[1].workerId).toBe('released-worker')
  await noOverflow(page)
})
