import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const defaultKit = { kind: 'craft', recipeId: 'capture-kit' } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 2 } as const
const quartz = { kind: 'gather', nodeId: 'glass-quartz', count: 1 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 2 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `qty_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queued quantity browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string, paused = true, at = Date.now() - (paused ? 3_000 : 0)) {
  let state = progressedFixture(name, at)
  state.formation = []
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [blade] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [quartz] }] }))
  state.presets = [0, 1, 2].map(index => ({ name: `Keep preset ${index}`, budIds: [state.buds[2].id], weapon: null, armor: null }))
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { ...fiber, count: 4 } })
  state = run(state, { type: 'queueActivity', workerId: state.buds[1].id, order: fiber })
  state = run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
  state = run(state, { type: 'startActivity', workerId: 'tender', order: { ...scrap, count: 6 } })
  for (const order of [defaultKit, blade, quartz]) state = run(state, { type: 'queueActivity', workerId: 'tender', order })
  return paused ? run(state, { type: 'pauseActivity', workerId: 'tender' }, at + 1_000) : state
}
async function load(page: Page, username: string, value: GameState, route = '#mining') {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(hash => { window.location.hash = hash }, route)
  await expect(page.getByRole('button', { name: /^Edit .+ quantity$/ }).first()).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state
}
async function post(page: Page, command: GameCommand | WorldCommand) {
  const reply = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state as PlayerView
}
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
const response = (page: Page) => page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
async function open(page: Page, name: string, index: number, worker = 'Tender') {
  const list = page.getByRole('list', { name: `${worker} queue`, exact: true })
  await list.locator(':scope > li').nth(index).getByRole('button', { name: `Edit ${name} quantity`, exact: true }).click()
  return page.getByRole('dialog', { name: 'Edit queued quantity', exact: true })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectOutsideActivities(actual: PlayerView, original: GameState) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect({ ...actual, activities: reconciled.activities }).toEqual(reconciled)
}
function expectSaved(actual: PlayerView, original: PlayerView) {
  expect(actual.productionPlans).toEqual(original.productionPlans)
  expect(actual.productionSetups).toEqual(original.productionSetups)
  expect(actual.presets).toEqual(original.presets)
}

test('previews and cancels a full-queue maker edit without commands, then saves one exact quantity while keeping partial pause, pending output and saved intent', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  original = run(original, { type: 'queueActivity', workerId: 'tender', order: scrap })
  const waitingPatrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
  original = run(original, { type: 'queueActivity', workerId: 'tender', order: waitingPatrol })
  original.inventory = { scrap: 1, fiber: 1 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `quantity-browser-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  await expect(page.getByRole('list', { name: 'Tender queue', exact: true }).locator(':scope > li').last().getByRole('button', { name: /^Edit .+ quantity$/ })).toHaveCount(0)
  let dialog = await open(page, 'Scrap Blade', 1)
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('region', { name: 'Queued quantity preview', exact: true })).toContainText('Waiting position 2 · Original quantity 2 cycles.')
  await expect(dialog).toContainText('Maker signature is kept.')
  for (const count of ['', '0', '1.5', '10001']) {
    await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill(count)
    await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeDisabled()
  }
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('10000')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeEnabled()
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = dialog.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(materials).toContainText('Scrap ×16 · 1 owned')
  await expect(materials).toContainText('Fiber ×4 · 1 owned')
  await expect(materials.getByRole('link')).toHaveCount(0)
  await expect(dialog).toContainText('Material shortages do not prevent this edit.')
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeEnabled()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queued-quantity-material-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  dialog = await open(page, 'Scrap Blade', 1)
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('2')
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const edited = (await reply.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'editQueuedProductionCount', workerId: 'tender', index: 1, count: 4 })
  const command = sent[0].command as Extract<GameCommand, { type: 'editQueuedProductionCount' }>
  expect(JSON.parse(command.expected)).toEqual({ workerId: 'tender', index: 1, work: { order: before.activities.tender.order, queue: before.activities.tender.queue } })
  expect(edited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [defaultKit, { ...blade, count: 4 }, quartz, scrap, waitingPatrol] } })
  expectOutsideActivities(edited, original)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Tender queue', exact: true }).locator(':scope > li').nth(1)).toContainText('Scrap Blade × 4')
  expect((await state(page)).activities).toEqual(edited.activities)
  await noOverflow(page)
})

