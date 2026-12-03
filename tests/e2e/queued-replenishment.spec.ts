import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const tail: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const batch: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 3 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `qb_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queued replenishment browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string) {
  let state = progressedFixture(name, Date.now() - 1_500)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 60, 'capture-kit': 2 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [structuredClone(tail)] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [structuredClone(tail)] }] }))
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: tail })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  state = run(state, { type: 'pauseActivity' }, state.lastAt + 1_000)
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}
async function load(page: Page, username: string, value: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username])
    // Store stock is world-wide; each isolated scenario needs its normal initial supply.
    await pool.query("DELETE FROM store_stock WHERE item_id='capture-kit'")
  }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function post(page: Page, command: GameCommand | WorldCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
function response(page: Page) {
  return page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
}
async function open(page: Page, desired = 5, placement: 'replace' | 'queue' = 'queue') {
  await page.getByRole('button', { name: 'Replenish stock', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Replenish Capture Kit', exact: true })
  await expect(dialog.getByRole('combobox', { name: 'Batch placement', exact: true })).toHaveValue('replace')
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption('tender')
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill(String(desired))
  if (placement === 'queue') await dialog.getByRole('combobox', { name: 'Batch placement', exact: true }).selectOption('queue')
  return dialog
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectSaved(kept: PlayerView, before: PlayerView) {
  expect(kept.productionPlans).toEqual(before.productionPlans)
  expect(kept.productionSetups).toEqual(before.productionSetups)
}

test('inspects and cancels without commands, then queues three fixed cycles while preserving partial work, pending output and every saved slot', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `qb-browser-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  for (const worker of ['tender', original.buds[1].id]) {
    expect(before.activities[worker].status).toBe('paused')
    expect(before.activities[worker].remainingMs).toBeGreaterThan(0)
    expect(before.activities[worker].remainingMs).toBeLessThan(before.activities[worker].durationMs)
  }
  expect(before.pendingRewards).toEqual(original.pendingRewards)
  let dialog = await open(page, 5, 'replace')
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText('Unfinished cycle progress is discarded.')
  await dialog.getByRole('combobox', { name: 'Batch placement', exact: true }).selectOption('queue')
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  const confirmation = dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })
  await expect(confirmation).toContainText('Inventory 2 + Pending 0 = Counted stock 2')
  await expect(confirmation).toContainText('3 cycles → 3 Capture Kit')
  await expect(confirmation.getByRole('region', { name: 'Current work kept', exact: true })).toContainText('Scrap · 6 cycles')
  await expect(confirmation.getByRole('region', { name: 'Existing queued orders', exact: true })).toContainText('Scrap Blade · 1 cycle · Maker signature')
  await expect(confirmation.getByRole('region', { name: 'Queued batch', exact: true })).toContainText('1 existing + 1 batch = 2 of 5 waiting slots.')
  await expect(confirmation).toContainText('Paused work stays paused.')
  await expect(confirmation).toContainText('Earlier or other work may spend its inputs or produce more target stock.')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 9 · Owned 60 · Use from stock 9 · Missing 0')
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this queue$/ }).click()
  const comparison = dialog.getByRole('region', { name: 'Worker comparison for this queue', exact: true })
  await expect(comparison.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Keeps Scrap and 1 existing queued orders.')
  await expect(comparison).not.toContainText('Replaces')
  await expect(comparison).not.toContainText('Also unassigns')
  await dialog.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queued-batch-review.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(canceled, before)

  dialog = await open(page)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  const confirmed = await confirming
  expect(confirmed.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await confirmed.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'queueReplenishment', recipeId: 'capture-kit', workerId: 'tender', desiredStock: 5, expectedCycles: 3 })
  expect(queued.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [tail, batch] } })
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(queued, before)
  await page.reload()
  const reloaded = await state(page)
  expect(reloaded.activities).toEqual(queued.activities)
  expectSaved(reloaded, before)
  await noOverflow(page)
})

