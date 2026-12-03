import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 50 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 6 } as const
const quartz = { kind: 'gather', nodeId: 'glass-quartz', count: 1 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 2 } as const
const patrol = { kind: 'battle', zoneId: 'earth', count: 1 } as const
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state

async function register(page: Page) {
  const username = `qact_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queue action confirmation 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(name: string, at = Date.now() - 5_000) {
  let value = progressedFixture(name, at)
  value.formation = []
  value.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  value.inventory = { scrap: 200, fiber: 8 }
  value.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [blade] }))
  value.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [quartz] }] }))
  value.presets = [0, 1, 2].map(index => ({ name: `Keep preset ${index}`, budIds: [value.buds[2].id], weapon: null, armor: null }))
  value = run(value, { type: 'startActivity', workerId: value.buds[1].id, order: { ...fiber, count: 4 } })
  value = run(value, { type: 'queueActivity', workerId: value.buds[1].id, order: fiber })
  value = run(value, { type: 'pauseActivity', workerId: value.buds[1].id })
  value = run(value, { type: 'startActivity', workerId: 'tender', order: scrap })
  for (const order of [kit, blade, quartz]) value = run(value, { type: 'queueActivity', workerId: 'tender', order })
  return run(value, { type: 'pauseActivity', workerId: 'tender' }, at + 1_000)
}

async function load(page: Page, username: string, value: GameState, hash = '#mining') {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(value => { window.location.hash = value }, hash)
  await expect(queue(page)).toBeVisible()
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.ok(), await reply.text()).toBe(true)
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
const queue = (page: Page, worker = 'Tender') => page.getByRole('list', { name: `${worker} queue`, exact: true })
async function clickAction(page: Page, label: string, status = 200) {
  const pending = response(page)
  await queue(page).getByRole('button', { name: label, exact: true }).click()
  const reply = await pending
  const body = await reply.json()
  expect(reply.status(), body.message).toBe(status)
  return body as { state: PlayerView; message?: string }
}
function expectOnlyTail(actual: PlayerView, original: GameState, tail: readonly ActivityOrder[]) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect(actual).toEqual({ ...reconciled, activities: { ...reconciled.activities, tender: { ...reconciled.activities.tender, queue: tail } } })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('moves and removes exactly the displayed tail while keeping partial pause, full-storage pending rewards and unselected work', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  for (const order of [fiber, patrol]) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
  original.inventory = { scrap: 1, fiber: 1 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({ id: `queue-action-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  await load(page, username, original)
  const sent = requests(page)
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  expect(sent).toEqual([])
  expectOnlyTail(await state(page), original, [kit, blade, quartz, fiber, patrol])
  await expect(queue(page).getByRole('button', { name: 'Move Capture Kit up', exact: true })).toBeDisabled()
  await expect(queue(page).locator(':scope > li').last().getByRole('button', { name: / down$/ })).toBeDisabled()

  let changed = (await clickAction(page, 'Move Scrap Blade up')).state
  expectOnlyTail(changed, original, [blade, kit, quartz, fiber, patrol])
  await expect(queue(page).locator(':scope > li').first()).toContainText('Scrap Blade × 2')
  changed = (await clickAction(page, 'Move Scrap Blade down')).state
  expectOnlyTail(changed, original, [kit, blade, quartz, fiber, patrol])
  await expect(queue(page).locator(':scope > li').nth(1)).toContainText('Scrap Blade × 2')
  changed = (await clickAction(page, 'Remove Quartz from queue')).state
  expectOnlyTail(changed, original, [kit, blade, fiber, patrol])
  expect(changed.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, durationMs: 4_000, nextAt: null, remainingCount: 6 })
  expect(sent.map(entry => entry.command.type)).toEqual(['moveQueued', 'moveQueued', 'removeQueued'])
  await page.reload()
  await expect(queue(page).locator(':scope > li')).toHaveCount(4)
  expectOnlyTail(await state(page), original, [kit, blade, fiber, patrol])
  await noOverflow(page)
  await queue(page).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('queue-actions-paused-pending.png') })
})

