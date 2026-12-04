import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import type { ActivityOrder, GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 6 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 4 } as const
const quartz = { kind: 'gather', nodeId: 'glass-quartz', count: 1 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 3 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 2, markMaker: true } as const
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state

async function register(page: Page) {
  const username = `extend_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Finite extension browser 2026!')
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
  value.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [blade] }))
  value.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [kit] }] }))
  value.presets = [0, 1, 2].map(index => ({ name: `Keep preset ${index}`, budIds: [value.buds[2].id], weapon: null, armor: null }))
  value = run(value, { type: 'startActivity', workerId: value.buds[1].id, order: fiber })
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
  await expect(page.getByRole('button', { name: /^Add .+ cycles$/ }).first()).toBeVisible()
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  const body = await reply.json() as { state: PlayerView }
  expect(body.state, 'A successful state response must include player state.').toBeDefined()
  return body.state
}

/** Wait on the application's ordinary reads; do not add a second HTTP polling loop. */
async function appState(page: Page, ready: (value: PlayerView) => boolean = () => true, timeout = 30_000): Promise<PlayerView> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const reply = await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state', { timeout: Math.max(1, deadline - Date.now()) })
    expect(reply.status(), await reply.text()).toBe(200)
    const body = await reply.json() as { state: PlayerView }
    expect(body.state, 'The application state response must include player state.').toBeDefined()
    if (ready(body.state)) return body.state
  }
  throw new Error('The application did not observe the required production state before the deadline.')
}

async function post(page: Page, command: GameCommand | WorldCommand) {
  const reply = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(reply.status(), await reply.text()).toBe(200)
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
const tender = (page: Page) => page.getByRole('region', { name: 'Tender activity', exact: true })
const dialogOn = (page: Page) => page.getByRole('dialog', { name: 'Extend finite work', exact: true })
async function open(page: Page, name = 'Scrap') {
  await page.getByRole('button', { name: `Add ${name} cycles`, exact: true }).click()
  return dialogOn(page)
}
async function save(page: Page, expectedStatus = 200) {
  const saving = response(page)
  await dialogOn(page).getByRole('button', { name: 'Add cycles', exact: true }).click()
  const reply = await saving
  const body = await reply.json() as { state: PlayerView; message?: string }
  expect(reply.status(), body.message).toBe(expectedStatus)
  return body
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectOnlyCounts(actual: PlayerView, original: GameState, workerId: string, count: number, remainingCount: number) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect(actual).toEqual({ ...reconciled, activities: { ...reconciled.activities, [workerId]: {
    ...reconciled.activities[workerId], order: { ...reconciled.activities[workerId].order, count }, remainingCount,
  } } })
}
function expectSaved(actual: PlayerView, original: PlayerView) {
  expect(actual.productionPlans).toEqual(original.productionPlans)
  expect(actual.productionSetups).toEqual(original.productionSetups)
  expect(actual.presets).toEqual(original.presets)
}

test('inspects and cancels locally, then adds three cycles to paused partial gathering without using or disturbing five waiting slots', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  const tail: ActivityOrder[] = [kit, blade, quartz, { ...fiber, count: 2 }, { kind: 'battle', zoneId: 'earth', count: 1 }]
  for (const order of tail) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  let dialog = await open(page)
  const count = dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })
  await expect(count).toHaveValue('1')
  await expect(dialog.getByRole('region', { name: 'Finite work extension preview', exact: true })).toContainText('Tender · Scrap')
  await expect(dialog).toContainText('Configured quantity: 6 cycles.')
  await expect(dialog).toContainText('Keeps all 5 waiting orders in their current sequence.')
  await expect(dialog).toContainText('The additional cycles run before them and delay their start.')
  await expect(dialog).toContainText('This assignment stays paused. Resume it separately when ready.')
  for (const value of ['', '0', '-1', '1.5', '9995', '10001']) {
    await count.fill(value)
    await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
  }
  await count.fill('9994')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeEnabled()
  await count.fill('3')
  await appState(page)
  await expect(count).toHaveValue('3')
  await expect(dialog).toContainText('configured total of 9')
  await expect(dialog).toContainText('6 unawarded cycles remain')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('finite-extension-full-tail.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expectOnlyCounts(await state(page), original, 'tender', 6, 6)

  dialog = await open(page)
  await expect(dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })).toHaveValue('1')
  await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('3')
  const extended = (await save(page)).state
  expectOnlyCounts(extended, original, 'tender', 9, 9)
  expect(extended.activities.tender).toMatchObject({ status: 'paused', remainingMs: 2_500, durationMs: 4_000, nextAt: null, queue: tail })
  expect(extended.inventory).toEqual(before.inventory)
  expect(sent).toHaveLength(1)
  const command = sent[0].command as Extract<GameCommand, { type: 'extendFiniteProduction' }>
  expect(command).toMatchObject({ type: 'extendFiniteProduction', workerId: 'tender', additionalCount: 3 })
  expect(JSON.parse(command.expected)).toEqual({ workerId: 'tender', work: { order: scrap, queue: tail } })
  await page.reload()
  await expect(tender(page)).toContainText('Paused. · 9 left')
  await expect(page.getByRole('list', { name: 'Tender queue', exact: true }).locator(':scope > li')).toHaveCount(5)
  expectOnlyCounts(await state(page), original, 'tender', 9, 9)
  await noOverflow(page)
})

test('keeps the additional quantity through real completions, previews only its materials and finishes five total crafts without resetting the current deadline', async ({ page }) => {
  const username = await register(page), original = fixture(username, kit)
  await load(page, username, original, '#crafting/capture-kit')
  const resuming = response(page)
  await tender(page).getByRole('button', { name: 'Resume', exact: true }).click()
  const resumeReply = await resuming
  expect(resumeReply.status()).toBe(200)
  const resumed = (await resumeReply.json()).state as PlayerView
  const baseline = run(original, { type: 'resumeActivity', workerId: 'tender' }, resumed.lastAt)
  const sent = requests(page), dialog = await open(page, 'Capture Kit')
  await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
  await expect(dialog).toContainText('configured total of 5')
  const materialSection = dialog.getByRole('region', { name: 'Additional cycle materials', exact: true })
  await expect(materialSection).toContainText('Material preview covers only the additional cycles.')
  await expect(materialSection).toContainText('Current work and other workers may consume this held stock first')
  await materialSection.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const materials = materialSection.getByRole('region', { name: 'Material dependency preview', exact: true })
  await expect(materials).toContainText('2 cycles → 2 Capture Kit')
  await expect(materials.getByRole('link')).toHaveCount(0)
  await appState(page, value => value.stats.crafted > original.stats.crafted, 12_000)
  await expect(dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  const extended = (await save(page)).state
  const earned = extended.stats.crafted - original.stats.crafted
  expect(earned).toBeGreaterThanOrEqual(1)
  expect(earned).toBeLessThan(3)
  expectOnlyCounts(extended, baseline, 'tender', 5, 5 - earned)
  expect(extended.activities.tender.nextAt).toBe(resumed.lastAt + 3_500 + earned * 5_000)
  expect(extended.inventory.scrap).toBe(60 - earned * 3)
  const complete = await appState(page, value => value.activities.tender.status === 'complete')
  expect(complete.activities.tender).toMatchObject({ order: { ...kit, count: 5 }, remainingCount: 0, remainingMs: 0, nextAt: null, queue: [] })
  expect(complete.inventory.scrap).toBe(45)
  expect(complete.inventory['capture-kit']).toBe(5)
  expect(complete.stats.crafted).toBe(original.stats.crafted + 5)
  expect(complete.xp.Crafting).toBe(original.xp.Crafting + 60)
  expect(complete.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
  expectSaved(complete, original)
  expect(sent.map(entry => entry.command.type)).toEqual(['extendFiniteProduction'])
  await noOverflow(page)
})

test('extends the explicit Bud, retains its unavailable-worker draft, and rejects other-session count and tail edits before accepting fresh review', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  for (const order of [kit, blade]) original = run(original, { type: 'queueActivity', workerId: 'tender', order })
  const workerId = original.buds[1].id
  await load(page, username, original, '#woodcutting')
  const sent = requests(page)
  let dialog = await open(page, 'Fiber')
  await expect(dialog.getByRole('region', { name: 'Finite work extension preview', exact: true })).toContainText('Coilbit')
  await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
  const extended = (await save(page)).state
  expectOnlyCounts(extended, original, workerId, 6, 6)
  expect(sent[0].command).toMatchObject({ type: 'extendFiniteProduction', workerId, additionalCount: 2 })
  await page.reload()
  await expect(page.getByRole('region', { name: 'Woodcutting Bud', exact: true })).toContainText('Paused. · 6 left')
  dialog = await open(page, 'Fiber')
  await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('3')
  await post(page, { type: 'stopActivity', workerId })
  await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: workerId }, quantity: 1, unitPrice: 10 })
  await expect(dialog).toContainText('This configured work changed since the editor opened.')
  await expect(dialog.getByRole('region', { name: 'Finite work extension preview', exact: true })).toContainText('Coilbit')
  await expect(dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })).toHaveValue('3')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
  expect(sent).toHaveLength(1)
  const removed = await state(page)
  expect(removed.buds.some(bud => bud.id === workerId)).toBe(false)
  expect(removed.activities[workerId]).toBeUndefined()
  expect(removed.activities.tender).toEqual(original.activities.tender)
  expectSaved(removed, original)
  await page.screenshot({ path: info.outputPath('finite-extension-unavailable-worker.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.evaluate(() => { window.location.hash = '#mining' })
  const other = await page.context().newPage()
  try {
    await other.goto('/#mining')
    await expect(tender(other)).toBeVisible()
    dialog = await open(page)
    await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
    let changed: PlayerView | undefined
    await page.route('**/api/command', async route => {
      await open(other)
      changed = (await save(other)).state
      await route.continue()
    }, { times: 1 })
    let rejected = await save(page, 409)
    expect(rejected.message).toMatch(/changed/i)
    expect(rejected.state.activities).toEqual(changed!.activities)
    expect(rejected.state.activities.tender).toMatchObject({ order: { ...scrap, count: 7 }, remainingCount: 7 })
    await expect(dialog).toContainText('The additional cycles were not confirmed.')
    await expect(dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })).toHaveValue('2')
    await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    dialog = await open(page)
    await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
    await page.route('**/api/command', async route => {
      const moving = response(other)
      await other.getByRole('list', { name: 'Tender queue', exact: true }).getByRole('button', { name: 'Move Scrap Blade up', exact: true }).click()
      const reply = await moving
      expect(reply.status()).toBe(200)
      changed = (await reply.json()).state
      await route.continue()
    }, { times: 1 })
    rejected = await save(page, 409)
    expect(rejected.message).toMatch(/changed/i)
    expect(rejected.state.activities).toEqual(changed!.activities)
    expect(rejected.state.activities.tender.queue).toEqual([blade, kit])
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    dialog = await open(page)
    await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
    const refreshed = (await save(page)).state
    expect(refreshed.activities.tender).toEqual({ ...original.activities.tender, order: { ...scrap, count: 9 }, remainingCount: 9, queue: [blade, kit] })
    expect(refreshed.activities[workerId]).toBeUndefined()
    expectSaved(refreshed, original)
    expect(sent.map(entry => entry.command.type)).toEqual(['extendFiniteProduction', 'extendFiniteProduction', 'extendFiniteProduction', 'extendFiniteProduction'])
    await noOverflow(page)
  } finally { await other.close() }
})

test('adds two cycles to a paused reserve hold, keeps earned time through reload and a floor edit, then awards exactly three crafts after explicit resume', async ({ page }, info) => {
  const username = await register(page), at = Date.now() - 10_000
  let original = fixture(username, { ...kit, count: 1 }, false, at)
  original.inventory = { scrap: 9 }
  original = run(original, { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }, at + 1_000)
  original = advance(original, at + 5_000).state
  original = run(original, { type: 'pauseActivity', workerId: 'tender' })
  expect(original.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, remainingCount: 1 })
  await load(page, username, original, '#crafting/capture-kit')
  const sent = requests(page), dialog = await open(page, 'Capture Kit')
  await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
  await expect(dialog).toContainText('The held cycle keeps its earned time')
  await expect(dialog).toContainText('This assignment stays paused.')
  await expect(dialog).toContainText('An unfinished or reserve-held cycle is already included in that remaining count.')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('finite-extension-reserve-held.png') })
  const extended = (await save(page)).state
  expectOnlyCounts(extended, original, 'tender', 3, 3)
  await page.reload()
  expectOnlyCounts(await state(page), original, 'tender', 3, 3)
  await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
  const floor = page.getByRole('dialog', { name: 'Production input floor', exact: true })
  await floor.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('0')
  let saving = response(page)
  await floor.getByRole('button', { name: 'Save production floor', exact: true }).click()
  let reply = await saving
  expect(reply.status()).toBe(200)
  const lowered = (await reply.json()).state as PlayerView
  expect(lowered.activities).toEqual(extended.activities)
  expect(lowered.inventory).toEqual({ scrap: 9 })
  expect(lowered.stats.crafted).toBe(original.stats.crafted)
  expect(lowered.xp.Crafting).toBe(original.xp.Crafting)
  saving = response(page)
  await tender(page).getByRole('button', { name: 'Resume', exact: true }).click()
  reply = await saving
  expect(reply.status()).toBe(200)
  const resumed = (await reply.json()).state as PlayerView
  expect(resumed.activities.tender).toMatchObject({ remainingMs: 0, remainingCount: 3, reserveHeld: true })
  expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt)
  const earned = await appState(page, value => value.stats.crafted > original.stats.crafted, 8_000)
  expect(earned.stats.crafted).toBe(original.stats.crafted + 1)
  expect(earned.activities.tender.remainingCount).toBe(2)
  expect(earned.activities.tender.nextAt).toBe(resumed.lastAt + 5_000)
  const complete = await appState(page, value => value.activities.tender.status === 'complete', 20_000)
  expect(complete.activities.tender).toMatchObject({ order: { ...kit, count: 3 }, remainingCount: 0, remainingMs: 0, nextAt: null, queue: [] })
  expect(complete.activities.tender.reserveHeld).toBeUndefined()
  expect(complete.inventory).toEqual({ 'capture-kit': 3 })
  expect(complete.stats.crafted).toBe(original.stats.crafted + 3)
  expect(complete.xp.Crafting).toBe(original.xp.Crafting + 36)
  expect(complete.activities[original.buds[1].id]).toEqual(original.activities[original.buds[1].id])
  expectSaved(complete, original)
  expect((await state(page)).stats.crafted).toBe(original.stats.crafted + 3)
  expect(sent.map(entry => entry.command.type)).toEqual(['extendFiniteProduction', 'setProductionReserve', 'resumeActivity'])
})

test('preserves an awarded maker roll and saved intent, finishes only the extended remaining crafts, and refuses a final cycle held by storage', async ({ page }, info) => {
  const username = await register(page), at = Date.now() - 10_000
  let original = fixture(username, blade, false, at)
  original.inventory = { scrap: 30, fiber: 20 }
  original.equipment = Array.from({ length: inventoryCapacity(original) - 2 }, (_, index) => ({
    id: `extend-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1, technique: 'Strike' as const,
  }))
  original = advance(original, at + 7_000).state
  expect(original.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 1, remainingMs: 7_000 })
  expect(original.pendingRewards.tender.gear).toHaveLength(1)
  const pending = structuredClone(original.pendingRewards.tender.gear[0])
  expect(pending.maker).toBe(username)
  await load(page, username, original, '#crafting/scrap-blade')
  const sent = requests(page), dialog = await open(page, 'Scrap Blade')
  await expect(dialog).toContainText('Already-awarded pending output is kept and is not counted again.')
  await expect(dialog).toContainText('Maker signature is kept.')
  await expect(dialog).toContainText('configured total of 3')
  await page.screenshot({ path: info.outputPath('finite-extension-pending-maker.png') })
  const extended = (await save(page)).state
  expectOnlyCounts(extended, original, 'tender', 3, 2)
  expect(extended.pendingRewards.tender.gear).toEqual([pending])
  expect(extended.inventory).toEqual({ scrap: 26, fiber: 19 })
  await page.reload()
  expect((await state(page)).pendingRewards.tender.gear).toEqual([pending])
  await page.evaluate(() => { window.location.hash = '#inventory' })
  const upgrades = page.locator('details[aria-label="Permanent upgrades"]')
  if (await upgrades.getAttribute('open') === null) await upgrades.locator('summary').click()
  const upgrading = response(page)
  await page.getByRole('button', { name: 'Upgrade Storage Racks', exact: true }).click()
  const upgradeReply = await upgrading
  expect(upgradeReply.status()).toBe(200)
  const freed = (await upgradeReply.json()).state as PlayerView
  expect(freed.inventory).toEqual({ scrap: 20, fiber: 9 })
  expect(freed.pendingRewards).toEqual({})
  expect(freed.equipment).toEqual([...original.equipment, pending])
  expect(freed.activities.tender).toMatchObject({ status: 'running', remainingCount: 2, remainingMs: 7_000 })
  expect(freed.activities.tender.nextAt).toBe(freed.lastAt + 7_000)
  const complete = await appState(page, value => value.activities.tender.status === 'complete', 25_000)
  expect(complete.inventory).toEqual({ scrap: 12, fiber: 7 })
  expect(complete.equipment.filter(gear => gear.id === pending.id)).toEqual([pending])
  const additional = complete.equipment.filter(gear => !freed.equipment.some(previous => previous.id === gear.id))
  expect(additional).toHaveLength(2)
  expect(additional.map(gear => ({ definitionId: gear.definitionId, maker: gear.maker }))).toEqual([
    { definitionId: 'scrap-blade', maker: username }, { definitionId: 'scrap-blade', maker: username },
  ])
  expect(complete.stats.crafted).toBe(original.stats.crafted + 2)
  expect(complete.xp.Crafting).toBe(original.xp.Crafting + 28)
  expect(complete.activities.tender).toMatchObject({ order: { ...blade, count: 3 }, status: 'complete', remainingCount: 0 })
  expectSaved(complete, original)
  expect(sent.map(entry => entry.command.type)).toEqual(['extendFiniteProduction', 'buyUpgrade'])

  const heldAt = Date.now() - 10_000
  let held = fixture(username, { ...blade, count: 1 }, false, heldAt)
  held = run(held, { type: 'queueActivity', workerId: 'tender', order: quartz })
  held = run(held, { type: 'setProductionReserve', itemId: 'scrap', floor: 57 }, heldAt + 1_000)
  held.equipment = original.equipment
  // Earn the cycle before pausing. A partial cycle would correctly refuse Resume into full storage;
  // an earned reserve hold can finish once its floor permits and keep its one awarded roll pending.
  held = advance(held, heldAt + 7_000).state
  held = run(held, { type: 'pauseActivity', workerId: 'tender' })
  expect(held.activities.tender).toMatchObject({ status: 'paused', reserveHeld: true, remainingMs: 0, remainingCount: 1 })
  expect(held.pendingRewards).toEqual({})
  await load(page, username, held, '#crafting/scrap-blade')
  const other = await page.context().newPage()
  try {
    await other.goto('/#crafting/scrap-blade')
    await expect(tender(other)).toBeVisible()
    await open(page, 'Scrap Blade')
    await page.route('**/api/command', async route => {
      await other.bringToFront()
      const lowered = await post(other, { type: 'setProductionReserve', itemId: 'scrap', floor: 0 })
      expect(lowered.activities.tender).toEqual(held.activities.tender)
      const resumed = await post(other, { type: 'resumeActivity', workerId: 'tender' })
      expect(resumed.activities.tender).toMatchObject({ status: 'running', reserveHeld: true, remainingMs: 0, remainingCount: 1 })
      expect(resumed.activities.tender.nextAt).toBe(resumed.lastAt)
      await appState(other, value => value.activities.tender.remainingCount === 0, 8_000)
      await page.bringToFront()
      await route.continue()
    }, { times: 1 })
    const rejected = await save(page, 409)
    expect(rejected.message).toMatch(/unfinished finite/i)
    expect(rejected.state.activities.tender).toMatchObject({ order: { ...blade, count: 1 }, remainingCount: 0, status: 'blocked', queue: [quartz] })
    expect(rejected.state.pendingRewards.tender.gear).toHaveLength(1)
    expect(rejected.state.pendingRewards.tender.gear[0].maker).toBe(username)
    expect(rejected.state.stats.crafted).toBe(held.stats.crafted + 1)
    await expect(dialogOn(page).getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
    await dialogOn(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(tender(page).getByRole('button', { name: 'Add Scrap Blade cycles', exact: true })).toHaveCount(0)
    expectSaved(rejected.state, held)
    await noOverflow(page)
  } finally { await other.close() }
})

