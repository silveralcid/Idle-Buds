import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `author_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production authoring 2026!')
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
async function load(page: Page, username: string, fixture: GameState) {
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
}
function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}
async function post(page: Page, command: GameCommand) {
  const reply = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command },
  })
  expect(reply.ok(), await reply.text()).toBe(true)
}
function order(editor: Locator, index: number) { return editor.getByRole('article', { name: `Order ${index}`, exact: true }) }
async function configure(row: Locator, definition: string, count: number) {
  await row.getByRole('combobox', { name: 'Production definition', exact: true }).selectOption(definition)
  await row.getByRole('combobox', { name: 'Repetition', exact: true }).selectOption('finite')
  await row.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill(String(count))
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('authoring and canceling are read-only until save, and edited orders only replace work after separate application', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 50 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  await load(page, username, fixture)
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  const sent = requests(page)
  const before = await state(page)

  await slot.getByRole('button', { name: 'Create plan', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Create production plan', exact: true })
  await dialog.getByLabel('Plan name', { exact: true }).fill('Tomorrow supplies')
  await configure(order(dialog, 1), 'craft:capture-kit', 2)
  await order(dialog, 1).locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 0 · Use from stock 0 · Missing 6')
  const scrap = dialog.getByRole('article', { name: 'Scrap material', exact: true })
  await scrap.locator('summary').filter({ hasText: /^Sources for Scrap$/ }).click()
  await expect(scrap).toContainText('Mining · Salvage Verge')
  await expect(scrap.getByRole('link')).toHaveCount(0)
  await expect(dialog.getByLabel('Plan name', { exact: true })).toHaveValue('Tomorrow supplies')
  expect(new URL(page.url()).hash).toBe('#crafting')
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('5s per cycle')
  await order(dialog, 1).getByRole('combobox', { name: 'Repetition', exact: true }).selectOption('continuous')
  await expect(dialog.getByRole('button', { name: 'Add order', exact: true })).toBeDisabled()
  await expect(dialog).toContainText('Continuous work has no finite total material requirement')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  expect((await state(page)).productionPlans).toBeUndefined()

  await slot.getByRole('button', { name: 'Create plan', exact: true }).click()
  await dialog.getByLabel('Plan name', { exact: true }).fill('Tomorrow supplies')
  await configure(order(dialog, 1), 'craft:capture-kit', 2)
  await dialog.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(slot.getByRole('heading', { name: 'Tomorrow supplies', exact: true })).toBeVisible()
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan'])
  const saved = await state(page)
  expect(saved.productionPlans).toEqual([{ name: 'Tomorrow supplies', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] }])
  expect(saved.activities).toEqual(before.activities)
  expect(saved.inventory).toEqual(before.inventory)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)

  await slot.getByRole('button', { name: 'Edit plan', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit production plan', exact: true })
  await edit.getByRole('button', { name: 'Add order', exact: true }).click()
  await configure(order(edit, 2), 'craft:scrap-blade', 1)
  await order(edit, 2).getByLabel('Maker signature', { exact: true }).check()
  await edit.getByRole('button', { name: 'Add order', exact: true }).click()
  await configure(order(edit, 3), 'gather:earth-fiber', 4)
  await order(edit, 3).getByRole('button', { name: 'Move up', exact: true }).click()
  await order(edit, 1).getByRole('button', { name: 'Move down', exact: true }).click()
  await expect(order(edit, 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('gather:earth-fiber')
  await expect(order(edit, 2).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('craft:capture-kit')
  await expect(order(edit, 3).getByLabel('Maker signature', { exact: true })).toBeChecked()
  await order(edit, 3).getByRole('button', { name: 'Remove order', exact: true }).click()
  await order(edit, 1).getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('3')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('production-plan-editor.png') })
  expect(sent).toHaveLength(1)
  await edit.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const edited = await state(page)
  expect(edited.productionPlans).toEqual([{ name: 'Tomorrow supplies', orders: [
    { kind: 'gather', nodeId: 'earth-fiber', count: 3 }, { kind: 'craft', recipeId: 'capture-kit', count: 2 },
  ] }])
  expect(edited.activities).toEqual(before.activities)
  expect(edited.inventory).toEqual(before.inventory)
  await page.reload()
  await crafting(page)
  await expect(slot).toContainText('Fiber · 3 cycles')
  await expect(slot).toContainText('Capture Kit · 2 cycles')
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Unfinished cycle progress is discarded.')
  expect((await state(page)).activities).toEqual(before.activities)
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm application', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan', 'authorProductionPlan', 'applyProductionPlan'])
  const applied = await state(page)
  expect(applied.activities.tender.order).toEqual({ kind: 'gather', nodeId: 'earth-fiber', count: 3 })
  expect(applied.activities.tender.queue).toEqual([{ kind: 'craft', recipeId: 'capture-kit', count: 2 }])
  expect(applied.activities.tender.status).toBe('running')
  await noOverflow(page)
})

test('live production refresh keeps local drafts, future locked work saves, and a changed slot cannot be overwritten silently', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.discoveries = []
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 100 } }, fixture.lastAt).state
  await load(page, username, fixture)
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  const sent = requests(page)
  await slot.getByRole('button', { name: 'Create plan', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create production plan', exact: true })
  await create.getByLabel('Plan name', { exact: true }).fill('Future tide supplies')
  await configure(order(create, 1), 'craft:capture-kit', 7)
  await order(create, 1).locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = create.getByRole('article', { name: 'Scrap material', exact: true })
  // Ordinary running work and the browser's real state polling update the open preview.
  await expect(materials).toContainText(/Owned [1-9][0-9]*/, { timeout: 20_000 })
  await expect(create.getByLabel('Plan name', { exact: true })).toHaveValue('Future tide supplies')
  await expect(order(create, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('7')
  expect((await state(page)).inventory.scrap).toBeGreaterThan(0)
  expect(sent).toEqual([])
  await configure(order(create, 1), 'craft:tide-resonator', 1)
  await expect(create).toContainText('Discover this recipe before crafting it.')
  await expect(create.getByRole('button', { name: 'Save plan', exact: true })).toBeEnabled()
  await create.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  const saved = await state(page)
  expect(saved.activities.tender.order).toEqual({ kind: 'gather', nodeId: 'earth-scrap', count: 100 })
  expect(saved.productionPlans![0]).toEqual({ name: 'Future tide supplies', orders: [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }] })
  await slot.getByRole('button', { name: 'Edit plan', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit production plan', exact: true })
  await edit.getByLabel('Plan name', { exact: true }).fill('My local draft')
  await configure(order(edit, 1), 'craft:capture-kit', 9)
  const competing: ProductionPlan = { name: 'Other session', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 4 }] }
  // The second writer uses the real authenticated transaction path and the last saved slot.
  await post(page, { type: 'authorProductionPlan', slot: 0, plan: competing, expected: JSON.stringify(saved.productionPlans![0]) })
  await expect(edit).toContainText(/changed/, { timeout: 15_000 })
  await expect(edit.getByRole('button', { name: 'Save plan', exact: true })).toBeDisabled()
  await expect(edit.getByLabel('Plan name', { exact: true })).toHaveValue('My local draft')
  await expect(order(edit, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('9')
  expect((await state(page)).productionPlans![0]).toEqual(competing)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('production-plan-conflict.png') })
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click()
  await slot.getByRole('button', { name: 'Edit plan', exact: true }).click()
  await expect(edit.getByLabel('Plan name', { exact: true })).toHaveValue('Other session')
  await expect(order(edit, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('4')
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan'])
})

test('setups can be authored for committed owned workers and edited without touching partial work or pending output', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.formation = [fixture.buds[0].id]
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 6 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, fixture.lastAt + 500).state
  for (let index = 0; index < inventoryCapacity(fixture); index++) fixture.equipment.push({ id: `author-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
  fixture.pendingRewards = { tender: { items: { scrap: 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
  fixture.productionPlans = [{ name: 'Keep individual', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }]
  await load(page, username, fixture)
  const before = await state(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  const sent = requests(page)
  await slot.getByRole('button', { name: 'Create setup', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create production setup', exact: true })
  await create.getByLabel('Setup name', { exact: true }).fill('Tomorrow team')
  const first = create.getByRole('article', { name: 'Draft setup entry 1', exact: true })
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption('tender')
  await configure(order(first, 1), 'gather:earth-fiber', 3)
  await create.getByRole('button', { name: 'Add worker', exact: true }).click()
  const second = create.getByRole('article', { name: 'Draft setup entry 2', exact: true })
  await second.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption('tender')
  await expect(create.getByRole('button', { name: 'Save setup', exact: true })).toBeDisabled()
  await second.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(fixture.buds[0].id)
  await configure(order(second, 1), 'craft:capture-kit', 2)
  await second.getByRole('button', { name: 'Add order', exact: true }).click()
  await configure(order(second, 2), 'craft:scrap-blade', 1)
  await order(second, 2).getByLabel('Maker signature', { exact: true }).check()
  await expect(create).toContainText('Remove this Bud from the battle formation first.')
  await expect(create.getByRole('button', { name: 'Save setup', exact: true })).toBeEnabled()
  await order(second, 1).locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(second.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 0')
  expect(sent).toEqual([])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('production-setup-editor.png') })
  await create.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const saved = await state(page)
  expect(saved.productionSetups).toEqual([{ name: 'Tomorrow team', workers: [
    { workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 3 }] },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }] },
  ] }])
  expect(saved.activities).toEqual(before.activities)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  expect(saved.equipment).toEqual(before.equipment)
  expect(saved.inventory).toEqual(before.inventory)
  expect(saved.productionPlans).toEqual(before.productionPlans)
  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const draftSecond = edit.getByRole('article', { name: 'Draft setup entry 2', exact: true })
  await draftSecond.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(fixture.buds[4].id)
  await order(draftSecond, 2).getByRole('button', { name: 'Move up', exact: true }).click()
  await expect(order(draftSecond, 1).getByLabel('Maker signature', { exact: true })).toBeChecked()
  await edit.getByRole('button', { name: 'Add worker', exact: true }).click()
  const third = edit.getByRole('article', { name: 'Draft setup entry 3', exact: true })
  await third.getByRole('button', { name: 'Remove worker', exact: true }).click()
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup'])
  await edit.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const edited = await state(page)
  expect(edited.productionSetups![0]!.workers[1]).toEqual({ workerId: fixture.buds[4].id, orders: [
    { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }, { kind: 'craft', recipeId: 'capture-kit', count: 2 },
  ] })
  expect(edited.activities).toEqual(before.activities)
  expect(edited.pendingRewards).toEqual(before.pendingRewards)
  await page.reload()
  await crafting(page)
  await expect(slot.getByRole('heading', { name: 'Tomorrow team', exact: true })).toBeVisible()
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup', 'authorProductionSetup'])
  expect((await state(page)).activities).toEqual(before.activities)
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm setup application', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const applied = await state(page)
  expect(applied.activities.tender.order).toEqual({ kind: 'gather', nodeId: 'earth-fiber', count: 3 })
  expect(applied.activities[fixture.buds[4].id].order).toEqual({ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true })
  expect(applied.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(applied.productionPlans).toEqual(before.productionPlans)
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup', 'authorProductionSetup', 'applyProductionSetup'])
  await noOverflow(page)
})

