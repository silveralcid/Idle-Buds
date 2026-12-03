import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `replenish_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Replenishment browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(username: string) {
  let state = progressedFixture(username, Date.now() - 1_500)
  state.formation = []
  state.inventory = { scrap: 60, 'capture-kit': 2 }
  state.upgrades.tool = 0
  state = applyCommand(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } }, state.lastAt).state
  state = applyCommand(state, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }, state.lastAt).state
  state = applyCommand(state, { type: 'pauseActivity' }, state.lastAt + 1_000).state
  return state
}
async function load(page: Page, username: string, value: GameState, selectRecipe = true) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  if (selectRecipe) await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function post(page: Page, command: GameCommand | WorldCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return response.json() as Promise<{ state: PlayerView; message: string }>
}
function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}
async function open(page: Page, desired: number) {
  await page.getByRole('button', { name: 'Replenish stock', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Replenish Capture Kit', exact: true })
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill(String(desired))
  return dialog
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('configures and previews without commands, cancels safely, then confirms a finite batch and saves its ordinary cycles separately', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  original = applyCommand(original, { type: 'startActivity', workerId: original.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } }, original.lastAt).state
  original = applyCommand(original, { type: 'pauseActivity', workerId: original.buds[1].id }, original.lastAt).state
  await load(page, username, original)
  const sent = requests(page), before = await state(page)
  let dialog = await open(page, 5)
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption(original.buds[0].id)
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption('tender')
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  const confirmation = dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })
  await expect(confirmation).toContainText('Inventory 2 + Pending 0 = Counted stock 2')
  await expect(confirmation).toContainText('3 cycles → 3 Capture Kit')
  await expect(confirmation).toContainText('1 queued orders')
  await expect(confirmation).toContainText('Unfinished cycle progress is discarded')
  await page.screenshot({ path: info.outputPath('replenishment-confirmation.png') })
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const scrap = dialog.getByRole('article', { name: 'Scrap material', exact: true })
  await expect(scrap).toContainText('Needed 9 · Owned 60 · Use from stock 9 · Missing 0')
  await scrap.locator('summary').filter({ hasText: /^Sources for Scrap$/ }).click()
  await expect(scrap.getByRole('link')).toHaveCount(0)
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('5s per cycle')
  await page.waitForTimeout(2_100) // Ordinary polling must keep the local configuration and explicit confirmation.
  await expect(dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })).toHaveValue('5')
  await expect(dialog.getByRole('button', { name: 'Confirm replenishment', exact: true })).toBeEnabled()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('replenishment-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)

  dialog = await open(page, 5)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await dialog.getByRole('button', { name: 'Confirm replenishment', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Fixed replenishment batch started: 3 cycles, 3 output.', { exact: true })).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ type: 'replenishProduction', recipeId: 'capture-kit', workerId: 'tender', desiredStock: 5, expectedCycles: 3 })
  const applied = await state(page)
  expect(applied.activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: 3 }, queue: [] })
  expect(applied.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expect(applied.productionPlans).toBeUndefined()
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await slot.getByRole('button', { name: 'Save current work', exact: true }).click()
  const save = page.getByRole('dialog', { name: 'Save production plan', exact: true })
  await save.getByLabel('Plan name', { exact: true }).fill('Fixed kit batch')
  await save.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await state(page)).productionPlans).toEqual([{ name: 'Fixed kit batch', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Fixed kit batch', exact: true })).toBeVisible()
  await noOverflow(page)
})

for (const timing of ['already satisfied', 'satisfied during confirmation'] as const) {
  test(`shows an authoritative no-op and keeps partial work when ${timing}`, async ({ page }) => {
    const username = await register(page)
    await load(page, username, fixture(username))
    const before = await state(page), sent = requests(page)
    const desired = timing === 'already satisfied' ? 2 : 3
    const dialog = await open(page, desired)
    await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
    if (timing === 'already satisfied') {
      await expect(dialog).toContainText('0 cycles → 0 Capture Kit')
      await expect(dialog).toContainText('Confirmation keeps current work')
    } else {
      await page.route('**/api/command', async route => {
        if (route.request().postDataJSON().command.type === 'replenishProduction') await post(page, { type: 'store.buy', itemId: 'capture-kit', quantity: 1 })
        await route.continue()
      })
    }
    await dialog.getByRole('button', { name: timing === 'already satisfied' ? 'Confirm no changes' : 'Confirm replenishment', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('Stock already satisfies the requested quantity. Current work was kept.', { exact: true })).toBeVisible()
    const kept = await state(page)
    expect(kept.activities).toEqual(before.activities)
    expect(kept.pendingRewards).toEqual(before.pendingRewards)
    expect(kept.inventory['capture-kit']).toBe(desired)
    expect(sent.map(command => command.type)).toEqual(['replenishProduction'])
    await noOverflow(page)
  })
}

for (const changed of ['stock', 'work'] as const) {
  test(`rejects stale ${changed} on the real server and requires a fresh visible confirmation`, async ({ page }) => {
    const username = await register(page)
    await load(page, username, fixture(username))
    const before = await state(page)
    const dialog = await open(page, 6)
    await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
    await expect(dialog).toContainText('4 cycles → 4 Capture Kit')
    let changedOnce = false
    await page.route('**/api/command', async route => {
      if (route.request().postDataJSON().command.type === 'replenishProduction' && !changedOnce) {
        changedOnce = true
        await post(page, changed === 'stock' ? { type: 'store.buy', itemId: 'capture-kit', quantity: 1 }
          : { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
      }
      await route.continue()
    })
    const rejection = page.waitForResponse(response => response.url().endsWith('/api/command') && response.request().postDataJSON().command.type === 'replenishProduction')
    await dialog.getByRole('button', { name: 'Confirm replenishment', exact: true }).click()
    expect((await rejection).status()).toBe(409)
    await expect(dialog).toContainText('Stock or configured work changed')
    await expect(dialog).toContainText('The batch was not confirmed')
    await expect(dialog.getByRole('button', { name: 'Confirm replenishment', exact: true })).toBeDisabled()
    await expect(dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })).toHaveValue('6')
    const rejected = await state(page)
    expect(rejected.activities.tender.order).toEqual(before.activities.tender.order)
    expect(rejected.activities.tender.remainingMs).toBe(before.activities.tender.remainingMs)
    expect(rejected.activities.tender.queue).toHaveLength(changed === 'stock' ? 1 : 2)
    await dialog.getByRole('button', { name: 'Refresh preview', exact: true }).click()
    const cycles = changed === 'stock' ? 3 : 4
    await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText(`${cycles} cycles → ${cycles} Capture Kit`)
    await dialog.getByRole('button', { name: 'Confirm replenishment', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText(`Fixed replenishment batch started: ${cycles} cycles, ${cycles} output.`, { exact: true })).toBeVisible()
    expect((await state(page)).activities.tender).toMatchObject({ order: { kind: 'craft', recipeId: 'capture-kit', count: cycles }, queue: [] })
  })
}

test('shows all pending stock and ordinary waiting without collecting output or issuing preview commands', async ({ page }) => {
  const username = await register(page)
  const original = fixture(username)
  original.inventory = { scrap: 9 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 1 }, (_, index) => ({ id: `full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'capture-kit': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 3 }, gear: [] } }
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  const dialog = await open(page, 8)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog).toContainText('Inventory 0 + Pending 5 = Counted stock 5')
  await expect(dialog).toContainText('3 cycles → 3 Capture Kit')
  await expect(dialog).toContainText('Can start and wait')
  await noOverflow(page)
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).pendingRewards).toEqual(before.pendingRewards)
  expect((await state(page)).activities).toEqual(before.activities)
})