for (const action of ['remove', 'move'] as const) {
  test(`rejects a ${action} after true post-click promotion instead of acting on the order now at that position`, async ({ page }, info) => {
    const username = await register(page)
    let original = fixture(username)
    original = run(original, { type: 'startActivity', workerId: 'tender', order: { ...scrap, count: 1 } })
    for (const order of [kit, blade, quartz]) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
    original = run(original, { type: 'pauseActivity', workerId: 'tender' })
    await load(page, username, original)
    const resuming = response(page)
    await page.getByRole('region', { name: 'Tender activity', exact: true }).getByRole('button', { name: 'Resume', exact: true }).click()
    expect((await resuming).status()).toBe(200)
    const sent = requests(page)
    let promoted: PlayerView | undefined
    await page.route('**/api/command', async route => {
      // The browser has already sent the reviewed index. Only real elapsed work changes it here.
      await expect.poll(async () => {
        promoted = await state(page)
        return promoted.activities.tender.order
      }, { timeout: 10_000, intervals: [100] }).toEqual(kit)
      expect(promoted!.activities.tender.queue).toEqual([blade, quartz])
      await route.continue()
    }, { times: 1 })
    const rejected = await clickAction(page, action === 'remove' ? 'Remove Scrap Blade from queue' : 'Move Scrap Blade up', 409)
    expect(rejected.message).toMatch(/changed/i)
    expect(rejected.state.activities.tender.order).toEqual(kit)
    expect(rejected.state.activities.tender.queue).toEqual([blade, quartz])
    expect(rejected.state.activities.tender.remainingCount).toBeGreaterThan(45)
    expect(rejected.state.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
    expect(rejected.state.productionPlans).toEqual(original.productionPlans)
    expect(rejected.state.productionSetups).toEqual(original.productionSetups)
    expect(rejected.state.presets).toEqual(original.presets)
    expect(sent).toHaveLength(1)
    expect(sent[0].command).toMatchObject({ type: action === 'remove' ? 'removeQueued' : 'moveQueued', workerId: 'tender', index: 1 })
    // Navigate to the promoted order, then make a new deliberate action against its displayed tail.
    await page.evaluate(() => { window.location.hash = '#crafting/capture-kit' })
    await expect(queue(page).locator(':scope > li')).toHaveCount(2)
    await expect(queue(page).locator(':scope > li').first()).toContainText('Scrap Blade × 2')
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`queue-${action}-promotion-refused.png`) })
    const refreshed = (await clickAction(page, action === 'remove' ? 'Remove Scrap Blade from queue' : 'Move Quartz up')).state
    expect(refreshed.activities.tender.order).toEqual(kit)
    expect(refreshed.activities.tender.queue).toEqual(action === 'remove' ? [quartz] : [quartz, blade])
    expect(sent).toHaveLength(2)
  })
}

