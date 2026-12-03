import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionSetup } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const vest = { kind: 'craft', recipeId: 'fiber-vest', count: 1 } as const
const tenderQueue = [fiber, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }]
const budQueue = [vest, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }]
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = 'queueset_' + crypto.randomUUID().replaceAll('-', '').slice(0, 10)
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queued production setups 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(username: string) {
  let state = progressedFixture(username, Date.now() - 1_000)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.productionPlans = [{ name: 'Keep plan', orders: [fiber] }]
  state.productionSetups = [{ name: 'Next shift', workers: [
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }] },
    { workerId: state.buds[0].id, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true }] },
  ] }, { name: 'Keep setup', workers: [{ workerId: 'tender', orders: [fiber] }] }]
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: fiber })
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  state = run(state, { type: 'queueActivity', workerId: state.buds[0].id, order: vest })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 20 } })
  state = run(state, { type: 'pauseActivity' }, state.lastAt + 500)
  state = run(state, { type: 'pauseActivity', workerId: state.buds[0].id })
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}

async function load(page: Page, username: string, initial: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [initial, initial.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
async function post(page: Page, command: GameCommand) {
  const reply = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state as PlayerView
}
function response(page: Page) {
  return page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
}
async function open(page: Page) {
  await page.getByRole('article', { name: 'Production setup 1', exact: true }).getByRole('button', { name: 'Queue setup', exact: true }).click()
  return page.getByRole('dialog', { name: 'Queue setup: Next shift', exact: true })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('remaps a retired saved worker, reviews and cancels without commands, then appends the complete setup without losing work', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username), worker = initial.buds[0].id
  initial.productionSetups![0]!.workers[1].workerId = 'retired-worker'
  initial.equipment = Array.from({ length: inventoryCapacity(initial) - 2 }, (_, index) => ({
    id: 'setup-browser-full-' + index, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
  }))
  initial.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Crafting: { items: { 'capture-kit': 1 }, gear: [] } }
  await load(page, username, initial)
  const before = await state(page), sent = requests(page)
  for (const id of ['tender', worker, initial.buds[1].id]) {
    expect(before.activities[id].status).toBe('paused')
    expect(before.activities[id].remainingMs).toBeGreaterThan(0)
    expect(before.activities[id].remainingMs).toBeLessThan(before.activities[id].durationMs)
  }
  expect(before.pendingRewards).toEqual(initial.pendingRewards)
  let dialog = await open(page)
  await expect(dialog).toContainText('This Bud is unavailable.')
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true }).selectOption('tender')
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog).toContainText('Each setup entry needs a different worker.')
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true }).selectOption(worker)
  await expect(dialog.getByRole('alert')).toContainText('Worker mappings changed')
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Current work kept for entry 1', exact: true })).toContainText('Scrap · 6 cycles')
  await expect(dialog.getByRole('region', { name: 'Existing queued orders for entry 1', exact: true })).toContainText('Fiber · 3 cycles')
  await expect(dialog.getByRole('region', { name: 'Current work kept for entry 2', exact: true })).toContainText('Capture Kit · 6 cycles')
  await expect(dialog.getByRole('region', { name: 'Existing queued orders for entry 2', exact: true })).toContainText('Fiber Vest · 1 cycle')
  const saved = dialog.getByRole('region', { name: 'Saved orders to append for entry 2', exact: true })
  await expect(saved).toContainText('Capture Kit · 1 cycle')
  await expect(saved).toContainText('Scrap Blade · 2 cycles · Maker signature')
  for (const index of [1, 2]) await expect(dialog.getByRole('article', { name: 'Queued setup entry ' + index, exact: true })).toContainText('1 existing + 2 saved = 3 of 5 waiting slots.')
  await saved.locator('summary').filter({ hasText: /^Plan materials$/ }).first().click()
  await expect(saved.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 3 · Owned 30 · Use from stock 3 · Missing 0')
  await expect(dialog).toContainText('Workers execute independently and share materials.')
  await expect(dialog).toContainText('Paused work stays paused')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queue-setup-remapped-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expect(canceled.productionSetups).toEqual(before.productionSetups)

  dialog = await open(page)
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true }).selectOption(worker)
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true }).click()
  const confirmed = await confirming
  expect(confirmed.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await confirmed.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'queueProductionSetup', slot: 0, workerIds: ['tender', worker] })
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
  expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: budQueue })
  expect(queued.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.pendingRewards).toEqual(before.pendingRewards)
  expect(queued.productionPlans).toEqual(before.productionPlans)
  expect(queued.productionSetups).toEqual(before.productionSetups)
  await page.reload()
  expect((await state(page)).activities).toEqual(queued.activities)
  await expect(page.getByRole('article', { name: 'Production setup 1', exact: true })).toContainText('Unavailable worker')
  await noOverflow(page)
})

