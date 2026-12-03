import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `batchplan_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Fixed batch plans 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function pausedFixture(username: string) {
  let fixture = progressedFixture(username, Date.now() - 2_000)
  fixture.formation = []
  fixture.inventory = { scrap: 60, 'capture-kit': 2 }
  fixture.upgrades.tool = 0
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, fixture.lastAt + 500).state
  fixture.productionPlans = [
    { name: 'Keep salvage', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 4 }] },
    { name: 'Old stock plan', orders: [{ kind: 'craft', recipeId: 'trail-stew', count: 2 }] },
    { name: 'Keep fiber', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 7 }] },
  ]
  // Pending items have no existing inventory stack. Full storage keeps earned output
  // pending during ordinary reconciliation, so save preservation is observable.
  fixture.equipment = Array.from({ length: inventoryCapacity(fixture) - 2 }, (_, index) => ({
    id: `batch-plan-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
  }))
  fixture.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  return fixture
}

async function load(page: Page, username: string, fixture: GameState, recipe = 'Capture Kit') {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: `Select ${recipe}`, exact: true }).click()
}

async function readState(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }

function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}

async function post(page: Page, command: GameCommand | WorldCommand) {
  const response = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}

async function open(page: Page, desired: number, recipe = 'Capture Kit') {
  await page.getByRole('button', { name: 'Replenish stock', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `Replenish ${recipe}`, exact: true })
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill(String(desired))
  return dialog
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('saves exactly three fixed cycles before application while inspection, back and cancel preserve all work', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  await load(page, username, fixture)
  const before = await readState(page), sent = requests(page)
  for (const workerId of ['tender', fixture.buds[1].id]) {
    const activity = before.activities[workerId]
    expect(activity.status).toBe('paused')
    expect(activity.remainingMs).toBeGreaterThan(0)
    expect(activity.remainingMs).toBeLessThan(activity.durationMs)
  }
  expect(before.inventory).toEqual({ scrap: 60, 'capture-kit': 2 })
  expect(before.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } })
  let dialog = await open(page, 5)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText('3 cycles → 3 Capture Kit')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 9 · Owned 60 · Use from stock 9 · Missing 0')
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  let review = dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })
  await expect(review).toContainText('Inventory 2 + Pending 0 = Counted stock 2')
  await expect(review).toContainText('3 cycles → 3 Capture Kit')
  await dialog.getByRole('combobox', { name: 'Batch plan slot', exact: true }).selectOption('1')
  await dialog.getByLabel('Batch plan name', { exact: true }).fill('Tomorrow kits')
  await expect(dialog).toContainText('Old stock plan')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('fixed-batch-plan-review.png') })
  await dialog.getByRole('button', { name: 'Back to replenishment', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })).toHaveValue('5')
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })).toContainText('3 cycles → 3 Capture Kit')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await readState(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.productionPlans).toEqual(before.productionPlans)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expect(canceled.inventory).toEqual(before.inventory)

  dialog = await open(page, 5)
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  review = dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })
  await expect(review).toContainText('3 cycles → 3 Capture Kit')
  await dialog.getByRole('combobox', { name: 'Batch plan slot', exact: true }).selectOption('1')
  await dialog.getByLabel('Batch plan name', { exact: true }).fill('Tomorrow kits')
  await dialog.getByRole('button', { name: 'Save batch plan', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const savedPlan: ProductionPlan = { name: 'Tomorrow kits', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }
  const saved = await readState(page)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ type: 'authorProductionPlan', slot: 1, plan: savedPlan })
  expect(saved.productionPlans).toEqual([before.productionPlans![0], savedPlan, before.productionPlans![2]])
  expect(saved.activities).toEqual(before.activities)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  expect(saved.inventory).toEqual(before.inventory)
  await page.reload()
  const slot = page.getByRole('article', { name: 'Production plan 2', exact: true })
  await expect(slot.getByRole('heading', { name: 'Tomorrow kits', exact: true })).toBeVisible()
  await expect(slot).toContainText('Capture Kit · 3 cycles')
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  const apply = page.getByRole('dialog', { name: 'Apply Tomorrow kits', exact: true })
  await expect(apply).toContainText('Unfinished cycle progress is discarded')
  await apply.getByRole('button', { name: 'Confirm application', exact: true }).click()
  await expect(apply).toHaveCount(0)
  const applied = await readState(page)
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan', 'applyProductionPlan'])
  expect(applied.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, queue: [], remainingCount: 3, status: 'blocked' })
  expect(applied.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(applied.productionPlans).toEqual(saved.productionPlans)
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(applied.inventory).toEqual(before.inventory)
  await noOverflow(page)
})