test('worker, quantity and placement changes discard confirmation before an explicitly selected eligible Bud receives the batch', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username)
  const worker = original.buds[0].id
  original = run(original, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  original = run(original, { type: 'pauseActivity', workerId: worker })
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  const confirmation = dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption(worker)
  await expect(confirmation).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('6')
  await expect(confirmation).toHaveCount(0)
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('5')
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Batch placement', exact: true }).selectOption('replace')
  await expect(confirmation).toHaveCount(0)
  await dialog.getByRole('combobox', { name: 'Batch placement', exact: true }).selectOption('queue')
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption(original.buds[4].id)
  await expect(dialog).toContainText('Start an activity before queuing another.')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Replenishment worker', exact: true }).selectOption(worker)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(confirmation.getByRole('region', { name: 'Current work kept', exact: true })).toContainText('Capture Kit · 6 cycles')
  await expect(confirmation).toContainText('0 existing + 1 batch = 1 of 5 waiting slots.')
  expect(sent).toEqual([])
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  const queued = (await reply.json()).state as PlayerView
  expect(sent[0].command).toMatchObject({ type: 'queueReplenishment', workerId: worker, desiredStock: 5, expectedCycles: 3 })
  expect(queued.activities).toEqual({ ...before.activities, [worker]: { ...before.activities[worker], queue: [batch] } })
  expect(queued.inventory).toEqual(before.inventory)
  expectSaved(queued, before)
  await noOverflow(page)
})

test('holds a captured review across stock polling and rejects a real in-flight tail change until explicitly refreshed', async ({ page }, info) => {
  const username = await register(page)
  await load(page, username, fixture(username))
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  const confirmation = dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })
  await post(page, { type: 'store.buy', itemId: 'capture-kit', quantity: 1 })
  await expect(dialog.getByRole('alert')).toContainText('Stock or configured work changed', { timeout: 15_000 })
  await expect(confirmation).toContainText('Inventory 2 + Pending 0 = Counted stock 2')
  await expect(confirmation).toContainText('3 cycles → 3 Capture Kit')
  await expect(dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true })).toHaveValue('5')
  await expect(dialog.getByRole('button', { name: 'Confirm queued batch', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await expect(confirmation).toContainText('2 cycles → 2 Capture Kit')
  expect(sent).toEqual([])
  let competing: PlayerView | undefined
  await page.route('**/api/command', async route => {
    competing = await post(page, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    await route.continue()
  }, { times: 1 })
  const rejecting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  const rejected = await rejecting
  expect(rejected.status()).toBe(409)
  const refusal = await rejected.json()
  expect(refusal.message).toBe('Stock or configured work changed. Refresh the replenishment preview and confirm again.')
  expect(refusal.state.activities).toEqual(competing!.activities)
  expect(refusal.state.activities.tender.queue).toEqual([tail, { kind: 'craft', recipeId: 'capture-kit', count: 1 }])
  await expect(dialog.getByRole('alert').filter({ hasText: 'The batch was not confirmed.' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Confirm queued batch', exact: true })).toBeDisabled()
  await expect(confirmation).toContainText('1 existing + 1 batch = 2 of 5 waiting slots.')
  await page.screenshot({ path: info.outputPath('queued-batch-stale-refusal.png') })
  await dialog.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await expect(confirmation).toContainText('2 existing + 1 batch = 3 of 5 waiting slots.')
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  const queued = (await accepted.json()).state as PlayerView
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'capture-kit', count: 2 }] })
  expect(queued.activities[before.buds[1].id]).toEqual(before.activities[before.buds[1].id])
  expect(queued.inventory).toEqual({ scrap: 60, 'capture-kit': 3 })
  expectSaved(queued, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueReplenishment', 'queueReplenishment'])
  await noOverflow(page)
})

test('shows authoritative no-op notices for an already met target and a target satisfied while old positive work confirmation is in flight', async ({ page }) => {
  const username = await register(page)
  await load(page, username, fixture(username))
  const before = await state(page), sent = requests(page)
  let dialog = await open(page, 2)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog).toContainText('0 cycles → 0 Capture Kit')
  const unchanged = response(page)
  await dialog.getByRole('button', { name: 'Confirm no changes', exact: true }).click()
  expect((await unchanged).status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Stock already satisfies the requested quantity. Current work was kept.', { exact: true })).toBeVisible()
  expect((await state(page)).activities).toEqual(before.activities)
  dialog = await open(page, 3)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog).toContainText('1 cycles → 1 Capture Kit')
  let competing: PlayerView | undefined
  await page.route('**/api/command', async route => {
    await post(page, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    competing = await post(page, { type: 'store.buy', itemId: 'capture-kit', quantity: 1 })
    await route.continue()
  }, { times: 1 })
  const satisfied = response(page)
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  const reply = await satisfied
  expect(reply.status()).toBe(200)
  const kept = await reply.json()
  expect(kept.message).toBe('Stock already satisfies the requested quantity. Current work was kept.')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(kept.message, { exact: true })).toBeVisible()
  expect(kept.state.activities).toEqual(competing!.activities)
  expect(kept.state.activities.tender.queue).toEqual([tail, { kind: 'craft', recipeId: 'capture-kit', count: 1 }])
  expect(kept.state.inventory).toEqual({ scrap: 60, 'capture-kit': 3 })
  expectSaved(kept.state, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueReplenishment', 'queueReplenishment'])
  await noOverflow(page)
})

test('recovers a committed but lost response through visible Cancel and the same-id Retry action without adding twice', async ({ page }, info) => {
  const username = await register(page)
  await load(page, username, fixture(username))
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    expect(route.request().postDataJSON().command.type).toBe('queueReplenishment')
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state as PlayerView
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Confirm queued batch', exact: true }).click()
  await expect(dialog.getByRole('alert').filter({ hasText: 'close this dialog' })).toBeVisible()
  expect(committed!.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, batch] })
  expect((await state(page)).activities).toEqual(committed!.activities)
  await expect(dialog.getByRole('button', { name: 'Confirm queued batch', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('queued-batch-lost-response.png') })
  // Narrow/touch users must recover through this visible control, without Escape.
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const retry = page.getByRole('button', { name: 'Retry action', exact: true })
  await expect(retry).toBeVisible()
  await expect(retry).toBeEnabled()
  expect(sent).toHaveLength(1)
  const retrying = response(page)
  await retry.click()
  const retried = await retrying
  expect(retried.status()).toBe(200)
  expect((await retried.json()).state).toEqual(committed)
  await expect(retry).toHaveCount(0)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  const recovered = await state(page)
  expect(recovered.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [tail, batch] } })
  expect(recovered.inventory).toEqual(before.inventory)
  expectSaved(recovered, before)
  await noOverflow(page)
})

