import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionOrder, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `reuse_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Reusable production plans 2026!')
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
async function load(page: Page, username: string, fixture: GameState) {
  await seed(username, fixture)
  await page.goto('/#crafting')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}
async function post(page: Page, command: GameCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}
function entry(dialog: Locator, index: number) { return dialog.getByRole('article', { name: `Draft setup entry ${index}`, exact: true }) }
function order(worker: Locator, index: number) { return worker.getByRole('article', { name: `Order ${index}`, exact: true }) }
async function openPlanPicker(worker: Locator) {
  const summary = worker.locator('summary').filter({ hasText: /^Copy a saved plan$/ })
  if (await summary.locator('..').getAttribute('open') === null) await summary.click()
}
async function selectPlan(worker: Locator, index: number, slot: number) {
  await openPlanPicker(worker)
  await worker.getByRole('combobox', { name: `Saved plan for entry ${index}`, exact: true }).selectOption(String(slot))
}
async function copyPlan(worker: Locator, index: number, slot: number) {
  await selectPlan(worker, index, slot)
  await worker.getByRole('button', { name: 'Copy plan orders', exact: true }).click()
  await expect(worker.getByRole('status')).toContainText('Plan orders copied')
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function pausedFixture(username: string) {
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 9 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, fixture.lastAt + 500).state
  return fixture
}

test('copies distinct plans into chosen entries, edits independently, and saves before separately replacing live work', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  const sourceOrders: ProductionOrder[] = [
    { kind: 'craft', recipeId: 'capture-kit', count: 2 },
    { kind: 'craft', recipeId: 'scrap-blade', count: 3, markMaker: true },
    { kind: 'craft', recipeId: 'bolt-slinger', count: 4 },
    { kind: 'craft', recipeId: 'portal-tuner', count: 5, markMaker: false },
    { kind: 'craft', recipeId: 'fiber-vest', count: 6 },
    { kind: 'craft', recipeId: 'capture-kit', count: 7 },
  ]
  fixture.productionPlans = [{ name: 'Six finite crafts', orders: sourceOrders }, { name: 'Continuous salvage', orders: [{ kind: 'gather', nodeId: 'earth-scrap' }] }]
  fixture.productionSetups = [{ name: 'Tomorrow team', workers: [
    { workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 1 }] },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }] },
    { workerId: fixture.buds[5].id, orders: [{ kind: 'craft', recipeId: 'trail-stew', count: 2 }] },
  ] }]
  fixture.equipment = Array.from({ length: inventoryCapacity(fixture) }, (_, index) => ({ id: `reuse-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  fixture.pendingRewards = { tender: { items: { scrap: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const first = entry(dialog, 1), second = entry(dialog, 2), third = entry(dialog, 3)
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption('tender')
  await second.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(fixture.buds[0].id)
  await selectPlan(first, 1, 0)
  const preview = first.getByRole('region', { name: 'Saved plan preview for entry 1', exact: true })
  await expect(preview).toContainText('Capture Kit · 2 cycles')
  await expect(preview).toContainText('Scrap Blade · 3 cycles · Maker signature')
  await first.getByRole('button', { name: 'Copy plan orders', exact: true }).click()
  await copyPlan(second, 2, 1)
  await expect(first.getByRole('article', { name: /^Order \d+$/ })).toHaveCount(6)
  await expect(first.getByRole('button', { name: 'Add order', exact: true })).toBeDisabled()
  for (const [index, savedOrder] of sourceOrders.entries()) {
    expect(savedOrder.kind).toBe('craft')
    await expect(order(first, index + 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue(`craft:${savedOrder.kind === 'craft' ? savedOrder.recipeId : ''}`)
    await expect(order(first, index + 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue(String(savedOrder.count))
  }
  await expect(order(first, 2).getByLabel('Maker signature', { exact: true })).toBeChecked()
  await expect(order(first, 4).getByLabel('Maker signature', { exact: true })).not.toBeChecked()
  await expect(order(second, 1).getByRole('combobox', { name: 'Repetition', exact: true })).toHaveValue('continuous')
  await expect(second.getByRole('button', { name: 'Add order', exact: true })).toBeDisabled()
  await expect(third.getByRole('combobox', { name: 'Worker for entry 3', exact: true })).toHaveValue(fixture.buds[5].id)
  await expect(order(third, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('2')
  await order(first, 1).locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(order(first, 1).getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 0 · Use from stock 0 · Missing 6')
  await first.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await expect(first.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Capture Kit')
  await expect(dialog.getByRole('region', { name: 'Application preview', exact: true })).toContainText('All mapped entries can apply together.')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('copied-setup-plan-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.productionSetups).toEqual(before.productionSetups)
  expect(canceled.productionPlans).toEqual(before.productionPlans)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)

  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  await copyPlan(first, 1, 0)
  await copyPlan(second, 2, 1)
  await order(first, 2).getByRole('button', { name: 'Move up', exact: true }).click()
  await order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('8')
  await expect(order(first, 1).getByLabel('Maker signature', { exact: true })).toBeChecked()
  await expect(dialog.getByLabel('Setup name', { exact: true })).toHaveValue('Tomorrow team')
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const expectedOrders: ProductionOrder[] = [
    { kind: 'craft', recipeId: 'scrap-blade', count: 8, markMaker: true },
    { kind: 'craft', recipeId: 'capture-kit', count: 2 },
    { kind: 'craft', recipeId: 'bolt-slinger', count: 4 },
    { kind: 'craft', recipeId: 'portal-tuner', count: 5, markMaker: false },
    { kind: 'craft', recipeId: 'fiber-vest', count: 6 },
    { kind: 'craft', recipeId: 'capture-kit', count: 7 },
  ]
  const saved = await state(page)
  expect(saved.productionSetups).toEqual([{ name: 'Tomorrow team', workers: [
    { workerId: 'tender', orders: expectedOrders },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'gather', nodeId: 'earth-scrap' }] },
    { workerId: fixture.buds[5].id, orders: [{ kind: 'craft', recipeId: 'trail-stew', count: 2 }] },
  ] }])
  expect(saved.productionPlans).toEqual(before.productionPlans)
  expect(saved.activities).toEqual(before.activities)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  expect(saved.inventory).toEqual(before.inventory)
  expect(saved.equipment).toEqual(before.equipment)
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup'])
  await page.reload()
  await expect(slot).toContainText('Scrap Blade · 8 cycles · Maker signature')
  await expect(slot).toContainText('Scrap · Continuously')
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  const apply = page.getByRole('dialog', { name: 'Apply setup: Tomorrow team', exact: true })
  await expect(apply).toContainText('Unfinished cycle progress is discarded.')
  expect((await state(page)).activities).toEqual(before.activities)
  await apply.getByRole('button', { name: 'Confirm setup application', exact: true }).click()
  await expect(apply).toHaveCount(0)
  const applied = await state(page)
  expect(applied.activities.tender).toMatchObject({ order: expectedOrders[0], queue: expectedOrders.slice(1), status: 'blocked' })
  expect(applied.activities[fixture.buds[0].id].order).toEqual({ kind: 'gather', nodeId: 'earth-scrap' })
  expect(applied.activities[fixture.buds[5].id].order).toEqual({ kind: 'craft', recipeId: 'trail-stew', count: 2 })
  expect(applied.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(applied.productionPlans).toEqual(before.productionPlans)
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(applied.inventory).toEqual(before.inventory)
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup', 'applyProductionSetup'])
})

test('source changes require an explicit refresh before copying and cannot rewrite copied or conflicted drafts', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  fixture.productionPlans = [{ name: 'Original source', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] }]
  fixture.productionSetups = [{ name: 'Original setup', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 4 }] }] }]
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const first = entry(dialog, 1)
  await dialog.getByLabel('Setup name', { exact: true }).fill('My copied draft')
  await selectPlan(first, 1, 0)
  const preview = first.getByRole('region', { name: 'Saved plan preview for entry 1', exact: true })
  await expect(preview).toContainText('Capture Kit · 2 cycles')
  const replacement: ProductionPlan = { name: 'Updated source', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 7 }] }
  // A second writer uses real authenticated commands; the local draft still sends none.
  await post(page, { type: 'authorProductionPlan', slot: 0, plan: replacement, expected: JSON.stringify(before.productionPlans![0]) })
  await expect(first.getByRole('alert')).toContainText('changed', { timeout: 15_000 })
  await expect(first.getByRole('button', { name: 'Copy plan orders', exact: true })).toBeDisabled()
  await expect(preview).toContainText('Capture Kit · 2 cycles')
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('4')
  await first.getByRole('button', { name: 'Refresh saved plan', exact: true }).click()
  await expect(preview).toContainText('Capture Kit · 7 cycles')
  await first.getByRole('button', { name: 'Copy plan orders', exact: true }).click()
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('7')
  const later: ProductionPlan = { name: 'Later source', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 9 }] }
  await post(page, { type: 'authorProductionPlan', slot: 0, plan: later, expected: JSON.stringify(replacement) })
  const source = first.getByRole('combobox', { name: 'Saved plan for entry 1', exact: true })
  await expect(source.locator('option[value="0"]')).toContainText('Later source', { timeout: 15_000 })
  await expect(source).toHaveValue('')
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('7')
  await post(page, { type: 'clearProductionPlan', slot: 0, expected: JSON.stringify({ type: 'clearProductionPlan', slot: 0, source: later }) })
  await expect(source.locator('option[value="0"]')).toContainText('Empty', { timeout: 15_000 })
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('7')
  await expect(dialog.getByLabel('Setup name', { exact: true })).toHaveValue('My copied draft')
  const competing: ProductionSetup = { name: 'Other session setup', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'glass-quartz', count: 3 }] }] }
  await post(page, { type: 'authorProductionSetup', slot: 0, setup: competing, expected: JSON.stringify(before.productionSetups![0]) })
  await expect(dialog.getByRole('alert')).toContainText('saved setup changed since the editor opened', { timeout: 15_000 })
  await expect(dialog.getByRole('button', { name: 'Save setup', exact: true })).toBeDisabled()
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('7')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('copied-plan-slot-conflict.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.productionSetups).toEqual([competing])
  expect(after.productionPlans).toBeUndefined()
  expect(after.activities).toEqual(before.activities)
  expect(after.pendingRewards).toEqual(before.pendingRewards)
})