test('reviews the current batch separately from stale application confirmation and freezes saved cycles across stock and work changes', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  await load(page, username, fixture)
  const before = await readState(page), sent = requests(page)
  const dialog = await open(page, 5)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  const application = dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })
  await expect(application).toContainText('3 cycles → 3 Capture Kit')
  // These are real authenticated second-writer commands, not UI requests from the draft.
  await post(page, { type: 'store.buy', itemId: 'capture-kit', quantity: 1 })
  await expect(dialog.getByRole('alert')).toContainText('Stock or configured work changed', { timeout: 15_000 })
  await expect(application).toContainText('3 cycles → 3 Capture Kit')
  await expect(dialog.getByRole('button', { name: 'Confirm replenishment', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  const review = dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })
  await expect(application).toHaveCount(0)
  await expect(review).toContainText('Inventory 3 + Pending 0 = Counted stock 3')
  await expect(review).toContainText('2 cycles → 2 Capture Kit')
  await dialog.getByLabel('Batch plan name', { exact: true }).fill('Frozen two kits')
  await post(page, { type: 'store.buy', itemId: 'capture-kit', quantity: 2 })
  const changed = await post(page, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
  // Wait for ordinary page polling, not merely the second writer's response.
  await expect(page.locator('[aria-label="Capture Kit details"] .production-specimen')).toContainText('5 owned', { timeout: 15_000 })
  await expect(review).toContainText('2 cycles → 2 Capture Kit')
  await expect(review).toContainText('Inventory 3 + Pending 0 = Counted stock 3')
  await expect(dialog.getByLabel('Batch plan name', { exact: true })).toHaveValue('Frozen two kits')
  await expect(dialog.getByRole('button', { name: 'Save batch plan', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('frozen-batch-plan-after-stock-change.png') })
  await dialog.getByRole('button', { name: 'Save batch plan', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const saved = await readState(page)
  const savedPlan: ProductionPlan = { name: 'Frozen two kits', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] }
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ type: 'authorProductionPlan', slot: 0, plan: savedPlan })
  expect(saved.productionPlans).toEqual([savedPlan, before.productionPlans![1], before.productionPlans![2]])
  expect(saved.activities).toEqual(changed.activities)
  expect(saved.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(saved.pendingRewards).toEqual(changed.pendingRewards)
  expect(saved.inventory).toEqual(changed.inventory)
  expect(saved.inventory['capture-kit']).toBe(5)
})

test('a competing saved-slot edit blocks overwrite while preserving the captured fixed batch and local name', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  await load(page, username, fixture)
  const before = await readState(page), sent = requests(page)
  const dialog = await open(page, 5)
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Batch plan slot', exact: true }).selectOption('1')
  await dialog.getByLabel('Batch plan name', { exact: true }).fill('My fixed draft')
  const competing: ProductionPlan = { name: 'Another session won', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 9 }] }
  await post(page, { type: 'authorProductionPlan', slot: 1, plan: competing, expected: JSON.stringify(before.productionPlans![1]) })
  await expect(dialog.getByRole('alert')).toContainText('saved plan changed', { timeout: 15_000 })
  await expect(dialog.getByRole('button', { name: 'Save batch plan', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })).toContainText('3 cycles → 3 Capture Kit')
  await expect(dialog.getByLabel('Batch plan name', { exact: true })).toHaveValue('My fixed draft')
  expect(sent).toEqual([])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('fixed-batch-plan-slot-conflict.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  const after = await readState(page)
  expect(after.productionPlans).toEqual([before.productionPlans![0], competing, before.productionPlans![2]])
  expect(after.activities).toEqual(before.activities)
  expect(after.pendingRewards).toEqual(before.pendingRewards)
  expect(after.inventory).toEqual(before.inventory)
  expect(sent).toEqual([])
})

test('already-satisfied and invalid stock requests cannot save a zero-cycle or malformed plan', async ({ page }) => {
  const username = await register(page)
  await load(page, username, pausedFixture(username))
  const before = await readState(page), sent = requests(page)
  const dialog = await open(page, 2)
  const desired = dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })
  const save = dialog.getByRole('button', { name: 'Save batch as plan', exact: true })
  await expect(save).toBeDisabled()
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText('0 cycles → 0 Capture Kit')
  await expect(save).toBeDisabled()
  for (const value of ['0', '-1', '1.5', '10001', '']) {
    await desired.fill(value)
    await expect(save).toBeDisabled()
    await expect(dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })).toHaveCount(0)
  }
  await desired.fill('5')
  await expect(save).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  const after = await readState(page)
  expect(sent).toEqual([])
  expect(after.productionPlans).toEqual(before.productionPlans)
  expect(after.activities).toEqual(before.activities)
  expect(after.pendingRewards).toEqual(before.pendingRewards)
  expect(after.inventory).toEqual(before.inventory)
  await noOverflow(page)
})

test('a known locked fungible recipe can be saved for later while ordinary plan application remains gated', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedFixture(username)
  fixture.xp.Crafting = 0
  await load(page, username, fixture, 'Prism Capture Kit')
  const before = await readState(page), sent = requests(page)
  const dialog = await open(page, 3, 'Prism Capture Kit')
  await expect(dialog).toContainText('Requires Crafting level 10.')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Save batch as plan', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })).toContainText('3 cycles → 3 Prism Capture Kit')
  await dialog.getByLabel('Batch plan name', { exact: true }).fill('Future prism kits')
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Save batch plan', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const savedPlan: ProductionPlan = { name: 'Future prism kits', orders: [{ kind: 'craft', recipeId: 'prism-kit', count: 3 }] }
  const saved = await readState(page)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ type: 'authorProductionPlan', slot: 0, plan: savedPlan })
  expect(saved.productionPlans).toEqual([savedPlan, before.productionPlans![1], before.productionPlans![2]])
  expect(saved.activities).toEqual(before.activities)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  expect(saved.inventory).toEqual(before.inventory)
  await page.reload()
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await expect(slot.getByRole('heading', { name: 'Future prism kits', exact: true })).toBeVisible()
  await expect(slot).toContainText('Cannot apply to Tender: Requires Crafting level 10.')
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  await slot.scrollIntoViewIfNeeded()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('saved-locked-batch-plan.png') })
  expect((await readState(page)).activities).toEqual(before.activities)
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan'])
})
