import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { AdvanceSummary, GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

type Reply = { state: PlayerView; message: string; summary?: AdvanceSummary }
const unconfirmed = 'The outpost did not confirm that action. Retry it to recover the result.'
const kit: ProductionOrder = { kind: 'craft', recipeId: 'capture-kit', count: 3 }
const vest: ProductionOrder = { kind: 'craft', recipeId: 'fiber-vest', count: 2 }
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state

async function register(page: Page) {
  const username = `handoff_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Acquisition production browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(name: string) {
  let value = progressedFixture(name, Date.now() - 1_500)
  value.formation = []
  value.upgrades.tool = 0
  value.inventory = { scrap: 3, fiber: 1 }
  value.equipment = [{ id: 'handoff-owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 3, technique: 'Strike' }]
  value.loadout = {}
  value.productionPlans = [{ name: 'Keep finite plan', orders: [kit, vest] }]
  value.productionSetups = [{ name: 'Keep worker setup', workers: [{ workerId: 'tender', orders: [kit] }] }]
  value.presets = [{ name: 'Keep owned formation', budIds: [value.buds[4].id], weapon: 'handoff-owned-blade', armor: null }]
  value = run(value, { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 12 } })
  value = run(value, { type: 'queueActivity', workerId: 'tender', order: kit })
  value = run(value, { type: 'startActivity', workerId: value.buds[0].id, order: { kind: 'craft', recipeId: 'capture-kit', count: 6 } })
  value = run(value, { type: 'queueActivity', workerId: value.buds[0].id, order: vest })
  value = run(value, { type: 'startActivity', workerId: value.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  // Genuine partly elapsed assignments, then a frozen baseline for whole-state comparisons.
  value = run(value, { type: 'pauseActivity', workerId: 'tender' }, value.lastAt + 500)
  value = run(value, { type: 'pauseActivity', workerId: value.buds[0].id })
  return run(value, { type: 'pauseActivity', workerId: value.buds[1].id })
}

async function load(page: Page, username: string, value: GameState, hash: string) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username])
  } finally { await pool.end() }
  await page.goto(`/${hash}`)
  await page.reload()
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

async function post(page: Page, command: GameCommand): Promise<PlayerView> {
  const reply = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command },
  })
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}

const response = (page: Page) => page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
const details = (page: Page, name = 'Scrap Blade') => page.getByRole('region', { name: `${name} details`, exact: true })

async function poll(page: Page): Promise<PlayerView> {
  const reply = await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

async function navigate(page: Page, hash: string) {
  await page.evaluate(next => { window.location.hash = next }, hash)
  await expect(page).toHaveURL(new RegExp(`${hash}$`))
}

async function defaults(panel: Locator, count: string) {
  await expect(panel.getByRole('combobox', { name: 'Worker', exact: true })).toHaveValue('tender')
  await expect(panel.getByRole('combobox', { name: 'Make', exact: true })).toHaveValue('quantity')
  await expect(panel.getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue(count)
  await expect(panel.getByRole('checkbox', { name: 'Maker signature', exact: true })).not.toBeChecked()
}

function expectSameApartFromTime(actual: PlayerView, expected: PlayerView) {
  expect({ ...actual, lastAt: expected.lastAt }).toEqual(expected)
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('carries the inspected two-cycle recipe and literal materials into local production, preserving edits through an actual poll without commands', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, '#inventory/scrap-blade')
  const acquisition = page.getByRole('region', { name: 'Equipment acquisition', exact: true })
  await expect(acquisition).toBeVisible()
  const before = await state(page), sent = requests(page)
  await acquisition.getByRole('combobox', { name: 'Acquisition recipe', exact: true }).selectOption('scrap-blade')
  const link = acquisition.getByRole('link', { name: 'Open Scrap Blade production', exact: true })
  for (const count of ['', '0', '1.5', '10001']) {
    await acquisition.getByLabel('Acquisition cycles', { exact: true }).fill(count)
    await expect(link).toHaveCount(0)
    await expect(acquisition.getByText('Choose a whole cycle count from 1 to 10,000.', { exact: true })).toBeVisible()
  }
  await acquisition.getByLabel('Acquisition cycles', { exact: true }).fill('10000')
  await expect(link).toHaveAttribute('href', '#crafting/scrap-blade/cycles/10000')
  await acquisition.getByLabel('Acquisition cycles', { exact: true }).fill('2')
  await expect(link).toHaveAttribute('href', '#crafting/scrap-blade/cycles/2')
  await expect(acquisition).toContainText('Prepares 2 cycles. Choose Make or Queue in production.')
  await acquisition.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const inspectorMaterials = acquisition.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(inspectorMaterials.getByText('2 cycles → 2 Scrap Blade', { exact: true })).toBeVisible()
  await expect(inspectorMaterials.getByText('Scrap ×8 · 3 owned', { exact: true })).toBeVisible()
  await expect(inspectorMaterials.getByText('Fiber ×2 · 1 owned', { exact: true })).toBeVisible()
  await acquisition.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  await acquisition.screenshot({ path: info.outputPath('acquisition-finite-link.png') })
  await link.click()
  await expect(page).toHaveURL(/#crafting\/scrap-blade\/cycles\/2$/)
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  const panel = details(page)
  await defaults(panel, '2')
  await panel.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = panel.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(materials.getByText('2 cycles → 2 Scrap Blade', { exact: true })).toBeVisible()
  await expect(materials.getByText('Scrap ×8 · 3 owned', { exact: true })).toBeVisible()
  await expect(materials.getByText('Fiber ×2 · 1 owned', { exact: true })).toBeVisible()
  await expect(materials.getByRole('article', { name: 'Scrap material', exact: true })).toContainText('Needed 8 · Owned 3 · Use from stock 3 · Missing 5')
  await expect(materials.getByRole('article', { name: 'Fiber material', exact: true })).toContainText('Needed 2 · Owned 1 · Use from stock 1 · Missing 1')
  await noOverflow(page)
  await panel.locator('.action-area').screenshot({ path: info.outputPath('prepared-production-materials.png') })

  await panel.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('3')
  await panel.getByRole('combobox', { name: 'Worker', exact: true }).selectOption(original.buds[0].id)
  await panel.getByRole('checkbox', { name: 'Maker signature', exact: true }).check()
  expectSameApartFromTime(await poll(page), before)
  await expect(panel.getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('3')
  await expect(panel.getByRole('combobox', { name: 'Worker', exact: true })).toHaveValue(original.buds[0].id)
  await expect(panel.getByRole('checkbox', { name: 'Maker signature', exact: true })).toBeChecked()
  await panel.getByRole('combobox', { name: 'Make', exact: true }).selectOption('continuous')
  expectSameApartFromTime(await poll(page), before)
  await expect(panel.getByRole('combobox', { name: 'Make', exact: true })).toHaveValue('continuous')
  await expect(panel.getByRole('combobox', { name: 'Worker', exact: true })).toHaveValue(original.buds[0].id)
  await expect(panel.getByRole('checkbox', { name: 'Maker signature', exact: true })).toBeChecked()
  await panel.getByRole('combobox', { name: 'Make', exact: true }).selectOption('quantity')
  await expect(panel.getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('3')
  expect(sent).toEqual([])
  expectSameApartFromTime(await state(page), before)
})

test('consumes the prepared seed on explicit recipe selection while reload, changed routes and browser Back initialize their own exact intent', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, '#crafting/scrap-blade/cycles/2')
  const panel = details(page)
  await defaults(panel, '2')
  const before = await state(page), sent = requests(page)
  await panel.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('7')
  await panel.getByRole('combobox', { name: 'Worker', exact: true }).selectOption(original.buds[0].id)
  await panel.getByRole('checkbox', { name: 'Maker signature', exact: true }).check()
  await panel.getByRole('combobox', { name: 'Make', exact: true }).selectOption('continuous')
  await page.getByRole('button', { name: 'Select Scrap Blade', exact: true }).click()
  await defaults(panel, '1')
  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
  await expect(details(page, 'Capture Kit').getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('1')
  await page.getByRole('button', { name: 'Select Scrap Blade', exact: true }).click()
  await defaults(panel, '1')
  await expect(page).toHaveURL(/#crafting\/scrap-blade\/cycles\/2$/)
  await page.reload()
  await defaults(panel, '2')
  await navigate(page, '#crafting/scrap-blade/cycles/4')
  await defaults(panel, '4')
  await navigate(page, '#crafting/fiber-vest/cycles/3')
  await defaults(details(page, 'Fiber Vest'), '3')
  await page.goBack()
  await expect(page).toHaveURL(/#crafting\/scrap-blade\/cycles\/4$/)
  await defaults(panel, '4')
  await navigate(page, '#crafting/scrap-blade')
  await defaults(panel, '1')
  await navigate(page, '#crafting')
  await expect(details(page, 'Capture Kit').getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('1')
  await navigate(page, '#mining/earth-scrap')
  await expect(details(page, 'Scrap')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gather Scrap', exact: true })).toBeVisible()
  expect(sent).toEqual([])
  expectSameApartFromTime(await state(page), before)
  await noOverflow(page)
})

test('retains a locked finite recipe and refuses malformed, unknown, prototype, wrong-skill and gathering preparations until explicit recovery', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.xp.Crafting = 0
  await load(page, username, original, '#crafting/fiber-vest/cycles/3')
  const locked = details(page, 'Fiber Vest')
  await defaults(locked, '3')
  const before = await state(page), sent = requests(page)
  await expect(locked.getByRole('button', { name: 'Make Fiber Vest', exact: true })).toBeDisabled()
  await expect(locked.getByRole('button', { name: 'Queue Fiber Vest', exact: true })).toHaveCount(0)
  await expect(locked).toContainText('Crafting Lv 2')
  expectSameApartFromTime(await poll(page), before)
  await defaults(locked, '3')

  const invalid = [
    ['Crafting', '#crafting/scrap-blade/cycles/02'],
    ['Crafting', '#crafting/scrap-blade/cycles/10001'],
    ['Crafting', '#crafting/scrap-blade/cycles/2/extra'],
    ['Crafting', '#crafting/retired-recipe/cycles/2'],
    ['Cooking', '#cooking/scrap-blade/cycles/2'],
    ['Mining', '#mining/earth-scrap/cycles/2'],
    ['Crafting', '#crafting/__proto__/cycles/2'],
  ]
  for (const [skill, hash] of invalid) {
    await navigate(page, hash)
    await expect(page.getByRole('heading', { name: skill, level: 1 })).toBeVisible()
    const unavailable = page.getByRole('region', { name: 'Unavailable production preparation', exact: true })
    await expect(unavailable.getByRole('heading', { name: 'Production preparation unavailable', exact: true })).toBeVisible()
    await expect(unavailable).toContainText(`This recipe and cycle count cannot be prepared for ${skill}. Open ${skill} to choose an activity.`)
    await expect(unavailable.getByRole('link', { name: `Open ${skill}`, exact: true })).toHaveAttribute('href', `#${skill.toLowerCase()}`)
    await expect(page.getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^(Make |Queue |Gather )/ })).toHaveCount(0)
  }
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('unavailable-production-preparation.png') })
  await page.getByRole('link', { name: 'Open Crafting', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Unavailable production preparation', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Select Scrap Blade', exact: true }).click()
  await defaults(details(page), '1')
  await expect(details(page).getByRole('button', { name: 'Make Scrap Blade', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  expectSameApartFromTime(await state(page), before)
})

test('Make submits the explicitly edited finite count and only replaces that worker current order and queue', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, '#crafting/scrap-blade/cycles/2')
  const panel = details(page)
  await defaults(panel, '2')
  const before = await state(page), sent = requests(page)
  await expect(panel).toContainText('Make now replaces the current order and its queue.')
  await panel.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('4')
  const saving = response(page)
  await panel.getByRole('button', { name: 'Make Scrap Blade', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const started = (await reply.json()).state as PlayerView
  const order = { kind: 'craft', recipeId: 'scrap-blade', count: 4, markMaker: false } as const
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'startActivity', workerId: 'tender', order }])
  // Three Scrap cannot fund even one four-Scrap craft. Ordinary Make assigns its exact
  // finite order and waits; inspection did not reserve inputs or bypass that rule.
  const expected = { ...before, activities: { ...before.activities, tender: {
    workerId: 'tender', status: 'blocked' as const, order, durationMs: 7_000, nextAt: null,
    remainingMs: 7_000, remainingCount: 4, queue: [], stopReason: 'Missing required inputs.',
  } } }
  expectSameApartFromTime(started, expected)
  await expect(page.getByRole('region', { name: 'Tender activity', exact: true })).toContainText('Missing required inputs.')
  await page.reload()
  await defaults(panel, '2')
  expectSameApartFromTime(await state(page), expected)
})