test('editing a saved setup keeps a departed worker unavailable until the player explicitly remaps it', async ({ page }) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  await load(page, username, fixture)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  const sent = requests(page)
  await slot.getByRole('button', { name: 'Create setup', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create production setup', exact: true })
  await create.getByLabel('Setup name', { exact: true }).fill('Owned worker intent')
  const first = create.getByRole('article', { name: 'Draft setup entry 1', exact: true })
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption(fixture.buds[0].id)
  await configure(order(first, 1), 'craft:capture-kit', 3)
  await create.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  fixture.productionSetups = (await state(page)).productionSetups
  const formerId = fixture.buds[0].id
  const replacementId = fixture.buds[4].id
  fixture.buds = fixture.buds.filter(bud => bud.id !== formerId)
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(slot).toContainText(`Unavailable worker · ${formerId}`, { timeout: 15_000 })
  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const mapping = edit.getByRole('combobox', { name: 'Worker for entry 1', exact: true })
  await expect(mapping).toHaveValue(formerId)
  await expect(edit.getByRole('button', { name: 'Save setup', exact: true })).toBeDisabled()
  expect((await state(page)).activities).toEqual({})
  await mapping.selectOption(replacementId)
  await expect(edit.getByRole('button', { name: 'Save setup', exact: true })).toBeEnabled()
  await edit.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await state(page)
  expect(after.productionSetups![0]!.workers).toEqual([{ workerId: replacementId, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }])
  expect(after.activities).toEqual({})
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup', 'authorProductionSetup'])
  await page.reload()
  await crafting(page)
  await expect(slot).not.toContainText('Unavailable worker')
  await noOverflow(page)
})

test('retired references can be repaired explicitly without discarding readable orders or other setup entries', async ({ page }) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.productionPlans = [{ name: 'Retired plan', orders: [
    { kind: 'craft', recipeId: 'retired-recipe', count: 2 }, { kind: 'gather', nodeId: 'earth-fiber', count: 4 },
  ] }]
  fixture.productionSetups = [{ name: 'Retired setup', workers: [
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'retired-recipe', count: 3 }, { kind: 'gather', nodeId: 'earth-scrap', count: 5 }] },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 6 }] },
  ] }]
  await load(page, username, fixture)
  const sent = requests(page)
  const planSlot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await planSlot.getByRole('button', { name: 'Edit plan', exact: true }).click()
  const plan = page.getByRole('dialog', { name: 'Edit production plan', exact: true })
  await expect(order(plan, 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('craft:retired-recipe')
  await expect(order(plan, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('2')
  await expect(order(plan, 2).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('gather:earth-fiber')
  await expect(order(plan, 2).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('4')
  await expect(plan.getByRole('button', { name: 'Save plan', exact: true })).toBeDisabled()
  expect(sent).toEqual([])
  await order(plan, 1).getByRole('combobox', { name: 'Production definition', exact: true }).selectOption('craft:capture-kit')
  await plan.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const repairedPlan: ProductionPlan = { name: 'Retired plan', orders: [
    { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'gather', nodeId: 'earth-fiber', count: 4 },
  ] }
  expect((await state(page)).productionPlans![0]).toEqual(repairedPlan)

  const setupSlot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await setupSlot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const setup = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  const first = setup.getByRole('article', { name: 'Draft setup entry 1', exact: true })
  const second = setup.getByRole('article', { name: 'Draft setup entry 2', exact: true })
  await expect(first.getByRole('combobox', { name: 'Worker for entry 1', exact: true })).toHaveValue('tender')
  await expect(order(first, 1).getByRole('combobox', { name: 'Production definition', exact: true })).toHaveValue('craft:retired-recipe')
  await expect(order(first, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('3')
  await expect(order(first, 2).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('5')
  await expect(second.getByRole('combobox', { name: 'Worker for entry 2', exact: true })).toHaveValue(fixture.buds[0].id)
  await expect(order(second, 1).getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('6')
  await expect(setup.getByRole('button', { name: 'Save setup', exact: true })).toBeDisabled()
  await order(first, 1).getByRole('combobox', { name: 'Production definition', exact: true }).selectOption('craft:portal-compound')
  await setup.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await state(page)
  expect(after.productionSetups![0]).toEqual({ name: 'Retired setup', workers: [
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'portal-compound', count: 3 }, { kind: 'gather', nodeId: 'earth-scrap', count: 5 }] },
    { workerId: fixture.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 6 }] },
  ] })
  expect(after.productionPlans![0]).toEqual(repairedPlan)
  expect(after.activities).toEqual({})
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan', 'authorProductionSetup'])
  await noOverflow(page)
})

test('setup worker comparisons evaluate an explicit skill swap as a whole, while preview and cancel preserve current work', async ({ page }, info) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  const miner = fixture.buds[0].id, crafter = fixture.buds[4].id
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: miner, order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: miner }, fixture.lastAt + 1_000).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: crafter, order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 500).state
  await load(page, username, fixture)
  const before = await state(page)
  const sent = requests(page)
  const slot = page.getByRole('article', { name: 'Production setup 1', exact: true })
  await slot.getByRole('button', { name: 'Create setup', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create production setup', exact: true })
  await create.getByLabel('Setup name', { exact: true }).fill('Swap skills')
  const first = create.getByRole('article', { name: 'Draft setup entry 1', exact: true })
  await first.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption(miner)
  await configure(order(first, 1), 'craft:capture-kit', 3)
  await create.getByRole('button', { name: 'Add worker', exact: true }).click()
  const second = create.getByRole('article', { name: 'Draft setup entry 2', exact: true })
  await second.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(crafter)
  await configure(order(second, 1), 'gather:earth-scrap', 8)
  await expect(create.getByRole('region', { name: 'Application preview', exact: true })).toContainText('All mapped entries can apply together.')
  await first.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await second.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  const firstChoice = first.getByRole('article', { name: /^Pebbleback .* work comparison$/ })
  const secondChoice = second.getByRole('article', { name: /^Shardram .* work comparison$/ })
  await expect(firstChoice).toContainText('Eligible now')
  await expect(secondChoice).toContainText('Eligible now')
  await expect(firstChoice).not.toContainText('Cannot use:')
  await expect(secondChoice).not.toContainText('Cannot use:')
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('setup-skill-swap-preview.png') })
  await create.getByRole('button', { name: 'Save setup', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const saved = await state(page)
  expect(saved.productionSetups![0]!.workers).toEqual([
    { workerId: miner, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] },
    { workerId: crafter, orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 8 }] },
  ])
  expect(saved.activities).toEqual(before.activities)
  await slot.getByRole('button', { name: 'Edit setup', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit production setup', exact: true })
  await order(edit.getByRole('article', { name: 'Draft setup entry 2', exact: true }), 1).getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('9')
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click()
  const canceled = await state(page)
  expect(canceled.productionSetups).toEqual(saved.productionSetups)
  expect(canceled.activities).toEqual(before.activities)
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup'])
  await slot.getByRole('button', { name: 'Apply setup', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm setup application', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await state(page)
  expect(after.activities[miner].order).toEqual({ kind: 'craft', recipeId: 'capture-kit', count: 3 })
  expect(after.activities[crafter].order).toEqual({ kind: 'gather', nodeId: 'earth-scrap', count: 8 })
  expect(after.activities.tender).toEqual(before.activities.tender)
  expect(sent.map(command => command.type)).toEqual(['authorProductionSetup', 'applyProductionSetup'])
})
