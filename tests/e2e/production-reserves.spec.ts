import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { advance, applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `reserve_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production reserves 2026!')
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
async function load(page: Page, username: string, fixture: GameState, recipeId = 'capture-kit') {
  await seed(username, fixture)
  await page.goto(`/#crafting/${recipeId}`)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Production input reserves', exact: true })).toBeVisible()
}
function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}
function commandResponse(page: Page) {
  return page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/command')
}
async function saveFloor(page: Page, floor: number) {
  const dialog = page.getByRole('dialog', { name: 'Production input floor', exact: true })
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill(String(floor))
  const saving = commandResponse(page)
  await dialog.getByRole('button', { name: 'Save production floor', exact: true }).click()
  const response = await saving
  expect(response.status()).toBe(200)
  const saved = (await response.json()).state as PlayerView
  await expect(dialog).toHaveCount(0)
  return saved
}
async function addFloor(page: Page, itemId: string, floor: number) {
  await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Add production floor', exact: true }).click()
  await page.getByRole('dialog', { name: 'Production input floor', exact: true }).getByRole('combobox', { name: 'Reserve item', exact: true }).selectOption(itemId)
  return saveFloor(page, floor)
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('draft floors preview physical stock without commands, save independently, persist and remove with zero', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 4 }
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 10 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  await load(page, username, fixture)
  const reserves = page.getByRole('region', { name: 'Production input reserves', exact: true })
  const sent = requests(page)
  const before = await state(page)
  await reserves.getByRole('button', { name: 'Add production floor', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Production input floor', exact: true })
  await dialog.getByRole('combobox', { name: 'Reserve item', exact: true }).selectOption('scrap')
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('5')
  await expect(dialog).toContainText('Physical stock: 4. With this floor: protected 4, spendable 0, floor deficit 1.')
  await expect(dialog).toContainText('Saving takes effect after normal elapsed work is reconciled.')
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('10001')
  await expect(dialog.getByRole('button', { name: 'Save production floor', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('1.5')
  await expect(dialog.getByRole('button', { name: 'Save production floor', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('2')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('production-floor-editor.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  expect((await state(page)).productionReserves).toBeUndefined()

  const saved = await addFloor(page, 'scrap', 2)
  expect(saved.productionReserves).toEqual({ scrap: 2 })
  expect(saved.activities).toEqual(before.activities)
  expect(saved.inventory).toEqual(before.inventory)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  await page.reload()
  await expect(reserves).toContainText('Scrap · floor 2')
  await expect(reserves).toContainText('Physical 4 · Protected 2 · Spendable 2 · Floor deficit 0')
  await expect(reserves).toContainText('do not stop captures, eating, keep-fed meals, upgrades, breeding, trading, selling or clan contributions')
  await reserves.getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('3')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([{ type: 'setProductionReserve', itemId: 'scrap', floor: 2 }])
  await reserves.getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  const removed = await saveFloor(page, 0)
  expect(removed.productionReserves).toBeUndefined()
  expect(removed.activities).toEqual(before.activities)
  await expect(reserves).toContainText('No production input floors set.')
})

test('a mid-cycle floor holds earned time, and lowering it never resumes explicitly paused work', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 3 }
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, fixture.lastAt).state
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  const details = page.getByRole('region', { name: 'Capture Kit details', exact: true })
  const starting = commandResponse(page)
  await details.getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  const started = (await (await starting).json()).state as PlayerView
  expect(started.activities.tender).toMatchObject({ status: 'running', durationMs: 5_000, remainingCount: 1 })
  const raised = await addFloor(page, 'scrap', 1)
  expect(raised.lastAt).toBeLessThan(started.activities.tender.nextAt!)
  expect(raised.activities.tender.nextAt).toBe(started.activities.tender.nextAt)
  expect(raised.inventory).toEqual({ scrap: 3 })
  expect(raised.stats.crafted).toBe(before.stats.crafted)
  await expect.poll(async () => (await state(page)).activities.tender.reserveHeld, { timeout: 15_000, intervals: [250, 500] }).toBe(true)
  const held = await state(page)
  expect(held.activities.tender).toMatchObject({ status: 'blocked', nextAt: null, remainingMs: 0, remainingCount: 1, reserveHeld: true })
  expect(held.inventory).toEqual({ scrap: 3 })
  expect(held.stats.crafted).toBe(before.stats.crafted)
  expect(held.xp.Crafting).toBe(before.xp.Crafting)

  await page.getByRole('button', { name: 'Active work', exact: true }).click()
  const work = page.getByRole('dialog', { name: 'Active work', exact: true })
  await work.locator('summary').filter({ hasText: /^Requirements and recovery for Tender$/ }).click()
  const recovery = work.getByRole('region', { name: 'Tender production recovery', exact: true })
  await expect(recovery).toContainText('This cycle has earned its time')
  await expect(recovery).toContainText('Scrap: need 3 · own 3 · missing 1')
  await expect(recovery).toContainText('Production floor 1 · Protected 1 · Spendable 2 · Floor deficit 0')
  const current = recovery.getByRole('article', { name: 'Current Capture Kit recovery', exact: true })
  await current.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(current.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 3 · Owned 3 · Use from stock 2 · Missing 1')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('reserve-held-recovery.png') })
  await work.getByRole('button', { name: 'Close', exact: true }).click()
  expect(sent.map(command => command.type)).toEqual(['startActivity', 'setProductionReserve'])
  const tender = page.getByRole('region', { name: 'Tender activity', exact: true })
  await tender.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities.tender.status).toBe('paused')
  await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  const lowered = await saveFloor(page, 0)
  expect(lowered.activities.tender).toMatchObject({ status: 'paused', nextAt: null, remainingMs: 0, reserveHeld: true })
  expect(lowered.inventory).toEqual({ scrap: 3 })
  expect(lowered.stats.crafted).toBe(before.stats.crafted)
  await page.reload()
  expect((await state(page)).activities.tender).toMatchObject({ status: 'paused', remainingMs: 0, reserveHeld: true })
  const resuming = commandResponse(page)
  await tender.getByRole('button', { name: 'Resume', exact: true }).click()
  const resumed = (await (await resuming).json()).state as PlayerView
  expect(resumed.activities.tender.remainingMs).toBe(0)
  if (resumed.activities.tender.status === 'running') expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt)
  const completed = await state(page)
  expect(completed.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, remainingMs: 0 })
  expect(completed.activities.tender.reserveHeld).toBeUndefined()
  expect(completed.inventory).toEqual({ 'capture-kit': 1 })
  expect(completed.stats.crafted).toBe(before.stats.crafted + 1)
  expect(completed.xp.Crafting).toBe(before.xp.Crafting + 12)
  expect(completed.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect((await state(page)).stats.crafted).toBe(before.stats.crafted + 1)
  expect(sent.map(command => command.type)).toEqual(['startActivity', 'setProductionReserve', 'pauseActivity', 'setProductionReserve', 'resumeActivity'])
})

test('a released earned cycle preserves full-storage output, and ordinary upgrades can spend protected inputs to recover', async ({ page }, info) => {
  const username = await register(page)
  const startedAt = Date.now() - 10_000
  let fixture = progressedFixture(username, startedAt)
  fixture.inventory = { scrap: 9, fiber: 10 }
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }, startedAt).state
  fixture = applyCommand(fixture, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, startedAt + 1_000).state
  fixture = advance(fixture, startedAt + 5_000).state
  expect(fixture.activities.tender).toMatchObject({ reserveHeld: true, remainingMs: 0, remainingCount: 1 })
  fixture.equipment = Array.from({ length: inventoryCapacity(fixture) - 2 }, (_, index) => ({ id: `reserve-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1, technique: 'Strike' as const }))
  fixture.pendingRewards.Cooking = { items: { greens: 1 }, gear: [] }
  fixture = advance(fixture, Date.now()).state
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  await saveFloor(page, 6)
  const completed = await state(page)
  expect(completed.inventory).toEqual({ scrap: 6, fiber: 10 })
  expect(completed.pendingRewards).toEqual({ Cooking: { items: { greens: 1 }, gear: [] }, tender: { items: { 'capture-kit': 1 }, gear: [] } })
  expect(completed.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0, stopReason: 'Inventory full. Completed output is waiting.' })
  expect(completed.activities.tender.reserveHeld).toBeUndefined()
  expect(completed.stats.crafted).toBe(before.stats.crafted + 1)
  expect(completed.xp.Crafting).toBe(before.xp.Crafting + 12)
  await page.getByRole('button', { name: 'Active work', exact: true }).click()
  const work = page.getByRole('dialog', { name: 'Active work', exact: true })
  const pending = work.getByRole('region', { name: 'Pending production output', exact: true })
  await expect(pending).toContainText('Cooking output')
  await expect(pending).toContainText('Tender output')
  await expect(pending).toContainText('Capture Kit')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('reserve-pending-output.png') })
  expect(sent.map(command => command.type)).toEqual(['setProductionReserve'])
  await pending.getByRole('link', { name: 'Manage inventory space', exact: true }).click()
  await expect(work).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible()
  const upgrades = page.locator('details[aria-label="Permanent upgrades"]')
  if (await upgrades.getAttribute('open') === null) await upgrades.locator('summary').click()
  const upgrading = commandResponse(page)
  await page.getByRole('button', { name: 'Upgrade Storage Racks', exact: true }).click()
  expect((await upgrading).status()).toBe(200)
  const recovered = await state(page)
  expect(recovered.upgrades.storage).toBe(2)
  expect(recovered.productionReserves).toEqual({ scrap: 6 })
  expect(recovered.inventory).toEqual({ greens: 1, 'capture-kit': 1 })
  expect(recovered.pendingRewards).toEqual({})
  expect(recovered.equipment).toEqual(before.equipment)
  expect(recovered.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0 })
  expect(recovered.stats.crafted).toBe(before.stats.crafted + 1)
  expect(recovered.xp.Crafting).toBe(before.xp.Crafting + 12)
  expect(sent.map(command => command.type)).toEqual(['setProductionReserve', 'buyUpgrade'])
})

test('material and chain previews establish an intermediate floor once before consuming it', async ({ page }, info) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 2, fiber: 2, 'portal-dust': 3, greens: 3 }
  await load(page, username, fixture, 'portal-tuner')
  const sent = requests(page)
  await addFloor(page, 'portal-compound', 2)
  const before = await state(page)
  const details = page.getByRole('region', { name: 'Portal Tuner details', exact: true })
  await details.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const compound = details.getByRole('article', { name: 'Portal Compound material', exact: true })
  await expect(compound).toContainText('Needed 1 · Owned 0 · Use from stock 0 · Missing 3')
  await expect(compound).toContainText('Production floor 2 · Protected 0 · Spendable 0 · Floor deficit 2')
  await expect(compound).toContainText('Plan 3 cycles of Portal Compound → 3')
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText(['Portal Compound · 3 cycles', 'Portal Tuner · 1 cycle'])
  await confirmed.locator('summary').filter({ hasText: /^Stock assumptions$/ }).click()
  await expect(confirmed).toContainText('Floor 2 · protected 0 · spendable 0 · floor deficit 2.')
  await noOverflow(page)
  await confirmed.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('reserve-aware-chain.png') })
  expect(sent.map(command => command.type)).toEqual(['setProductionReserve'])
  expect((await state(page)).activities).toEqual(before.activities)
  expect((await state(page)).inventory).toEqual(before.inventory)
  const applying = commandResponse(page)
  await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
  const response = await applying
  expect(response.status()).toBe(200)
  const applied = (await response.json()).state as PlayerView
  expect(applied.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'portal-compound', count: 3 }, queue: [{ kind: 'craft', recipeId: 'portal-tuner', count: 1, markMaker: false }] })
  expect(applied.inventory).toEqual(before.inventory)
  expect(applied.productionReserves).toEqual({ 'portal-compound': 2 })
})

test('eight saved floors bound new entries while retired references remain inert and removable', async ({ page }, info) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = { scrap: 4 }
  fixture.productionReserves = { scrap: 1, fiber: 1, quartz: 1, resin: 1, basalt: 1, driftwood: 1, greens: 1, 'retired-input': 2 }
  await load(page, username, fixture)
  const sent = requests(page)
  const reserves = page.getByRole('region', { name: 'Production input reserves', exact: true })
  await expect(reserves).toContainText('8/8 floors')
  await expect(reserves).toContainText('Unavailable input (retired-input) · floor 2')
  await expect(reserves).toContainText('This retired reference is inactive.')
  await expect(reserves.getByRole('button', { name: 'Add production floor', exact: true })).toBeDisabled()
  expect(sent).toEqual([])
  await reserves.getByRole('button', { name: 'Remove retired-input floor', exact: true }).click()
  await expect(reserves).toContainText('7/8 floors')
  await addFloor(page, 'portal-compound', 10_000)
  await expect(reserves).toContainText('Portal Compound · floor 10,000')
  await expect(reserves.getByRole('button', { name: 'Add production floor', exact: true })).toBeDisabled()
  await page.reload()
  await expect(reserves).toContainText('8/8 floors')
  await expect(reserves.getByRole('button', { name: 'Remove retired-input floor', exact: true })).toHaveCount(0)
  const saved = await state(page)
  expect(saved.productionReserves).toEqual({ scrap: 1, fiber: 1, quartz: 1, resin: 1, basalt: 1, driftwood: 1, greens: 1, 'portal-compound': 10_000 })
  expect(saved.inventory).toEqual(fixture.inventory)
  expect(saved.activities).toEqual({})
  await noOverflow(page)
  await reserves.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('production-floor-limits.png') })
  expect(sent).toEqual([{ type: 'setProductionReserve', itemId: 'retired-input', floor: 0 }, { type: 'setProductionReserve', itemId: 'portal-compound', floor: 10_000 }])
})