test('Queue preserves paused current work, existing tail and pending output, and retries the immutable chosen Bud order after a different route remounts', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  // Storage rank one gives 32 slots: two supply stacks and 30 unequipped items.
  // The extra pending supply cannot auto-claim during ordinary reconciliation.
  original.equipment.push(...Array.from({ length: 29 }, (_, index) => ({
    id: `handoff-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1,
  })))
  original.pendingRewards = { Crafting: { items: { 'portal-dust': 2 }, gear: [] } }
  await load(page, username, original, '#crafting/scrap-blade/cycles/2')
  const panel = details(page), workerId = original.buds[0].id
  await defaults(panel, '2')
  const before = await state(page), sent = requests(page)
  expect(before.pendingRewards).toEqual({ Crafting: { items: { 'portal-dust': 2 }, gear: [] } })
  expect(before.activities[workerId].status).toBe('paused')
  expect(before.activities[workerId].remainingMs).toBeLessThan(before.activities[workerId].durationMs)
  await panel.getByRole('combobox', { name: 'Worker', exact: true }).selectOption(workerId)
  await panel.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('3')
  await panel.getByRole('checkbox', { name: 'Maker signature', exact: true }).check()
  const order = { kind: 'craft', recipeId: 'scrap-blade', count: 3, markMaker: true } as const
  const expected = { ...before, activities: { ...before.activities, [workerId]: {
    ...before.activities[workerId], queue: [vest, order],
  } } }
  let committed: Reply | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status(), await reply.text()).toBe(200)
    committed = await reply.json() as Reply
    await route.abort('failed')
  }, { times: 1 })
  await panel.getByRole('button', { name: 'Queue Scrap Blade', exact: true }).click()
  await expect(page.getByText(unconfirmed, { exact: true })).toBeVisible()
  expect(committed).toBeDefined()
  expectSameApartFromTime(committed!.state, expected)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'queueActivity', workerId, order }])
  await navigate(page, '#crafting/fiber-vest/cycles/7')
  const replacement = details(page, 'Fiber Vest')
  await defaults(replacement, '7')
  await replacement.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('9')
  await expect(replacement.getByRole('button', { name: 'Make Fiber Vest', exact: true })).toBeDisabled()
  await expect(replacement.getByRole('button', { name: 'Queue Fiber Vest', exact: true })).toBeDisabled()
  expect(sent).toHaveLength(1)
  const retry = page.getByRole('button', { name: 'Retry action', exact: true })
  await expect(retry).toBeEnabled()
  const recovering = response(page)
  await retry.click()
  const reply = await recovering
  expect(reply.status()).toBe(200)
  expect(await reply.json()).toEqual(committed)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(retry).toHaveCount(0)
  await expect(replacement.getByRole('spinbutton', { name: 'Quantity', exact: true })).toHaveValue('9')
  expectSameApartFromTime(await state(page), expected)
  await noOverflow(page)
})

test('a genuine final-slot queue race refuses the prepared order without substituting a recipe or changing either worker', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username)
  for (const order of [
    { kind: 'craft', recipeId: 'scrap-blade', count: 1 },
    { kind: 'craft', recipeId: 'fiber-vest', count: 1 },
    { kind: 'gather', nodeId: 'glass-quartz', count: 2 },
  ] as ProductionOrder[]) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
  await load(page, username, original, '#crafting/scrap-blade/cycles/2')
  const panel = details(page)
  await defaults(panel, '2')
  const before = await state(page), sent = requests(page)
  expect(before.activities.tender.queue).toHaveLength(4)
  const queue = panel.getByRole('button', { name: 'Queue Scrap Blade', exact: true })
  await expect(queue).toBeEnabled()
  const finalSlot = { kind: 'craft', recipeId: 'capture-kit', count: 1 } as const
  let raced: PlayerView | undefined
  await page.route('**/api/command', async route => {
    raced = await post(page, { type: 'queueActivity', workerId: 'tender', order: finalSlot })
    await route.continue()
  }, { times: 1 })
  const saving = response(page)
  await queue.click()
  const reply = await saving
  expect(reply.status()).toBe(409)
  const refused = await reply.json() as Reply
  expect(refused.message).toBe('This work queue is full.')
  expect(raced).toBeDefined()
  const expected = { ...before, activities: { ...before.activities, tender: {
    ...before.activities.tender, queue: [...before.activities.tender.queue, finalSlot],
  } } }
  expectSameApartFromTime(raced!, expected)
  expectSameApartFromTime(refused.state, expected)
  expectSameApartFromTime(await state(page), expected)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'queueActivity', workerId: 'tender',
    order: { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: false } }])
  await defaults(panel, '2')
  await expect(queue).toBeDisabled()
  await expect(panel).toContainText('Queue full (5)')
})