test('retired, malformed, mixed continuous and empty source slots cannot replace a draft entry', async ({ page }) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  fixture.productionPlans = [
    { name: 'Retired recipe', orders: [{ kind: 'craft', recipeId: 'retired-recipe', count: 2 }] },
    { name: 'Invalid quantity', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 0 }] },
    { name: 'Legacy continuous queue', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'gather', nodeId: 'earth-scrap' }] },
  ]
  fixture.productionSetups = [{ name: 'Keep this draft', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 4 }] }] }]
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  await page.getByRole('article', { name: 'Production setup 1', exact: true }).getByRole('button', { name: 'Edit setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const first = entry(dialog, 1)
  for (const slot of [0, 1, 2]) {
    await selectPlan(first, 1, slot)
    await expect(first.getByRole('region', { name: 'Saved plan preview for entry 1', exact: true })).toContainText('Cannot copy:')
    await expect(first.getByRole('button', { name: 'Copy plan orders', exact: true })).toBeDisabled()
    await expect(order(first, 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('gather:earth-fiber')
    await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('4')
  }
  await selectPlan(first, 1, 0)
  await post(page, { type: 'clearProductionPlan', slot: 2, expected: JSON.stringify({ type: 'clearProductionPlan', slot: 2, source: before.productionPlans![2] }) })
  await expect(first.getByRole('combobox', { name: 'Saved plan for entry 1', exact: true }).locator('option[value="2"]')).toContainText('Empty', { timeout: 15_000 })
  await selectPlan(first, 1, 2)
  await expect(first.getByRole('region', { name: 'Saved plan preview for entry 1', exact: true })).toContainText('Cannot copy:')
  await expect(first.getByRole('button', { name: 'Copy plan orders', exact: true })).toBeDisabled()
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('4')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.productionSetups).toEqual(before.productionSetups)
  expect(after.productionPlans).toEqual(before.productionPlans!.slice(0, 2))
  expect(after.activities).toEqual(before.activities)
  expect(after.pendingRewards).toEqual(before.pendingRewards)
  await noOverflow(page)
})

test('known locked orders copy and save for an explicitly mapped worker while application remains gated', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  // Production progression opens Hollowtide, but this account has not won its patrol
  // and therefore has not earned the Tide Resonator discovery.
  fixture.stats.zoneWins.hollowtide = 0
  fixture.stats.wins = 20
  fixture.discoveries = []
  fixture.productionPlans = [{ name: 'Future resonance', orders: [{ kind: 'craft', recipeId: 'tide-resonator', count: 2, markMaker: true }] }]
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await slot.getByRole('button', { name: 'Create setup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Create production setup', exact: true })
  await dialog.getByLabel('Setup name', { exact: true }).fill('Future explicit team')
  const first = entry(dialog, 1)
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption(fixture.buds[0].id)
  await dialog.getByRole('button', { name: 'Add worker', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add worker', exact: true }).click()
  await selectPlan(entry(dialog, 2), 2, 0)
  await expect(entry(dialog, 2).getByRole('region', { name: 'Saved plan preview for entry 2', exact: true })).toContainText('Tide Resonator · 2 cycles · Maker signature')
  await entry(dialog, 2).getByRole('button', { name: 'Remove worker', exact: true }).click()
  const shifted = entry(dialog, 2)
  await openPlanPicker(shifted)
  await expect(shifted.getByRole('combobox', { name: 'Saved plan for entry 2', exact: true })).toHaveValue('')
  await expect(order(shifted, 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('gather:earth-scrap')
  await expect(order(shifted, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('1')
  await shifted.getByRole('button', { name: 'Remove worker', exact: true }).click()
  await selectPlan(first, 1, 0)
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption('tender')
  await openPlanPicker(first)
  await expect(first.getByRole('combobox', { name: 'Saved plan for entry 1', exact: true })).toHaveValue('')
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption(fixture.buds[0].id)
  await copyPlan(first, 1, 0)
  await expect(first.getByRole('combobox', { name: 'Worker for entry 1', exact: true })).toHaveValue(fixture.buds[0].id)
  await expect(order(first, 1).getByLabel('Maker signature', { exact: true })).toBeChecked()
  await order(first, 1).locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = order(first, 1).getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(materials).toContainText('Crafting Lv 25 · Met')
  await expect(materials).toContainText('Win a Hollowtide patrol · Not met')
  await expect(dialog.getByRole('region', { name: 'Application preview', exact: true })).toContainText('Discover this recipe before crafting it.')
  await expect(dialog.getByRole('button', { name: 'Save setup', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const saved = await state(page)
  expect(saved.productionSetups).toEqual([{ name: 'Future explicit team', workers: [{ workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'tide-resonator', count: 2, markMaker: true }] }] }])
  expect(saved.productionPlans).toEqual(before.productionPlans)
  expect(saved.activities).toEqual(before.activities)
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  const apply = page.getByRole('dialog', { name: 'Apply setup: Future explicit team', exact: true })
  await expect(apply).toContainText('Discover this recipe before crafting it.')
  await expect(apply.getByRole('button', { name: 'Confirm setup application', exact: true })).toBeDisabled()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('copied-locked-plan.png') })
  await apply.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup'])
  expect((await state(page)).activities).toEqual(before.activities)
})