test('explains queue capacity and invalid stock without commands while the separate replacement choice still replaces normally', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username)
  for (let index = 0; index < 4; index++) original = run(original, { type: 'queueActivity', order: tail })
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await expect(dialog).toContainText('This work queue is full.')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this queue$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Cannot use: This work queue is full.')
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('10001')
  await expect(dialog).toContainText('Choose desired stock from 0 to 10000.')
  await expect(dialog.getByRole('button', { name: 'Preview batch', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('5')
  await dialog.getByRole('combobox', { name: 'Batch placement', exact: true }).selectOption('replace')
  await dialog.getByRole('button', { name: 'Preview batch', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Replenishment confirmation', exact: true })).toContainText('Replaces Scrap and 5 queued orders for Tender. Unfinished cycle progress is discarded.')
  expect(sent).toEqual([])
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm replenishment', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  const replaced = (await reply.json()).state as PlayerView
  expect(sent.map(entry => entry.command.type)).toEqual(['replenishProduction'])
  expect(replaced.activities.tender).toMatchObject({ order: batch, remainingCount: 3, status: 'running', remainingMs: 5_000, queue: [] })
  expect(replaced.activities[before.buds[1].id]).toEqual(before.activities[before.buds[1].id])
  expect(replaced.inventory).toEqual(before.inventory)
  expectSaved(replaced, before)
  await noOverflow(page)
})
