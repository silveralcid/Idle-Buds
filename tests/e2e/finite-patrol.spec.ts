import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { advance, applyCommand, createPlayer, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ZoneId } from '../../src/game/types.ts'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const patrol = { kind: 'battle', zoneId: 'earth', count: 2 } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 4 } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `fp_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Finite patrol browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string, startAt = Date.now() - 3_000) {
  let state = progressedFixture(name, startAt)
  state.formation = []
  state.xp.Melee = xpForLevel(25, 'tender')
  state.xp.Vitality = xpForLevel(25, 'tender')
  state.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  state.inventory = { scrap: 60, fiber: 8 }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [kit] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [scrap] }] }))
  state.presets = [0, 1, 2].map(index => ({ name: `Keep preset ${index}`, budIds: [state.buds[2].id], weapon: null, armor: null }))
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
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#combat' })
  await expect(page.getByRole('heading', { name: 'Combat', level: 1 })).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state
}
async function post(page: Page, command: GameCommand) {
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
async function open(page: Page, zoneId: ZoneId = 'earth', count = 2, placement: 'replace' | 'queue' = 'replace') {
  await page.getByRole('button', { name: 'Prepare patrol', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Prepare patrol', exact: true })
  await dialog.getByRole('combobox', { name: 'Patrol zone', exact: true }).selectOption(zoneId)
  await dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true }).fill(String(count))
  await dialog.getByRole('combobox', { name: 'Patrol placement', exact: true }).selectOption(placement)
  return dialog
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectSaved(actual: PlayerView, original: PlayerView) {
  expect(actual.productionPlans).toEqual(original.productionPlans)
  expect(actual.productionSetups).toEqual(original.productionSetups)
  expect(actual.presets).toEqual(original.presets)
}
function expectOutsideActivities(actual: PlayerView, original: GameState) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect({ ...actual, activities: reconciled.activities }).toEqual(reconciled)
}

test('prepares and cancels without commands across polling, then appends and rearranges a patrol while preserving partial pause, pending output and saved intent', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `fp-browser-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  let dialog = await open(page, 'glassreach', 3)
  const preview = dialog.getByRole('region', { name: 'Finite patrol preview', exact: true })
  await expect(preview).toContainText('Replaces Capture Kit and its 1 queued orders. Unfinished cycle progress is discarded.')
  await expect(dialog).toContainText('Every encounter, including a defeat, uses one count.')
  await expect(dialog).toContainText('Queueing does not bind or reserve a saved formation preset.')
  await dialog.getByRole('combobox', { name: 'Patrol placement', exact: true }).selectOption('queue')
  await expect(preview).toContainText('Keeps Capture Kit and its 1 waiting orders.')
  await expect(preview).toContainText('1 existing + 1 patrol = 2 of 5 waiting slots.')
  await expect(preview).toContainText('Queueing does not start or resume work.')
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('combobox', { name: 'Patrol zone', exact: true })).toHaveValue('glassreach')
  await expect(dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true })).toHaveValue('3')
  await expect(dialog.getByRole('combobox', { name: 'Patrol placement', exact: true })).toHaveValue('queue')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('finite-patrol-queue-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expectOutsideActivities(canceled, original)
  expect(canceled.activities).toEqual(before.activities)

  dialog = await open(page, 'earth', 2, 'queue')
  let confirming = response(page)
  await dialog.getByRole('button', { name: 'Queue finite patrol', exact: true }).click()
  let reply = await confirming
  expect(reply.status()).toBe(200)
  const queued = (await reply.json()).state as PlayerView
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'queueActivity', workerId: 'tender', order: patrol }])
  expect(queued.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [scrap, patrol] } })
  expectOutsideActivities(queued, original)
  const work = page.getByRole('region', { name: 'Tender work before patrol', exact: true })
  const list = work.getByRole('list', { name: 'Tender queue', exact: true })
  await expect(list.locator(':scope > li')).toHaveCount(2)
  confirming = response(page)
  await list.getByRole('button', { name: 'Move Patrol · Earth up', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  expect(((await reply.json()).state as PlayerView).activities.tender.queue).toEqual([patrol, scrap])
  confirming = response(page)
  await list.getByRole('button', { name: 'Remove Scrap from queue', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const trimmed = (await reply.json()).state as PlayerView
  expect(trimmed.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [patrol] } })
  expectOutsideActivities(trimmed, original)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Tender queue', exact: true })).toContainText('Patrol · Earth × 2')
  expect((await state(page)).activities).toEqual(trimmed.activities)
  await noOverflow(page)
})