test('keeps an open draft when unfocused live work advances from an item recipe into queued equipment', async ({ page }) => {
  const username = await register(page)
  let original = progressedFixture(username, Date.now())
  original.formation = []
  original.inventory = { scrap: 30, fiber: 2, 'capture-kit': 2 }
  original = applyCommand(original, { type: 'startActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } }, original.lastAt).state
  original = applyCommand(original, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'scrap-blade', count: 1 } }, original.lastAt).state
  original = applyCommand(original, { type: 'pauseActivity' }, original.lastAt).state
  // Enter the production page without a focused recipe or selecting a recipe button.
  await load(page, username, original, false)
  const sent = requests(page)
  const dialog = await open(page, 8)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog).toContainText('6 cycles → 6 Capture Kit')
  // A second client resumes existing work only after the local draft is open; no timing race during setup.
  await post(page, { type: 'resumeActivity' })
  await expect(page.getByRole('region', { name: 'Tender activity', exact: true }).locator('.assignment-strip strong').first()).toHaveText('Scrap Blade', { timeout: 12_000 })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })).toHaveValue('8')
  await expect(dialog).toContainText('Stock or configured work changed')
  await expect(dialog.getByRole('button', { name: 'Confirm replenishment', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText('5 cycles → 5 Capture Kit')
  await expect(dialog).toContainText('Replaces Scrap Blade')
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect((await state(page)).activities.tender.order).toMatchObject({ kind: 'craft', recipeId: 'scrap-blade' })
})

test('does not offer stock replenishment for rolled equipment and validates desired-stock bounds locally', async ({ page }) => {
  const username = await register(page)
  await load(page, username, fixture(username))
  const sent = requests(page)
  const dialog = await open(page, 10_001)
  await expect(dialog).toContainText('Choose desired stock from 0 to 10000')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('-1')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('1.5')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Select Scrap Blade', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Replenish stock', exact: true })).toHaveCount(0)
  expect(sent).toEqual([])
})