test('keeps a draft through real running progress, edits an omitted crafting count of one, and executes exactly the revised finite quantity', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username, false)
  original = run(original, { type: 'removeQueued', workerId: 'tender', index: 2, expected: queueActionSnapshot(original, 'tender', { type: 'removeQueued', index: 2 }) })
  original = run(original, { type: 'removeQueued', workerId: 'tender', index: 1, expected: queueActionSnapshot(original, 'tender', { type: 'removeQueued', index: 1 }) })
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, 'Capture Kit', 0)
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('1')
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('2')
  await expect.poll(async () => (await state(page)).stats.gathered, { timeout: 10_000, intervals: [250] }).toBeGreaterThan(original.stats.gathered)
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const edited = (await reply.json()).state as PlayerView
  const reconciled = publicState(advance(original, edited.lastAt).state)
  expect(edited.activities).toEqual({ ...reconciled.activities, tender: { ...reconciled.activities.tender, queue: [{ ...defaultKit, count: 2 }] } })
  expectOutsideActivities(edited, original)
  expect(edited.activities.tender.remainingCount).toBeLessThan(6)
  expect(edited.activities.tender.order).toEqual({ ...scrap, count: 6 })
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 40_000, intervals: [300] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...defaultKit, count: 2 }, remainingCount: 0, queue: [] })
  expect(complete.inventory.scrap).toBe(66) // Six ×2 gathering output, then two ×3 input consumption.
  expect(complete.inventory['capture-kit']).toBe(2)
  expect(complete.stats.gathered).toBe(original.stats.gathered + 12)
  expect(complete.stats.crafted).toBe(original.stats.crafted + 2)
  expect(complete.xp.Crafting).toBe(original.xp.Crafting + 24)
  expect(complete.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
  expectSaved(complete, original)
  expect(sent.map(entry => entry.command.type)).toEqual(['editQueuedProductionCount'])
  await noOverflow(page)
})

test('requires explicit reopening after a polled reorder and rejects a true in-flight changed-position save without editing its replacement', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  let dialog = await open(page, 'Scrap Blade', 1)
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
  const reordered = await post(page, { type: 'moveQueued', workerId: 'tender', index: 2, to: 0, expected: queueActionSnapshot(original, 'tender', { type: 'moveQueued', index: 2, to: 0 }) })
  await expect(dialog.getByRole('alert')).toContainText('This queued work changed since the editor opened.')
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('queued-quantity-config-conflict.png') })
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(reordered.activities)
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  dialog = await open(page, 'Quartz', 0)
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('1')
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
  let raced: PlayerView | undefined
  await page.route('**/api/command', async route => {
    raced = await post(page, { type: 'moveQueued', workerId: 'tender', index: 0, to: 1, expected: queueActionSnapshot(reordered, 'tender', { type: 'moveQueued', index: 0, to: 1 }) })
    await route.continue()
  }, { times: 1 })
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(409)
  expect((await reply.json()).message).toBe('This queued work changed. Close and reopen the quantity editor before saving.')
  await expect(dialog).toContainText('The quantity change was not confirmed.')
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeDisabled()
  expect((await state(page)).activities).toEqual(raced!.activities)
  expect((await state(page)).activities.tender.queue).toEqual([defaultKit, quartz, blade])
  expect(sent).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  dialog = await open(page, 'Quartz', 1)
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('1')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await noOverflow(page)
})