test('starts a fixed encounter count, preserves a real pause across reload, completes once and retains one-click continuous patrol and replay', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  await expect(dialog.getByRole('region', { name: 'Finite patrol preview', exact: true })).toContainText('Tender · Earth · 2 encounters')
  await page.screenshot({ path: info.outputPath('finite-patrol-replacement-preview.png') })
  let confirming = response(page)
  await dialog.getByRole('button', { name: 'Start finite patrol', exact: true }).click()
  let reply = await confirming
  expect(reply.status()).toBe(200)
  const started = (await reply.json()).state as PlayerView
  expect(started.activities.tender).toMatchObject({ order: patrol, remainingCount: 2, remainingMs: 12_000, durationMs: 12_000, queue: [] })
  expect(started.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expectOutsideActivities(started, original)
  const active = page.getByRole('region', { name: 'Active patrol', exact: true })
  await expect(active).toContainText('2 encounters remaining')
  confirming = response(page)
  await active.getByRole('button', { name: 'Pause patrol', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const paused = (await reply.json()).state as PlayerView
  expect(paused.activities.tender).toMatchObject({ status: 'paused', nextAt: null, remainingCount: 2 })
  expect(paused.activities.tender.remainingMs).toBeGreaterThan(0)
  expect(paused.activities.tender.remainingMs).toBeLessThan(12_000)
  await page.reload()
  await expect(active.getByRole('button', { name: 'Resume patrol', exact: true })).toBeVisible()
  expect((await state(page)).activities.tender).toEqual(paused.activities.tender)
  confirming = response(page)
  await active.getByRole('button', { name: 'Resume patrol', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const resumed = (await reply.json()).state as PlayerView
  expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt + paused.activities.tender.remainingMs)
  await expect.poll(async () => (await state(page)).stats.battles, { timeout: 20_000, intervals: [300] }).toBe(before.stats.battles + 1)
  await expect(active).toContainText('1 encounter remaining')
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 20_000, intervals: [300] }).toBe('complete')
  const complete = await state(page)
  expect(complete.stats.battles).toBe(before.stats.battles + 2)
  expect(complete.stats.wins).toBe(before.stats.wins + 2)
  expect(complete.coins).toBe(before.coins + 14)
  expect(complete.inventory['portal-dust']).toBe(2)
  expect(complete.lastEncounter?.capture.outcome).toBe('skipped')
  expectSaved(complete, before)
  await expect(active).toContainText('0 encounters remaining')
  await expect(active.getByRole('button', { name: 'Resume patrol', exact: true })).toHaveCount(0)
  await expect(active.getByRole('button', { name: 'Pause patrol', exact: true })).toHaveCount(0)
  const replay = page.getByRole('region', { name: 'Battle playback', exact: true })
  await expect(replay).toBeVisible()
  await replay.getByRole('combobox', { name: 'Playback speed', exact: true }).selectOption('4')
  await expect(replay.getByRole('button', { name: 'Replay', exact: true })).toBeVisible({ timeout: 10_000 })
  await replay.getByRole('button', { name: 'Replay', exact: true }).click()
  await replay.getByRole('button', { name: 'Pause playback', exact: true }).click()
  expect(sent.map(entry => entry.command.type)).toEqual(['startActivity', 'pauseActivity', 'resumeActivity'])
  const noQueue = await open(page, 'earth', 1, 'queue')
  await expect(noQueue.getByRole('button', { name: 'Queue finite patrol', exact: true })).toBeDisabled()
  await expect(noQueue).toContainText('Start an activity before queuing another.')
  await noQueue.getByRole('button', { name: 'Cancel', exact: true }).click()
  const continuous = page.getByRole('article', { name: 'Earth patrol', exact: true }).getByRole('button', { name: 'Patrol Earth', exact: true })
  await expect(continuous).toBeEnabled()
  confirming = response(page)
  await continuous.click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const restarted = (await reply.json()).state as PlayerView
  expect(sent.at(-1)?.command).toEqual({ type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
  expect(restarted.activities.tender).toMatchObject({ order: { kind: 'battle', zoneId: 'earth' }, remainingCount: null, status: 'running' })
  expectSaved(restarted, before)
  await expect(active).toContainText('Continuous patrol')
  await noOverflow(page)
})

test('pauses a completed encounter blocked on output, frees storage through ordinary eating, and resumes its waiting production without repeating the battle', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username, Date.now() - 14_000)
  original.inventory = { scrap: 1, 'trail-stew': 1 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `fp-recovery-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original = run(original, { type: 'startActivity', workerId: 'tender', order: { ...patrol, count: 1 } })
  original = run(original, { type: 'queueActivity', workerId: 'tender', order: scrap })
  original = advance(original, original.lastAt + 12_000).state
  expect(original.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 0, queue: [scrap] })
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  const active = page.getByRole('region', { name: 'Active patrol', exact: true })
  await expect(active).toContainText('Inventory full. Completed output is waiting.')
  await expect(active).toContainText('0 encounters remaining')
  await expect(active.getByRole('list', { name: 'Tender queue', exact: true })).toContainText('Scrap × 1')
  await page.screenshot({ path: info.outputPath('finite-patrol-earned-output.png') })
  let confirming = response(page)
  await active.getByRole('button', { name: 'Pause patrol', exact: true }).click()
  let reply = await confirming
  expect(reply.status()).toBe(200)
  await page.evaluate(() => { window.location.hash = '#inventory' })
  await page.getByRole('button', { name: 'Inspect Trail Stew', exact: true }).click()
  confirming = response(page)
  await page.getByRole('button', { name: 'Eat Trail Stew', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const freed = (await reply.json()).state as PlayerView
  expect(freed.pendingRewards).toEqual({})
  expect(freed.inventory).toEqual({ scrap: 1, 'portal-dust': 1 })
  expect(freed.activities.tender).toMatchObject({ status: 'paused', remainingCount: 0, nextAt: null, queue: [scrap] })
  await page.evaluate(() => { window.location.hash = '#combat' })
  confirming = response(page)
  await active.getByRole('button', { name: 'Resume patrol', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 10_000, intervals: [200] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: scrap, remainingCount: 0, queue: [], status: 'complete' })
  expect(complete.stats.battles).toBe(before.stats.battles)
  expect(complete.stats.wins).toBe(before.stats.wins)
  expect(complete.stats.gathered).toBe(before.stats.gathered + 3) // One cycle, +1 tool and +1 from the meal just eaten.
  expect(complete.inventory.scrap).toBe(4)
  expect(complete.coins).toBe(before.coins + 1)
  expect(complete.lastEncounter).toEqual(before.lastEncounter)
  expectSaved(complete, before)
  expect(complete.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expect(sent.map(entry => entry.command.type)).toEqual(['pauseActivity', 'eat', 'resumeActivity'])
  await expect(active).toHaveCount(0)
  await noOverflow(page)
})

test('refuses invalid counts, locked zones, idle, full and continuous queues while keeping choices during actual authority changes', async ({ page }) => {
  const username = await register(page), original = createPlayer(username, Date.now(), 'finite-patrol-browser-locked')
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, 'glassreach')
  await expect(dialog.getByRole('button', { name: 'Start finite patrol', exact: true })).toBeDisabled()
  await expect(dialog).toContainText('Meet this area’s combat or production requirement first.')
  await dialog.getByRole('combobox', { name: 'Patrol zone', exact: true }).selectOption('earth')
  for (const count of ['', '0', '1.5', '10001']) {
    await dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true }).fill(count)
    await expect(dialog.getByRole('button', { name: 'Start finite patrol', exact: true })).toBeDisabled()
    await expect(dialog).toContainText('Choose a whole number of encounters from 1 to 10,000.')
  }
  await dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true }).fill('10000')
  await expect(dialog.getByRole('button', { name: 'Start finite patrol', exact: true })).toBeEnabled()
  await dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true }).fill('2')
  await dialog.getByRole('combobox', { name: 'Patrol placement', exact: true }).selectOption('queue')
  await expect(dialog.getByRole('button', { name: 'Queue finite patrol', exact: true })).toBeDisabled()
  await expect(dialog).toContainText('Start an activity before queuing another.')
  expect(sent).toEqual([])
  await post(page, { type: 'startActivity', workerId: 'tender', order: kit })
  for (let index = 0; index < 5; index++) await post(page, { type: 'queueActivity', workerId: 'tender', order: scrap })
  await expect(dialog).toContainText('This work queue is full.')
  await expect(dialog.getByRole('button', { name: 'Queue finite patrol', exact: true })).toBeDisabled()
  await post(page, { type: 'startActivity', workerId: 'tender', order: { kind: 'battle', zoneId: 'earth' } })
  await expect(dialog).toContainText('Choose a finite order before adding to its queue.')
  await expect(dialog.getByRole('combobox', { name: 'Patrol zone', exact: true })).toHaveValue('earth')
  await expect(dialog.getByRole('spinbutton', { name: 'Patrol encounters', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('combobox', { name: 'Patrol placement', exact: true })).toHaveValue('queue')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  // API requests above change authority; the local draft contributes no additional request.
  expect(sent).toEqual([])
  await noOverflow(page)
})

test('executes a default finite craft, a queued patrol and a separately queued craft using visible controls in both directions', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username)
  original.inventory = { scrap: 9 }
  original = run(original, { type: 'startActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit' } })
  original = run(original, { type: 'pauseActivity', workerId: 'tender' }, original.lastAt + 1_000)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, 'earth', 1, 'queue')
  await expect(dialog.getByRole('button', { name: 'Queue finite patrol', exact: true })).toBeEnabled()
  let confirming = response(page)
  await dialog.getByRole('button', { name: 'Queue finite patrol', exact: true }).click()
  let reply = await confirming
  expect(reply.status()).toBe(200)
  const singlePatrol = { ...patrol, count: 1 }
  expect(((await reply.json()).state as PlayerView).activities.tender.queue).toEqual([singlePatrol])
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
  const details = page.getByRole('region', { name: 'Capture Kit details', exact: true })
  await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('1')
  confirming = response(page)
  await details.getByRole('button', { name: 'Queue Capture Kit', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  expect(((await reply.json()).state as PlayerView).activities.tender.queue).toEqual([singlePatrol, { ...kit, count: 1 }])
  await page.evaluate(() => { window.location.hash = '#combat' })
  const work = page.getByRole('region', { name: 'Tender work before patrol', exact: true })
  confirming = response(page)
  await work.getByRole('button', { name: 'Resume', exact: true }).click()
  reply = await confirming
  expect(reply.status()).toBe(200)
  const active = page.getByRole('region', { name: 'Active patrol', exact: true })
  await expect(active).toBeVisible({ timeout: 10_000 })
  await expect(active).toContainText('1 encounter remaining')
  await expect(active.getByRole('list', { name: 'Tender queue', exact: true })).toContainText('Capture Kit × 1')
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 30_000, intervals: [300] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...kit, count: 1 }, status: 'complete', remainingCount: 0, queue: [] })
  expect(complete.inventory).toEqual({ scrap: 3, 'capture-kit': 2, 'portal-dust': 1 })
  expect(complete.stats.crafted).toBe(before.stats.crafted + 2)
  expect(complete.stats.battles).toBe(before.stats.battles + 1)
  expect(complete.stats.wins).toBe(before.stats.wins + 1)
  expect(complete.coins).toBe(before.coins + 7)
  expect(complete.xp.Crafting).toBe(before.xp.Crafting + 24)
  expect(complete.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expectSaved(complete, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueActivity', 'queueActivity', 'resumeActivity'])
  await noOverflow(page)
})

test('allows local cancellation after a committed patrol append response is lost and retries the same receipt without duplicating the tail', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, 'earth', 2, 'queue')
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Queue finite patrol', exact: true }).click()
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
  const after = (await reply.json()).state as PlayerView
  expect(after.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [scrap, patrol] } })
  expectOutsideActivities(after, original)
  expect((await state(page)).activities).toEqual(after.activities)
  await noOverflow(page)
})