test('refuses true post-click completion and promotion without reviving the finished order or extending its successor, then allows fresh explicit review', async ({ page }, info) => {
  const username = await register(page)
  for (const promotion of [false, true]) {
    let original = fixture(username, { ...scrap, count: 1 })
    if (promotion) original = run(original, { type: 'queueActivity', workerId: 'tender', order: { ...kit, count: 50 } })
    await load(page, username, original)
    const other = await page.context().newPage()
    try {
      await other.goto('/#mining')
      await expect(tender(other)).toBeVisible()
      const sent = requests(page), dialog = await open(page)
      await dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
      let baseline: GameState | undefined
      await page.route('**/api/command', async route => {
        // The reviewed command has already left the page. A real second session resumes time.
        await other.bringToFront()
        const resumed = await post(other, { type: 'resumeActivity', workerId: 'tender' })
        baseline = run(original, { type: 'resumeActivity', workerId: 'tender' }, resumed.lastAt)
        await appState(other, value => promotion ? value.activities.tender.order.kind === 'craft' : value.activities.tender.status === 'complete', 8_000)
        await page.bringToFront()
        await route.continue()
      }, { times: 1 })
      const rejected = await save(page, 409)
      expect(rejected.message).toMatch(promotion ? /changed/i : /unfinished finite/i)
      expect(rejected.state).toEqual(publicState(advance(baseline!, rejected.state.lastAt).state))
      expect(rejected.state.stats.gathered).toBe(original.stats.gathered + 1)
      expect(rejected.state.xp.Mining).toBe(original.xp.Mining + 8)
      expect(rejected.state.activities.tender.order).toEqual(promotion ? { ...kit, count: 50 } : { ...scrap, count: 1 })
      if (!promotion) expect(rejected.state.activities.tender.remainingCount).toBe(0)
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('region', { name: 'Finite work extension preview', exact: true })).toContainText('Tender · Scrap')
      await expect(dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })).toHaveValue('2')
      await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
      await page.screenshot({ path: info.outputPath(`finite-extension-${promotion ? 'promotion' : 'completion'}-refused.png`) })
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      if (promotion) {
        await page.evaluate(() => { window.location.hash = '#crafting/capture-kit' })
        const fresh = await open(page, 'Capture Kit')
        await fresh.getByRole('spinbutton', { name: 'Additional cycles', exact: true }).fill('2')
        const extended = (await save(page)).state
        const reconciled = advance(baseline!, extended.lastAt).state
        expectOnlyCounts(extended, baseline!, 'tender', 52, reconciled.activities.tender.remainingCount! + 2)
        expect(sent).toHaveLength(2)
        expect(sent[1].command).toMatchObject({ type: 'extendFiniteProduction', workerId: 'tender', additionalCount: 2 })
      } else {
        await expect(tender(page).getByRole('button', { name: 'Add Scrap cycles', exact: true })).toHaveCount(0)
        expect(sent).toHaveLength(1)
      }
      expectSaved(rejected.state, original)
      await noOverflow(page)
    } finally { await other.close() }
  }
})