test('keeps mappings with their saved entry identity across source reorder and requires an explicit worker for a new entry', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  const actual = initial.buds[0].id, stored = initial.buds[4].id, woodcutter = initial.buds[1].id
  initial.productionSetups![0]!.workers[1].workerId = stored
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true }).selectOption(actual)
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeEnabled()
  const revised: ProductionSetup = { name: 'Next shift', workers: [
    { workerId: stored, orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 4 }] },
    { workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }] },
    { workerId: woodcutter, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 2 }] },
  ] }
  const changed = await post(page, { type: 'authorProductionSetup', slot: 0, setup: revised, expected: JSON.stringify(before.productionSetups![0]) })
  await expect(dialog.getByRole('alert')).toContainText('saved setup or configured work changed', { timeout: 15_000 })
  await expect(dialog.getByRole('region', { name: 'Saved orders to append for entry 1', exact: true })).toContainText('Capture Kit · 2 cycles')
  await expect(dialog.getByRole('article', { name: 'Queued setup entry 3', exact: true })).toHaveCount(0)
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 1', exact: true }).selectOption(stored)
  await expect(dialog.getByRole('region', { name: 'Current work kept for entry 1', exact: true })).toContainText('Scrap · 6 cycles')
  await expect(dialog.getByRole('region', { name: 'Saved orders to append for entry 1', exact: true })).toContainText('Capture Kit · 2 cycles')
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog.getByRole('combobox', { name: 'Queue worker for entry 1', exact: true })).toHaveValue(actual)
  await expect(dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true })).toHaveValue(stored)
  await expect(dialog.getByRole('combobox', { name: 'Queue worker for entry 3', exact: true })).toHaveValue('')
  await expect(dialog.getByRole('region', { name: 'Saved orders to append for entry 1', exact: true })).toContainText('Capture Kit · 4 cycles')
  await expect(dialog.getByRole('article', { name: 'Queued setup entry 3', exact: true })).toContainText('No worker selected')
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 2', exact: true }).selectOption('tender')
  await dialog.getByRole('combobox', { name: 'Queue worker for entry 3', exact: true }).selectOption(woodcutter)
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeEnabled()
  await expect(dialog.getByRole('combobox', { name: 'Queue worker for entry 1', exact: true })).toHaveValue(actual)
  expect(sent).toEqual([])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queue-setup-source-identity.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.activities).toEqual(before.activities)
  expect(after.productionSetups).toEqual(changed.productionSetups)
  expect(after.inventory).toEqual(before.inventory)
})

test('rejects a real stale command after one worker’s tail changes and refreshes the complete setup before success', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username), worker = initial.buds[0].id
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  let competing: PlayerView | undefined
  await page.route('**/api/command', async route => {
    competing = await post(page, { type: 'queueActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
    await route.continue()
  }, { times: 1 })
  const rejecting = response(page)
  await dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true }).click()
  const rejected = await rejecting
  expect(rejected.status()).toBe(409)
  const refusal = await rejected.json()
  expect(refusal.message).toBe('This saved setup or configured work changed. Refresh the queue preview and confirm again.')
  expect(refusal.state.activities).toEqual(competing!.activities)
  expect(refusal.state.activities.tender).toEqual(before.activities.tender)
  expect(refusal.state.activities[worker].queue).toEqual([vest, { kind: 'craft', recipeId: 'capture-kit', count: 3 }])
  await expect(dialog.getByRole('alert')).toContainText('Refresh the setup queue preview')
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('queue-setup-server-refusal.png') })
  await dialog.getByRole('button', { name: 'Refresh setup queue preview', exact: true }).click()
  await expect(dialog.getByRole('article', { name: 'Queued setup entry 2', exact: true })).toContainText('2 existing + 2 saved = 4 of 5 waiting slots.')
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await accepted.json()).state as PlayerView
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
  expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: [
    vest, { kind: 'craft', recipeId: 'capture-kit', count: 3 }, { kind: 'craft', recipeId: 'capture-kit', count: 1 },
    { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true },
  ] })
  expect(queued.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.productionSetups).toEqual(before.productionSetups)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueProductionSetup', 'queueProductionSetup'])
  await noOverflow(page)
})

test('recovers a committed but lost setup response through visible Cancel and same-ID Retry without duplicating any queue', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username), worker = initial.buds[0].id
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    expect(route.request().postDataJSON().command.type).toBe('queueProductionSetup')
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state as PlayerView
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('close this dialog')
  expect(committed!.activities.tender).toEqual({ ...before.activities.tender, queue: tenderQueue })
  expect(committed!.activities[worker]).toEqual({ ...before.activities[worker], queue: budQueue })
  expect((await state(page)).activities).toEqual(committed!.activities)
  await expect(dialog.getByRole('button', { name: 'Confirm setup queueing', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('queue-setup-lost-response.png') })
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
  expect(recovered.activities).toEqual(committed!.activities)
  expect(recovered.inventory).toEqual(before.inventory)
  expect(recovered.pendingRewards).toEqual(before.pendingRewards)
  expect(recovered.productionPlans).toEqual(before.productionPlans)
  expect(recovered.productionSetups).toEqual(before.productionSetups)
  await noOverflow(page)
})
