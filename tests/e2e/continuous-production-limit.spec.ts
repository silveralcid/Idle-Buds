import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const scrap = { kind: 'gather', nodeId: 'earth-scrap' } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber' } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: null } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: null, markMaker: true } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `limit_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Continuous limit browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string, order: ProductionOrder = scrap, paused = true, at = Date.now() - 5_000) {
  let value = progressedFixture(name, at)
  value.formation = []
  value.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  value.inventory = { scrap: 60, fiber: 8 }
  value.upgrades.tool = 0
  value.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [{ ...blade, count: 2 }] }))
  value.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [{ ...kit, count: 2 }] }] }))
  value.presets = [0, 1, 2].map(index => ({ name: `Keep preset ${index}`, budIds: [value.buds[2].id], weapon: null, armor: null }))
  value = run(value, { type: 'startActivity', workerId: value.buds[1].id, order: { ...fiber, count: 4 } })
  value = run(value, { type: 'queueActivity', workerId: value.buds[1].id, order: { ...fiber, count: 2 } })
  value = run(value, { type: 'pauseActivity', workerId: value.buds[1].id })
  value = run(value, { type: 'startActivity', workerId: 'tender', order })
  return paused ? run(value, { type: 'pauseActivity', workerId: 'tender' }, at + 1_500) : value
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
  await expect(page.getByRole('button', { name: /^Limit .+ cycles$/ }).first()).toBeVisible()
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
async function open(page: Page, name = 'Scrap') {
  await page.getByRole('button', { name: `Limit ${name} cycles`, exact: true }).click()
  return page.getByRole('dialog', { name: 'Limit continuous work', exact: true })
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

test('previews and cancels locally, then limits paused partial gathering without resetting its 2.5 seconds and completes exactly two cycles after a separate resume', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  let dialog = await open(page)
  const count = dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })
  await expect(count).toHaveValue('1')
  await expect(dialog.getByRole('region', { name: 'Continuous work limit preview', exact: true })).toContainText('Tender · Scrap')
  await expect(dialog).toContainText('This assignment stays paused. Resume it separately when ready.')
  await expect(dialog).toContainText('The count begins when this action is saved, after elapsed work is reconciled.')
  for (const value of ['', '0', '1.5', '10001']) {
    await count.fill(value)
    await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeDisabled()
  }
  await count.fill('10000')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeEnabled()
  await count.fill('2')
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(count).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeEnabled()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('continuous-limit-paused-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expectOutsideActivities(canceled, original)

  dialog = await open(page)
  await expect(dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })).toHaveValue('1')
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('2')
  let saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const limited = (await reply.json()).state as PlayerView
  expect(limited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, order: { ...scrap, count: 2 }, remainingCount: 2 } })
  expect(limited.activities.tender).toMatchObject({ status: 'paused', remainingMs: 2_500, durationMs: 4_000, nextAt: null })
  expectOutsideActivities(limited, original)
  expect(sent).toHaveLength(1)
  const command = sent[0].command as Extract<GameCommand, { type: 'limitContinuousProduction' }>
  expect(command).toMatchObject({ type: 'limitContinuousProduction', workerId: 'tender', count: 2 })
  expect(JSON.parse(command.expected)).toEqual({ workerId: 'tender', work: { order: scrap, queue: [] } })
  await page.reload()
  const tender = page.getByRole('region', { name: 'Tender activity', exact: true })
  await expect(tender).toContainText('Paused. · 2 left')
  await expect(tender.getByRole('button', { name: 'Limit Scrap cycles', exact: true })).toHaveCount(0)
  expect((await state(page)).activities).toEqual(limited.activities)
  saving = response(page)
  await tender.getByRole('button', { name: 'Resume', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const resumed = (await reply.json()).state as PlayerView
  expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt + 2_500)
  expect(resumed.activities.tender.remainingMs).toBe(2_500)
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 15_000, intervals: [250] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...scrap, count: 2 }, remainingCount: 0, remainingMs: 0, nextAt: null, queue: [] })
  expect(complete.inventory.scrap).toBe(62)
  expect(complete.stats.gathered).toBe(before.stats.gathered + 2)
  expect(complete.xp.Mining).toBe(before.xp.Mining + 16)
  expect(complete.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expectSaved(complete, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['limitContinuousProduction', 'resumeActivity'])
  await noOverflow(page)
})