test('edits the explicit owned Bud queue and retains its draft when real stop and escrow commands remove the worker', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, '#woodcutting')
  const before = await state(page), sent = requests(page), workerId = original.buds[1].id
  let dialog = await open(page, 'Fiber', 0, 'Coilbit')
  await expect(dialog.getByRole('region', { name: 'Queued quantity preview', exact: true })).toContainText('Coilbit')
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('3')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await expect(dialog.getByRole('region', { name: 'Material dependency preview', exact: true })).toContainText('Gathering needs no recipe ingredients.')
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const edited = (await reply.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'editQueuedProductionCount', workerId, index: 0, count: 3 })
  expect(edited.activities).toEqual({ ...before.activities, [workerId]: { ...before.activities[workerId], queue: [{ ...fiber, count: 3 }] } })
  expectOutsideActivities(edited, original)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Coilbit queue', exact: true })).toContainText('Fiber × 3')
  expect((await state(page)).activities).toEqual(edited.activities)
  dialog = await open(page, 'Fiber', 0, 'Coilbit')
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
  await post(page, { type: 'stopActivity', workerId })
  await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: workerId }, quantity: 1, unitPrice: 10 })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Unavailable worker')
  await expect(dialog).toContainText('This queued work changed since the editor opened.')
  await expect(dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeDisabled()
  const removed = await state(page)
  expect(removed.activities[workerId]).toBeUndefined()
  expect(removed.buds.some(bud => bud.id === workerId)).toBe(false)
  expect(removed.activities.tender).toEqual(before.activities.tender)
  expectSaved(removed, before)
  expect(sent).toHaveLength(1) // Only the deliberate quantity save; API stop/list do not turn inspection into a save.
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await noOverflow(page)
})

test('edits the sole production tail of a paused completed patrol, then releases pending output and completes exactly two crafts', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username, true, Date.now() - 14_000)
  original.xp.Melee = xpForLevel(25, 'tender')
  original.xp.Vitality = xpForLevel(25, 'tender')
  original.inventory = { scrap: 9, 'trail-stew': 1, 'capture-kit': 1 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 3 }, (_, index) => ({ id: `quantity-tail-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original = run(original, { type: 'startActivity', workerId: 'tender', order: { kind: 'battle', zoneId: 'earth', count: 1 } })
  original = run(original, { type: 'queueActivity', workerId: 'tender', order: defaultKit })
  original = advance(original, original.lastAt + 12_000).state
  original = run(original, { type: 'pauseActivity', workerId: 'tender' })
  await load(page, username, original, '#combat')
  const before = await state(page), sent = requests(page), dialog = await open(page, 'Capture Kit', 0)
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('2')
  await expect(dialog.getByRole('button', { name: 'Save quantity', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('queued-quantity-pending-tail.png') })
  let saving = response(page)
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const edited = (await reply.json()).state as PlayerView
  expect(edited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [{ ...defaultKit, count: 2 }] } })
  expectOutsideActivities(edited, original)
  expect(edited.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 1 }, gear: [] } })
  await page.evaluate(() => { window.location.hash = '#inventory' })
  await page.getByRole('button', { name: 'Inspect Trail Stew', exact: true }).click()
  saving = response(page)
  await page.getByRole('button', { name: 'Eat Trail Stew', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const freed = (await reply.json()).state as PlayerView
  expect(freed.pendingRewards).toEqual({})
  expect(freed.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, queue: [{ ...defaultKit, count: 2 }] })
  await page.evaluate(() => { window.location.hash = '#combat' })
  saving = response(page)
  await page.getByRole('region', { name: 'Active patrol', exact: true }).getByRole('button', { name: 'Resume patrol', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 20_000, intervals: [300] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...defaultKit, count: 2 }, remainingCount: 0, status: 'complete', queue: [] })
  expect(complete.inventory).toEqual({ scrap: 3, 'capture-kit': 3, 'portal-dust': 1 })
  expect(complete.stats.battles).toBe(before.stats.battles)
  expect(complete.stats.crafted).toBe(before.stats.crafted + 2)
  expect(complete.lastEncounter).toEqual(before.lastEncounter)
  expectSaved(complete, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['editQueuedProductionCount', 'eat', 'resumeActivity'])
  await noOverflow(page)
})

test('cancels locally after a committed quantity response is lost and retries the same command without a conflicting second edit', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, 'Capture Kit', 0)
  await dialog.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('3')
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Save quantity', exact: true }).click()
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
  const edited = (await reply.json()).state as PlayerView
  expect(edited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [{ ...defaultKit, count: 3 }, blade, quartz] } })
  expectOutsideActivities(edited, original)
  expect((await state(page)).activities).toEqual(edited.activities)
  await noOverflow(page)
})
