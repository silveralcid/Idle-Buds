import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

const tail = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const plan: ProductionPlan = { name: 'Supply batch', orders: [
  { kind: 'craft', recipeId: 'capture-kit', count: 2 },
  { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
] }
const appended = [tail, { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }]
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = 'queueplan_' + crypto.randomUUID().replaceAll('-', '').slice(0, 10)
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queued production plans 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(username: string, paused = true) {
  let state = progressedFixture(username, Date.now() - 1_000)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { scrap: 30, fiber: 10 }
  state.productionPlans = [structuredClone(plan), { name: 'Keep fiber', orders: [tail] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [tail] }] }]
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: paused ? 6 : 1_000 } })
  state = run(state, { type: 'queueActivity', order: tail })
  if (paused) {
    state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: tail })
    state = run(state, { type: 'pauseActivity' }, state.lastAt + 500)
    state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  }
  return state
}

async function load(page: Page, username: string, state: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [state, state.lastAt, username]) }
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
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}
function response(page: Page) {
  return page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
}
async function open(page: Page) {
  await page.getByRole('article', { name: 'Production plan 1', exact: true }).getByRole('button', { name: 'Queue plan', exact: true }).click()
  return page.getByRole('dialog', { name: 'Queue Supply batch', exact: true })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('reviews and cancels without commands, then appends the whole plan while preserving partial paused work and pending output', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  initial.equipment = Array.from({ length: inventoryCapacity(initial) - 2 }, (_, index) => ({
    id: 'queue-browser-full-' + index, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
  }))
  initial.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, initial)
  const before = await state(page), sent = requests(page)
  for (const worker of ['tender', initial.buds[1].id]) {
    expect(before.activities[worker].status).toBe('paused')
    expect(before.activities[worker].remainingMs).toBeGreaterThan(0)
    expect(before.activities[worker].remainingMs).toBeLessThan(before.activities[worker].durationMs)
  }
  expect(before.pendingRewards).toEqual(initial.pendingRewards)
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  const replacement = page.getByRole('dialog', { name: 'Apply Supply batch', exact: true })
  await expect(replacement).toContainText('Unfinished cycle progress is discarded.')
  await replacement.getByRole('button', { name: 'Cancel', exact: true }).click()
  let dialog = await open(page)
  await expect(dialog).toContainText('Worker: Tender')
  await expect(dialog).toContainText('Paused work stays paused')
  await expect(dialog.getByRole('region', { name: 'Current work kept', exact: true })).toContainText('Scrap · 6 cycles')
  await expect(dialog.getByRole('region', { name: 'Existing queued orders', exact: true })).toContainText('Fiber · 3 cycles')
  const saved = dialog.getByRole('region', { name: 'Saved orders to append', exact: true })
  await expect(saved).toContainText('Capture Kit · 2 cycles')
  await expect(saved).toContainText('Scrap Blade · 1 cycle · Maker signature')
  await expect(dialog.getByRole('region', { name: 'Resulting queued orders', exact: true })).toContainText('1 existing + 2 saved = 3 of 5 waiting slots.')
  await saved.locator('summary').filter({ hasText: /^Plan materials$/ }).first().click()
  await expect(saved.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 6 · Owned 30 · Use from stock 6 · Missing 0')
  await dialog.getByRole('button', { name: 'Refresh queue preview', exact: true }).click()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queue-plan-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expect(canceled.productionPlans).toEqual(before.productionPlans)
  expect(canceled.productionSetups).toEqual(before.productionSetups)

  dialog = await open(page)
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  const confirmed = await confirming
  expect(confirmed.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await confirmed.json()).state as PlayerView
  expect(sent.map(entry => entry.command.type)).toEqual(['queueProductionPlan'])
  expect(sent[0].command).toMatchObject({ slot: 0, workerId: 'tender' })
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: appended })
  expect(queued.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.pendingRewards).toEqual(before.pendingRewards)
  expect(queued.productionPlans).toEqual(before.productionPlans)
  expect(queued.productionSetups).toEqual(before.productionSetups)
  await page.reload()
  expect((await state(page)).activities).toEqual(queued.activities)
  await expect(slot.getByRole('heading', { name: 'Supply batch', exact: true })).toBeVisible()
  await noOverflow(page)
})