test('retains a draft across real crafting completions and preserves the exact running deadline before two further completions', async ({ page }) => {
  const username = await register(page), original = fixture(username, kit, false, Date.now())
  await load(page, username, original, '#crafting/capture-kit')
  const sent = requests(page), dialog = await open(page, 'Capture Kit')
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('2')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = dialog.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(materials).toContainText('2 cycles → 2 Capture Kit')
  await expect(materials.getByRole('link')).toHaveCount(0)
  await expect.poll(async () => (await state(page)).stats.crafted, { timeout: 12_000, intervals: [250] }).toBeGreaterThan(original.stats.crafted)
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const limited = (await reply.json()).state as PlayerView
  const reconciled = publicState(advance(original, limited.lastAt).state)
  expect(limited.activities).toEqual({ ...reconciled.activities, tender: { ...reconciled.activities.tender, order: { ...kit, count: 2 }, remainingCount: 2 } })
  expectOutsideActivities(limited, original)
  const earlierCycles = limited.stats.crafted - original.stats.crafted
  expect(earlierCycles).toBeGreaterThanOrEqual(1)
  expect(limited.activities.tender.nextAt).toBe(original.lastAt + (earlierCycles + 1) * 5_000)
  expect(limited.inventory.scrap).toBe(60 - earlierCycles * 3)
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 15_000, intervals: [250] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...kit, count: 2 }, remainingCount: 0, queue: [] })
  expect(complete.stats.crafted).toBe(limited.stats.crafted + 2)
  expect(complete.inventory['capture-kit']).toBe(earlierCycles + 2)
  expect(complete.inventory.scrap).toBe(60 - (earlierCycles + 2) * 3)
  expect(complete.xp.Crafting).toBe(original.xp.Crafting + (earlierCycles + 2) * 12)
  expect(complete.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
  expectSaved(complete, original)
  expect(sent.map(entry => entry.command.type)).toEqual(['limitContinuousProduction'])
  await noOverflow(page)
})

