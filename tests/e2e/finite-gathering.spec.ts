import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const scrap: ProductionOrder = { kind: 'gather', nodeId: 'earth-scrap', count: 3 }
const quartz: ProductionOrder = { kind: 'gather', nodeId: 'glass-quartz', count: 2 }
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `fg_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Finite gathering browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string) {
  let state = progressedFixture(name, Date.now() - 1_500)
  state.formation = []
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [kit] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [kit] }] }))
  state = run(state, { type: 'startActivity', order: kit })
  state = run(state, { type: 'queueActivity', order: scrap })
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
  } finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#mining' })
  await expect(page.getByRole('heading', { name: 'Mining', level: 1 })).toBeVisible()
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
async function open(page: Page, nodeId = 'earth-scrap', count = 3, workerId = 'tender', placement: 'replace' | 'queue' = 'replace') {
  await page.getByRole('button', { name: 'Prepare gathering', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Prepare Mining gathering', exact: true })
  await dialog.getByRole('combobox', { name: 'Gathering node', exact: true }).selectOption(nodeId)
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption(workerId)
  await dialog.getByRole('spinbutton', { name: 'Gathering cycles', exact: true }).fill(String(count))
  await dialog.getByRole('combobox', { name: 'Gathering placement', exact: true }).selectOption(placement)
  return dialog
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectSaved(kept: PlayerView, before: PlayerView) {
  expect(kept.productionPlans).toEqual(before.productionPlans)
  expect(kept.productionSetups).toEqual(before.productionSetups)
}

test('prepares, compares and cancels without commands, then appends exact gathering while keeping partial pause, pending output and every saved slot', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `fg-browser-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  let dialog = await open(page, 'glass-quartz', 2)
  const preview = dialog.getByRole('region', { name: 'Finite gathering preview', exact: true })
  await expect(preview).toContainText('Unfinished cycle progress is discarded.')
  await expect(dialog).toContainText('Quantities are work cycles, not an inventory target.')
  await dialog.getByRole('combobox', { name: 'Gathering placement', exact: true }).selectOption('queue')
  await expect(preview).toContainText('Keeps Capture Kit and its 1 waiting orders.')
  await expect(preview).toContainText('1 existing + 1 gathering = 2 of 5 waiting slots.')
  await expect(preview).toContainText('Queueing does not start or resume work.')
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this queue$/ }).click()
  const comparison = dialog.getByRole('region', { name: 'Worker comparison for this queue', exact: true })
  await expect(comparison.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Keeps Capture Kit and 1 existing queued orders.')
  await expect(comparison).not.toContainText('Replaces')
  // Observe an ordinary app polling response, not a substituted state update.
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('combobox', { name: 'Gathering node', exact: true })).toHaveValue('glass-quartz')
  await expect(dialog.getByRole('combobox', { name: 'Gathering worker', exact: true })).toHaveValue('tender')
  await expect(dialog.getByRole('spinbutton', { name: 'Gathering cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('combobox', { name: 'Gathering placement', exact: true })).toHaveValue('queue')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('finite-gathering-queue-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(canceled, before)

  dialog = await open(page, 'glass-quartz', 2, 'tender', 'queue')
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Queue finite gathering', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await reply.json()).state as PlayerView
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'queueActivity', workerId: 'tender', order: quartz }])
  expect(queued.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [scrap, quartz] } })
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(queued, before)
  await page.reload()
  const reloaded = await state(page)
  expect(reloaded.activities).toEqual(queued.activities)
  expectSaved(reloaded, before)
  await noOverflow(page)
})

test('starts an exact finite Tender order, completes ordinary output, and retains one-click continuous gathering', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await expect(dialog.getByRole('region', { name: 'Finite gathering preview', exact: true })).toContainText('Replaces Capture Kit and its 1 queued orders.')
  await page.screenshot({ path: info.outputPath('finite-gathering-replacement-preview.png') })
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Start finite gathering', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const started = (await reply.json()).state as PlayerView
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'startActivity', workerId: 'tender', order: scrap }])
  expect(started.activities.tender).toMatchObject({ order: scrap, remainingCount: 3, remainingMs: 4_000, durationMs: 4_000, queue: [] })
  expect(started.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expect(started.inventory).toEqual(before.inventory)
  expectSaved(started, before)
  await page.reload()
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 25_000, intervals: [300] }).toBe('complete')
  const complete = await state(page)
  expect(complete.inventory.scrap).toBe(66) // Three cycles with the existing +1 tool bonus.
  expect(complete.stats.gathered).toBe(before.stats.gathered + 6)
  expect(complete.xp.Mining).toBe(before.xp.Mining + 24)
  expect(complete.activities.tender.remainingCount).toBe(0)
  await page.evaluate(() => { window.location.hash = '#mining' })
  const continuousButton = page.getByRole('button', { name: 'Gather Scrap', exact: true })
  // API inspection can observe completion before the app's next ordinary polling response.
  await expect(continuousButton).toHaveAttribute('aria-pressed', 'false')
  const continuousResponse = response(page)
  await continuousButton.click()
  const continuous = (await (await continuousResponse).json()).state as PlayerView
  expect(sent.at(-1)?.command).toEqual({ type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap' } })
  expect(continuous.activities.tender).toMatchObject({ order: { kind: 'gather', nodeId: 'earth-scrap' }, remainingCount: null, status: 'running' })
  expectSaved(continuous, before)
  await noOverflow(page)
})