test('keeps source and tail reviews captured until an explicit read-only refresh', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  const revised: ProductionPlan = { name: 'Supply batch', orders: [
    { kind: 'craft', recipeId: 'capture-kit', count: 4 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
  ] }
  await post(page, { type: 'authorProductionPlan', slot: 0, plan: revised, expected: JSON.stringify(before.productionPlans![0]) })
  await expect(dialog.getByRole('alert')).toContainText('saved plan or configured work changed', { timeout: 15_000 })
  await expect(dialog.getByRole('button', { name: 'Confirm queueing', exact: true })).toBeDisabled()
  const saved = dialog.getByRole('region', { name: 'Saved orders to append', exact: true })
  await expect(saved).toContainText('Capture Kit · 2 cycles')
  await expect(saved).not.toContainText('Capture Kit · 4 cycles')
  await dialog.getByRole('button', { name: 'Refresh queue preview', exact: true }).click()
  await expect(saved).toContainText('Capture Kit · 4 cycles')
  await expect(dialog.getByRole('button', { name: 'Confirm queueing', exact: true })).toBeEnabled()
  const competing = await post(page, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
  await expect(dialog.getByRole('alert')).toContainText('saved plan or configured work changed', { timeout: 15_000 })
  await expect(dialog.getByRole('region', { name: 'Resulting queued orders', exact: true })).toContainText('1 existing + 2 saved = 3 of 5 waiting slots.')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queue-plan-stale-review.png') })
  await dialog.getByRole('button', { name: 'Refresh queue preview', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Existing queued orders', exact: true })).toContainText('Capture Kit · 1 cycle')
  await expect(dialog.getByRole('region', { name: 'Resulting queued orders', exact: true })).toContainText('2 existing + 2 saved = 4 of 5 waiting slots.')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.activities).toEqual(competing.activities)
  expect(after.productionPlans).toEqual([revised, before.productionPlans![1]])
  expect(after.inventory).toEqual(before.inventory)
})

test('the server refuses an in-flight stale confirmation atomically and a refreshed review can append once', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  let competing: PlayerView | undefined
  // The original UI request is held before reaching the real server. A genuine second
  // writer changes its tail, so authoritative validation must reject the old snapshot.
  await page.route('**/api/command', async route => {
    competing = await post(page, { type: 'queueActivity', order: { kind: 'craft', recipeId: 'capture-kit', count: 1 } })
    await route.continue()
  }, { times: 1 })
  const rejecting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  const rejected = await rejecting
  expect(rejected.status()).toBe(409)
  const refusal = await rejected.json()
  expect(refusal.message).toBe('This saved plan or configured work changed. Refresh the queue preview and confirm again.')
  expect(refusal.state.activities).toEqual(competing!.activities)
  expect(refusal.state.activities.tender.queue).toEqual([tail, { kind: 'craft', recipeId: 'capture-kit', count: 1 }])
  expect(refusal.state.inventory).toEqual(before.inventory)
  await expect(dialog.getByRole('alert')).toContainText('Refresh the queue preview')
  await expect(dialog.getByRole('button', { name: 'Confirm queueing', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('queue-plan-server-refusal.png') })
  await dialog.getByRole('button', { name: 'Refresh queue preview', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Resulting queued orders', exact: true })).toContainText('2 existing + 2 saved = 4 of 5 waiting slots.')
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await accepted.json()).state as PlayerView
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [
    tail, { kind: 'craft', recipeId: 'capture-kit', count: 1 }, { kind: 'craft', recipeId: 'capture-kit', count: 2 },
    { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
  ] })
  expect(queued.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(queued.productionPlans).toEqual(before.productionPlans)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueProductionPlan', 'queueProductionPlan'])
  await noOverflow(page)
})

test('explains finite queue limits and uses the explicit eligible Bud without replacing Tender work', async ({ page }) => {
  const username = await register(page), initial = fixture(username)
  initial.productionPlans = [structuredClone(plan),
    { name: 'Continuous kits', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: null }] },
    { name: 'Six orders', orders: [plan.orders[0], plan.orders[1], plan.orders[0], plan.orders[1], plan.orders[0], plan.orders[1]] },
  ]
  await load(page, username, initial)
  const sent = requests(page)
  const plans = page.getByRole('region', { name: 'Production plans', exact: true })
  const slot = plans.getByRole('article', { name: 'Production plan 1', exact: true })
  const continuous = plans.getByRole('article', { name: 'Production plan 2', exact: true })
  const six = plans.getByRole('article', { name: 'Production plan 3', exact: true })
  await expect(continuous.getByRole('button', { name: 'Queue plan', exact: true })).toBeDisabled()
  await expect(continuous).toContainText('Queued orders need a finite cycle count.')
  await expect(continuous.getByRole('button', { name: 'Apply plan', exact: true })).toBeEnabled()
  await expect(six.getByRole('button', { name: 'Queue plan', exact: true })).toBeDisabled()
  await expect(six).toContainText('This work queue is full.')
  await expect(six.getByRole('button', { name: 'Apply plan', exact: true })).toBeEnabled()
  const worker = initial.buds[0].id
  await plans.getByRole('combobox', { name: 'Plan worker', exact: true }).selectOption(worker)
  await expect(slot).toContainText('Start an activity before queuing another.')
  await expect(slot.getByRole('button', { name: 'Queue plan', exact: true })).toBeDisabled()
  await post(page, { type: 'startActivity', workerId: worker, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  const before = await post(page, { type: 'pauseActivity', workerId: worker })
  await expect(slot.getByRole('button', { name: 'Queue plan', exact: true })).toBeEnabled({ timeout: 15_000 })
  const dialog = await open(page)
  await expect(dialog).toContainText('Worker: Pebbleback')
  await expect(dialog.getByRole('region', { name: 'Resulting queued orders', exact: true })).toContainText('0 existing + 2 saved = 2 of 5 waiting slots.')
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await accepted.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'queueProductionPlan', slot: 0, workerId: worker })
  expect(queued.activities[worker]).toEqual({ ...before.activities[worker], queue: [
    { kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true },
  ] })
  expect(queued.activities.tender).toEqual(before.activities.tender)
  expect(queued.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.productionPlans).toEqual(before.productionPlans)
  await noOverflow(page)
})

test('ordinary running cycles remain confirmable and keep their original deadline cadence', async ({ page }) => {
  const username = await register(page), initial = fixture(username, false)
  await load(page, username, initial)
  await page.evaluate(() => { window.location.hash = '#mining' })
  await expect(page.getByRole('heading', { name: 'Mining', level: 1 })).toBeVisible()
  const cycle = page.locator('[aria-label="Tender activity"] .cycle')
  const initialCountText = (await cycle.textContent())?.match(/[\d,]+ left/)?.[0]
  expect(initialCountText).toBeTruthy()
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await expect.poll(async () => (await state(page)).activities.tender.remainingCount, { timeout: 15_000 }).toBeLessThan(before.activities.tender.remainingCount!)
  // The modal makes the live activity inert, so use its rendered DOM to prove page polling caught up.
  await expect(cycle).not.toContainText(initialCountText!, { timeout: 15_000 })
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Confirm queueing', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  const queued = (await accepted.json()).state as PlayerView
  expect(queued.activities.tender).toMatchObject({ order: { kind: 'gather', nodeId: 'earth-scrap', count: 1_000 }, status: 'running', durationMs: 4_000, queue: appended })
  expect(queued.activities.tender.remainingCount).toBeLessThan(before.activities.tender.remainingCount!)
  expect((queued.activities.tender.nextAt! - before.activities.tender.nextAt!) % 4_000).toBe(0)
  expect(queued.inventory['capture-kit']).toBeUndefined()
  expect(queued.equipment).toEqual(before.equipment)
  expect(queued.productionPlans).toEqual(before.productionPlans)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueProductionPlan'])
})

test('recovers a lost queue response through visible Cancel and Retry action without appending twice', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  let committed: PlayerView | undefined
  // The real PostgreSQL command commits. Only its response delivery is lost.
  await page.route('**/api/command', async route => {
    expect(route.request().postDataJSON().command.type).toBe('queueProductionPlan')
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state as PlayerView
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Confirm queueing', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('close this dialog')
  expect(committed!.activities.tender).toEqual({ ...before.activities.tender, queue: appended })
  expect((await state(page)).activities).toEqual(committed!.activities)
  await expect(dialog.getByRole('button', { name: 'Confirm queueing', exact: true })).toBeDisabled()
  // Touch/narrow users must have this visible recovery path; Escape is not a substitute.
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('queue-plan-lost-response.png') })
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
  expect(recovered.activities.tender).toEqual({ ...before.activities.tender, queue: appended })
  expect(recovered.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
  expect(recovered.inventory).toEqual(before.inventory)
  expect(recovered.pendingRewards).toEqual(before.pendingRewards)
  expect(recovered.productionPlans).toEqual(before.productionPlans)
  await noOverflow(page)
})