test('accepts the exact configured limit and recovers a committed lost response with the original request without adding twice', async ({ page }) => {
  const username = await register(page), original = fixture(username, { ...kit, count: 9_998 })
  await load(page, username, original, '#crafting/capture-kit')
  const sent = requests(page), dialog = await open(page, 'Capture Kit')
  const input = dialog.getByRole('spinbutton', { name: 'Additional cycles', exact: true })
  await input.fill('3')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
  await input.fill('2')
  await expect(dialog).toContainText('configured total of 10,000')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeEnabled()
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Add cycles', exact: true }).click()
  await expect(dialog).toContainText('The additional cycles were not confirmed.')
  await expect(dialog.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  const retried = (await reply.json()).state as PlayerView
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  expect(retried).toEqual(committed)
  expectOnlyCounts(retried, original, 'tender', 10_000, 10_000)
  await page.reload()
  await expect(tender(page)).toContainText('Paused. · 10,000 left')
  expectOnlyCounts(await state(page), original, 'tender', 10_000, 10_000)
  const atLimit = await open(page, 'Capture Kit')
  await expect(atLimit).toContainText('This order already has the maximum 10,000 configured cycles.')
  await expect(atLimit.getByRole('button', { name: 'Add cycles', exact: true })).toBeDisabled()
  await atLimit.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toHaveLength(2)
  await noOverflow(page)
})