test('limits the explicit Bud, retains its draft after real ownership loss, and rejects an in-flight replacement without limiting the replacement work', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  const workerId = original.buds[1].id
  original = run(original, { type: 'startActivity', workerId, order: fiber })
  original = run(original, { type: 'pauseActivity', workerId }, original.lastAt + 1_000)
  await load(page, username, original, '#woodcutting')
  const before = await state(page), sent = requests(page)
  let dialog = await open(page, 'Fiber')
  await expect(dialog.getByRole('region', { name: 'Continuous work limit preview', exact: true })).toContainText('Coilbit')
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('3')
  let saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const limited = (await reply.json()).state as PlayerView
  expect(limited.activities).toEqual({ ...before.activities, [workerId]: { ...before.activities[workerId], order: { ...fiber, count: 3 }, remainingCount: 3 } })
  expectOutsideActivities(limited, original)
  expect(sent[0].command).toMatchObject({ type: 'limitContinuousProduction', workerId, count: 3 })
  await page.reload()
  await expect(page.getByRole('region', { name: 'Woodcutting Bud', exact: true })).toContainText('Paused. · 3 left')
  expect((await state(page)).activities).toEqual(limited.activities)

  await post(page, { type: 'startActivity', workerId, order: fiber })
  await post(page, { type: 'pauseActivity', workerId })
  dialog = await open(page, 'Fiber')
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('4')
  await post(page, { type: 'stopActivity', workerId })
  await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: workerId }, quantity: 1, unitPrice: 10 })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('This configured work changed since the editor opened.')
  await expect(dialog.getByRole('region', { name: 'Continuous work limit preview', exact: true })).toContainText('Coilbit')
  await expect(dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeDisabled()
  const removed = await state(page)
  expect(removed.buds.some(bud => bud.id === workerId)).toBe(false)
  expect(removed.activities[workerId]).toBeUndefined()
  expect(removed.activities.tender).toEqual(before.activities.tender)
  expectSaved(removed, before)
  expect(sent).toHaveLength(1)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('continuous-limit-unavailable-worker.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.evaluate(() => { window.location.hash = '#mining' })
  dialog = await open(page)
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('4')
  let replacement: PlayerView | undefined
  await page.route('**/api/command', async route => {
    await post(page, { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'glass-quartz' } })
    replacement = await post(page, { type: 'pauseActivity', workerId: 'tender' })
    await route.continue()
  }, { times: 1 })
  saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(409)
  expect((await reply.json()).message).toBe('This configured work changed. Close and reopen the limit editor before saving.')
  await expect(dialog).toContainText('The cycle limit was not confirmed.')
  await expect(dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })).toHaveValue('4')
  await expect(dialog.getByRole('region', { name: 'Continuous work limit preview', exact: true })).toContainText('Tender · Scrap')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeDisabled()
  expect((await state(page)).activities).toEqual(replacement!.activities)
  expect(replacement!.activities.tender).toMatchObject({ order: { kind: 'gather', nodeId: 'glass-quartz' }, remainingCount: null })
  expect(sent).toHaveLength(2)
  await page.screenshot({ path: info.outputPath('continuous-limit-stale-save.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await noOverflow(page)
})

test('limits a paused reserve-held cycle, keeps its zero remaining time on reload and floor edits, then awards once after explicit resume', async ({ page }, info) => {
  const username = await register(page), at = Date.now() - 10_000
  let original = fixture(username, kit, false, at)
  original.inventory = { scrap: 3 }
  original = run(original, { type: 'setProductionReserve', itemId: 'scrap', floor: 1 }, at + 1_000)
  original = advance(original, at + 5_000).state
  original = run(original, { type: 'pauseActivity', workerId: 'tender' })
  expect(original.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, remainingCount: null })
  await load(page, username, original, '#crafting/capture-kit')
  const before = await state(page), sent = requests(page), dialog = await open(page, 'Capture Kit')
  await expect(dialog).toContainText('The held cycle keeps its earned time and finishes under the existing reserve and material rules.')
  await expect(dialog).toContainText('This assignment stays paused. Resume it separately when ready.')
  await expect(dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true })).toHaveValue('1')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('continuous-limit-reserve-held.png') })
  let saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const limited = (await reply.json()).state as PlayerView
  expect(limited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, order: { ...kit, count: 1 }, remainingCount: 1 } })
  expectOutsideActivities(limited, original)
  await page.reload()
  expect((await state(page)).activities).toEqual(limited.activities)
  await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  const floor = page.getByRole('dialog', { name: 'Production input floor', exact: true })
  await floor.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('0')
  saving = response(page)
  await floor.getByRole('button', { name: 'Save production floor', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const lowered = (await reply.json()).state as PlayerView
  expect(lowered.activities.tender).toEqual(limited.activities.tender)
  expect(lowered.inventory).toEqual({ scrap: 3 })
  expect(lowered.stats.crafted).toBe(before.stats.crafted)
  expect(lowered.xp.Crafting).toBe(before.xp.Crafting)
  expect(lowered.productionReserves).toBeUndefined()
  saving = response(page)
  await page.getByRole('region', { name: 'Tender activity', exact: true }).getByRole('button', { name: 'Resume', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const resumed = (await reply.json()).state as PlayerView
  expect(resumed.activities.tender).toMatchObject({ remainingMs: 0, remainingCount: 1, reserveHeld: true })
  expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt)
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ status: 'complete', remainingCount: 0, remainingMs: 0, nextAt: null, queue: [] })
  expect(complete.activities.tender.reserveHeld).toBeUndefined()
  expect(complete.inventory).toEqual({ 'capture-kit': 1 })
  expect(complete.stats.crafted).toBe(before.stats.crafted + 1)
  expect(complete.xp.Crafting).toBe(before.xp.Crafting + 12)
  expect(complete.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expectSaved(complete, before)
  expect((await state(page)).stats.crafted).toBe(before.stats.crafted + 1)
  expect(sent.map(entry => entry.command.type)).toEqual(['limitContinuousProduction', 'setProductionReserve', 'resumeActivity'])
})