test('refuses in-flight quantity and reorder conflicts from another session, then accepts a freshly displayed action', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const other = await page.context().newPage()
  try {
    await other.goto('/#mining')
    await expect(queue(other)).toBeVisible()
    const sent = requests(page)
    let changed: PlayerView | undefined
    await page.route('**/api/command', async route => {
      await queue(other).getByRole('button', { name: 'Edit Capture Kit quantity', exact: true }).click()
      const editor = other.getByRole('dialog', { name: 'Edit queued quantity', exact: true })
      await editor.getByRole('spinbutton', { name: 'Queued cycles', exact: true }).fill('4')
      const saving = response(other)
      await editor.getByRole('button', { name: 'Save quantity', exact: true }).click()
      const reply = await saving
      expect(reply.status()).toBe(200)
      changed = (await reply.json()).state
      await route.continue()
    }, { times: 1 })
    let rejected = await clickAction(page, 'Move Quartz up', 409)
    expect(rejected.message).toMatch(/changed/i)
    expect(rejected.state.activities).toEqual(changed!.activities)
    const smallerKit = { ...kit, count: 4 }
    expectOnlyTail(rejected.state, original, [smallerKit, blade, quartz])
    await expect(queue(page).locator(':scope > li').first()).toContainText('Capture Kit × 4')
    const refreshed = (await clickAction(page, 'Move Quartz up')).state
    expectOnlyTail(refreshed, original, [smallerKit, quartz, blade])
    await expect(queue(other).locator(':scope > li').last()).toContainText('Scrap Blade × 2')
    await page.route('**/api/command', async route => {
      changed = (await clickAction(other, 'Move Scrap Blade up')).state
      await route.continue()
    }, { times: 1 })
    rejected = await clickAction(page, 'Remove Scrap Blade from queue', 409)
    expect(rejected.message).toMatch(/changed/i)
    expect(rejected.state.activities).toEqual(changed!.activities)
    expectOnlyTail(rejected.state, original, [smallerKit, blade, quartz])
    await expect(queue(page).locator(':scope > li').nth(1)).toContainText('Scrap Blade × 2')
    const final = (await clickAction(page, 'Remove Scrap Blade from queue')).state
    expectOnlyTail(final, original, [smallerKit, quartz])
    expect(sent.map(entry => entry.command.type)).toEqual(['moveQueued', 'moveQueued', 'removeQueued', 'removeQueued'])
    await noOverflow(page)
  } finally { await other.close() }
})

test('reorders a reserve-held paused craft without repeating earned time or resuming it', async ({ page }, info) => {
  const username = await register(page), at = Date.now() - 12_000
  let original = fixture(username, at)
  original = run(original, { type: 'startActivity', workerId: 'tender', order: { ...kit, count: 2 } })
  original.inventory = { scrap: 3 }
  original = run(original, { type: 'setProductionReserve', itemId: 'scrap', floor: 1 }, original.lastAt + 1_000)
  original = advance(original, original.lastAt + 5_000).state
  for (const order of [blade, quartz]) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
  original = run(original, { type: 'pauseActivity', workerId: 'tender' })
  expect(original.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, remainingCount: 2 })
  await load(page, username, original, '#crafting/capture-kit')
  const sent = requests(page)
  let changed = (await clickAction(page, 'Move Quartz up')).state
  expectOnlyTail(changed, original, [quartz, blade])
  await expect(queue(page).locator(':scope > li').first()).toContainText('Quartz × 1')
  changed = (await clickAction(page, 'Remove Scrap Blade from queue')).state
  expectOnlyTail(changed, original, [quartz])
  expect(changed.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, nextAt: null, remainingCount: 2 })
  expect(changed.stats.crafted).toBe(original.stats.crafted)
  expect(changed.inventory).toEqual({ scrap: 3 })
  await page.reload()
  expectOnlyTail(await state(page), original, [quartz])
  expect(sent.map(entry => entry.command.type)).toEqual(['moveQueued', 'removeQueued'])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queue-action-reserve-held.png') })
})

test('recovers a committed remove with the original receipt instead of removing the next entry on retry', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    expect((await committed.json()).state.activities.tender.queue).toEqual([blade, quartz])
    await route.abort('failed')
  }, { times: 1 })
  await queue(page).getByRole('button', { name: 'Remove Capture Kit from queue', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  await expect(queue(page).getByRole('button', { name: 'Remove Scrap Blade from queue', exact: true })).toBeDisabled()
  expectOnlyTail(await state(page), original, [blade, quartz])
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expectOnlyTail((await reply.json()).state, original, [blade, quartz])
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(queue(page).locator(':scope > li')).toHaveCount(2)
  expectOnlyTail(await state(page), original, [blade, quartz])
  await page.reload()
  expectOnlyTail(await state(page), original, [blade, quartz])
  await noOverflow(page)
})