test('explicitly starts an eligible Bud, shows displacement, and then queues same-skill gathering without changing the Tender', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username)
  original = run(original, { type: 'startActivity', workerId: original.buds[1].id, order: scrap })
  original = run(original, { type: 'pauseActivity', workerId: original.buds[1].id })
  await load(page, username, original)
  const before = await state(page), workerId = original.buds[0].id, sent = requests(page)
  let dialog = await open(page, 'glass-quartz', 2, workerId)
  await expect(dialog.getByRole('region', { name: 'Finite gathering preview', exact: true })).toContainText('Also unassigns Coilbit from this skill.')
  let confirming = response(page)
  await dialog.getByRole('button', { name: 'Start finite gathering', exact: true }).click()
  let reply = await confirming
  expect(reply.status()).toBe(200)
  const started = (await reply.json()).state as PlayerView
  expect(started.activities[workerId]).toMatchObject({ order: quartz, remainingCount: 2, queue: [] })
  expect(started.activities[original.buds[1].id]).toBeUndefined()
  expect(started.activities.tender).toEqual(before.activities.tender)
  const paused = await post(page, { type: 'pauseActivity', workerId })
  dialog = await open(page, 'earth-scrap', 3, workerId, 'queue')
  await expect(dialog.getByRole('button', { name: 'Queue finite gathering', exact: true })).toBeEnabled()
  confirming = response(page)
  await dialog.getByRole('button', { name: 'Queue finite gathering', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const queued = (await reply.json()).state as PlayerView
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'startActivity', workerId, order: quartz }, { type: 'queueActivity', workerId, order: scrap }])
  expect(queued.activities[workerId]).toEqual({ ...paused.activities[workerId], queue: [scrap] })
  expect(queued.activities.tender).toEqual(before.activities.tender)
  expectSaved(queued, before)
  await noOverflow(page)
})

test('refuses invalid counts, locked nodes and ineligible workers without issuing a command', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  original.xp.Mining = 0
  original.formation = [original.buds[0].id]
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  const cycles = dialog.getByRole('spinbutton', { name: 'Gathering cycles', exact: true })
  for (const value of ['', '0', '1.5', '10001']) {
    await cycles.fill(value)
    await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeDisabled()
    await expect(dialog).toContainText('Choose a whole number of cycles from 1 to 10,000.')
  }
  await cycles.fill('10000')
  await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeEnabled()
  await dialog.getByRole('combobox', { name: 'Gathering node', exact: true }).selectOption('glass-quartz')
  await expect(dialog).toContainText('Requires Mining level 10.')
  await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Gathering node', exact: true }).selectOption('earth-scrap')
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption(original.buds[0].id)
  await expect(dialog).toContainText('Remove this Bud from the battle formation first.')
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption(original.buds[2].id)
  await expect(dialog).toContainText('This Bud lacks the required work aptitude.')
  await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  await noOverflow(page)
})

test('keeps choices during real ownership and queue changes, and refuses continuous, full, cross-skill and unavailable-worker requests', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  original = run(original, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap' } })
  original = run(original, { type: 'pauseActivity' })
  original = run(original, { type: 'startActivity', workerId: original.buds[0].id, order: kit })
  original = run(original, { type: 'pauseActivity', workerId: original.buds[0].id })
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, 'glass-quartz', 7, 'tender', 'queue')
  await expect(dialog).toContainText('Choose a finite order before adding to its queue.')
  await expect(dialog.getByRole('button', { name: 'Queue finite gathering', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption(original.buds[0].id)
  await expect(dialog).toContainText('A Bud’s queue stays within its assigned skill.')
  await expect(dialog.getByRole('button', { name: 'Queue finite gathering', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption('tender')
  await post(page, { type: 'startActivity', order: kit })
  await post(page, { type: 'pauseActivity' })
  for (let index = 0; index < 5; index++) await post(page, { type: 'queueActivity', order: scrap })
  await expect(dialog).toContainText('This work queue is full.', { timeout: 15_000 })
  await expect(dialog.getByRole('button', { name: 'Queue finite gathering', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('combobox', { name: 'Gathering node', exact: true })).toHaveValue('glass-quartz')
  await expect(dialog.getByRole('spinbutton', { name: 'Gathering cycles', exact: true })).toHaveValue('7')
  await dialog.getByRole('combobox', { name: 'Gathering placement', exact: true }).selectOption('replace')
  await dialog.getByRole('combobox', { name: 'Gathering worker', exact: true }).selectOption(original.buds[4].id)
  await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeEnabled()
  await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: original.buds[4].id }, quantity: 1, unitPrice: 10 })
  await expect(dialog).toContainText('This Bud is unavailable.', { timeout: 15_000 })
  await expect(dialog.getByRole('combobox', { name: 'Gathering worker', exact: true })).toHaveValue(original.buds[4].id)
  await expect(dialog.getByRole('combobox', { name: 'Gathering node', exact: true })).toHaveValue('glass-quartz')
  await expect(dialog.getByRole('spinbutton', { name: 'Gathering cycles', exact: true })).toHaveValue('7')
  await expect(dialog.getByRole('button', { name: 'Start finite gathering', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('finite-gathering-unavailable-worker.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  await noOverflow(page)
})

test('allows local cancellation after a committed response is lost and uses the existing same-ID retry without appending twice', async ({ page }) => {
  const username = await register(page)
  await load(page, username, fixture(username))
  const before = await state(page), sent = requests(page), dialog = await open(page, 'glass-quartz', 2, 'tender', 'queue')
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Queue finite gathering', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  const after = await state(page)
  expect(after.activities.tender).toEqual({ ...before.activities.tender, queue: [scrap, quartz] })
  expect(after.activities[before.buds[1].id]).toEqual(before.activities[before.buds[1].id])
  expectSaved(after, before)
  await noOverflow(page)
})