test('excludes an already-awarded pending equipment roll, preserves maker and saved intent, and crafts one further item after ordinary storage recovery', async ({ page }, info) => {
  const username = await register(page), at = Date.now() - 10_000
  let original = fixture(username, blade, false, at)
  original.inventory = { scrap: 20, fiber: 12 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({
    id: `limit-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1, technique: 'Strike' as const,
  }))
  // The cycle was admitted while there was room; inventory fills before its one earned roll.
  original = advance(original, at + 7_000).state
  expect(original.activities.tender).toMatchObject({ status: 'blocked', remainingCount: null, remainingMs: 7_000 })
  expect(original.pendingRewards.tender.gear).toHaveLength(1)
  const earned = structuredClone(original.pendingRewards.tender.gear[0])
  expect(earned.maker).toBe(username)
  await load(page, username, original, '#crafting/scrap-blade')
  const before = await state(page), sent = requests(page), dialog = await open(page, 'Scrap Blade')
  await expect(dialog).toContainText('Already-awarded pending output is not part of this limit. Its items and equipment rolls are kept.')
  await expect(dialog).toContainText('Maker signature is kept.')
  await expect(dialog).toContainText('Material and storage blocks keep their normal recovery behavior.')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('continuous-limit-pending-roll.png') })
  let saving = response(page)
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const limited = (await reply.json()).state as PlayerView
  expect(limited.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, order: { ...blade, count: 1 }, remainingCount: 1 } })
  expectOutsideActivities(limited, original)
  expect(limited.pendingRewards.tender.gear).toEqual([earned])
  expect(limited.inventory).toEqual({ scrap: 16, fiber: 11 })
  await page.reload()
  expect((await state(page)).pendingRewards.tender.gear).toEqual([earned])
  await page.evaluate(() => { window.location.hash = '#inventory' })
  const upgrades = page.locator('details[aria-label="Permanent upgrades"]')
  if (await upgrades.getAttribute('open') === null) await upgrades.locator('summary').click()
  saving = response(page)
  await page.getByRole('button', { name: 'Upgrade Storage Racks', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const freed = (await reply.json()).state as PlayerView
  expect(freed.upgrades.storage).toBe(2)
  expect(freed.inventory).toEqual({ scrap: 10, fiber: 1 })
  expect(freed.pendingRewards).toEqual({})
  expect(freed.equipment).toEqual([...before.equipment, earned])
  expect(freed.activities.tender).toMatchObject({ status: 'running', durationMs: 7_000, remainingMs: 7_000, remainingCount: 1 })
  expect(freed.activities.tender.nextAt).toBe(freed.lastAt + 7_000)
  expect(freed.stats.crafted).toBe(before.stats.crafted)
  await expect.poll(async () => (await state(page)).activities.tender.status, { timeout: 15_000, intervals: [250] }).toBe('complete')
  const complete = await state(page)
  expect(complete.activities.tender).toMatchObject({ order: { ...blade, count: 1 }, remainingCount: 0, queue: [] })
  expect(complete.inventory).toEqual({ scrap: 6 })
  expect(complete.equipment.slice(0, before.equipment.length)).toEqual(before.equipment)
  expect(complete.equipment.filter(gear => gear.id === earned.id)).toEqual([earned])
  const additional = complete.equipment.filter(gear => !freed.equipment.some(previous => previous.id === gear.id))
  expect(additional).toHaveLength(1)
  expect(additional[0]).toMatchObject({ definitionId: 'scrap-blade', maker: username })
  expect(complete.stats.crafted).toBe(before.stats.crafted + 1)
  expect(complete.xp.Crafting).toBe(before.xp.Crafting + 14)
  expect(complete.pendingRewards).toEqual({})
  expect(complete.activities[original.buds[1].id]).toEqual(before.activities[original.buds[1].id])
  expectSaved(complete, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['limitContinuousProduction', 'buyUpgrade'])
  await noOverflow(page)
})

test('closes locally after a committed response is lost and retries the identical request without resetting or extending the finite limit', async ({ page }) => {
  const username = await register(page), original = fixture(username, kit)
  await load(page, username, original, '#crafting/capture-kit')
  const before = await state(page), sent = requests(page), dialog = await open(page, 'Capture Kit')
  await dialog.getByRole('spinbutton', { name: 'Further cycles', exact: true }).fill('3')
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Set cycle limit', exact: true }).click()
  await expect(dialog).toContainText('The cycle limit was not confirmed.')
  await expect(dialog.getByRole('button', { name: 'Set cycle limit', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  const retried = (await reply.json()).state as PlayerView
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  expect(retried).toEqual(committed)
  expect(retried.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, order: { ...kit, count: 3 }, remainingCount: 3 } })
  expectOutsideActivities(retried, original)
  expect((await state(page)).activities).toEqual(retried.activities)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Tender activity', exact: true })).toContainText('Paused. · 3 left')
  expect((await state(page)).activities).toEqual(retried.activities)
  await noOverflow(page)
})
