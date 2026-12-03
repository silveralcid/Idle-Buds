import { queueActionSnapshot } from '../../src/game/queue-actions.ts'
import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { applyCommand, inventoryCapacity } from '../../src/game/index.ts'
import type { FiniteCraftOrder, GameCommand, GameState, PlayerView, ProductionOrder } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const craft = (recipeId: string, count: number, markMaker?: boolean): FiniteCraftOrder => ({ kind: 'craft', recipeId, count, ...(markMaker === undefined ? {} : { markMaker }) })
const orders = [craft('portal-compound', 1), craft('portal-tuner', 2, true)]
const tail: ProductionOrder = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }
const stock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state

async function register(page: Page) {
  const username = `qc_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queued crafting chains 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string, inventory: Record<string, number> = stock) {
  let state = progressedFixture(name, Date.now() - 1_500)
  state.formation = []
  state.upgrades.tool = 0
  state.inventory = { ...inventory }
  state.productionPlans = [0, 1, 2].map(index => ({ name: `Keep plan ${index}`, orders: [structuredClone(tail)] }))
  state.productionSetups = [0, 1, 2].map(index => ({ name: `Keep setup ${index}`, workers: [{ workerId: 'tender', orders: [structuredClone(tail)] }] }))
  state = run(state, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  state = run(state, { type: 'queueActivity', order: tail })
  state = run(state, { type: 'startActivity', workerId: state.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } })
  state = run(state, { type: 'pauseActivity' }, state.lastAt + 1_000)
  return run(state, { type: 'pauseActivity', workerId: state.buds[1].id })
}
async function load(page: Page, username: string, value: GameState, recipeId = 'portal-tuner', name = 'Portal Tuner') {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.goto(`/#crafting/${recipeId}`)
  await page.reload()
  const details = page.getByRole('region', { name: `${name} details`, exact: true })
  await expect(details).toBeVisible()
  return details
}
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function post(page: Page, command: GameCommand) {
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
async function open(page: Page, details: Locator, count = 2, placement: 'replace' | 'queue' = 'queue', maker = true) {
  await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill(String(count))
  if (maker) await details.getByLabel('Maker signature', { exact: true }).check()
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
  await expect(dialog.getByRole('combobox', { name: 'Chain placement', exact: true })).toHaveValue('replace')
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption('tender')
  if (placement === 'queue') await dialog.getByRole('combobox', { name: 'Chain placement', exact: true }).selectOption('queue')
  return dialog
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectSaved(kept: PlayerView, before: PlayerView) {
  expect(kept.productionPlans).toEqual(before.productionPlans)
  expect(kept.productionSetups).toEqual(before.productionSetups)
}

test('reviews, compares, opens separate saving and cancels without commands, then appends the exact chain while keeping work and every saved slot', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.equipment = Array.from({ length: inventoryCapacity(original) - 5 }, (_, index) => ({ id: `qc-browser-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  original.pendingRewards = { tender: { items: { minnow: 1 }, gear: [] }, Mining: { items: { basalt: 1 }, gear: [] } }
  const details = await load(page, username, original)
  const before = await state(page), sent = requests(page)
  for (const worker of ['tender', original.buds[1].id]) {
    expect(before.activities[worker].status).toBe('paused')
    expect(before.activities[worker].remainingMs).toBeGreaterThan(0)
    expect(before.activities[worker].remainingMs).toBeLessThan(before.activities[worker].durationMs)
  }
  expect(before.pendingRewards).toEqual(original.pendingRewards)
  let dialog = await open(page, details, 2, 'replace')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Confirmed chain', exact: true })).toContainText('Unfinished cycle progress is discarded.')
  await dialog.getByRole('combobox', { name: 'Chain placement', exact: true }).selectOption('queue')
  await expect(dialog.getByRole('region', { name: 'Confirmed chain', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const compound = dialog.getByRole('article', { name: 'Portal Compound material', exact: true })
  await expect(compound).toContainText('Needed 2 · Owned 1 · Use from stock 1 · Missing 1')
  await compound.locator('summary').filter({ hasText: /^Sources for Portal Compound$/ }).click()
  await expect(compound.getByRole('link')).toHaveCount(0)
  await compound.getByRole('combobox', { name: 'Recipe for Portal Compound', exact: true }).selectOption('other-source')
  await expect(dialog.getByRole('region', { name: 'Confirmed chain', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await compound.getByRole('combobox', { name: 'Recipe for Portal Compound', exact: true }).selectOption('portal-compound')
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this queue$/ }).click()
  const comparison = dialog.getByRole('region', { name: 'Worker comparison for this queue', exact: true })
  await expect(comparison.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Keeps Scrap and 1 existing queued orders.')
  await expect(comparison).not.toContainText('Replaces')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText(['Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles · Maker signature'])
  await expect(confirmed.getByRole('list', { name: 'Kept current order', exact: true })).toContainText('Scrap · 6 cycles')
  await expect(confirmed.getByRole('list', { name: 'Existing queue', exact: true })).toContainText('Scrap Blade · 1 cycle · Maker signature')
  await expect(confirmed.getByRole('region', { name: 'Queue usage', exact: true })).toContainText('1 existing + 2 chain = 3 of 5 waiting slots.')
  await expect(confirmed).toContainText('Paused work stays paused.')
  await expect(dialog).toContainText('Current and earlier queued work may consume the shown inputs before this chain starts.')
  await confirmed.locator('summary').filter({ hasText: /^Stock assumptions$/ }).click()
  await expect(confirmed).toContainText('Portal Compound: 2 consumed · 1 from 1 held · 1 crafted.')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('queued-chain-preview.png') })
  await dialog.getByRole('button', { name: 'Save chain as plan', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: 'Save compiled plan', exact: true })).toBeVisible()
  await expect(dialog).toContainText('Current work continues unchanged.')
  await dialog.getByRole('button', { name: 'Back to chain', exact: true }).click()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.activities).toEqual(before.activities)
  expect(canceled.inventory).toEqual(before.inventory)
  expect(canceled.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(canceled, before)

  dialog = await open(page, details)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const queued = (await reply.json()).state as PlayerView
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toMatchObject({ type: 'queueProductionChain', workerId: 'tender', root: craft('portal-tuner', 2, true) })
  expect(queued.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [tail, ...orders] } })
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.pendingRewards).toEqual(before.pendingRewards)
  expectSaved(queued, before)
  await page.reload()
  expect((await state(page)).activities).toEqual(queued.activities)
  expectSaved(await state(page), before)
  await noOverflow(page)
})

test('requires a fresh review after root, worker or placement edits and appends to an explicitly selected same-skill Bud', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username, { ...stock, 'portal-compound': 2 })
  const worker = original.buds[0].id
  original = run(original, { type: 'startActivity', workerId: worker, order: craft('capture-kit', 6) })
  original = run(original, { type: 'pauseActivity', workerId: worker })
  const details = await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, details)
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption(worker)
  await expect(confirmed).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true }).fill('1')
  await expect(confirmed).toHaveCount(0)
  await dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true }).fill('2')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Chain placement', exact: true }).selectOption('replace')
  await expect(confirmed).toHaveCount(0)
  await dialog.getByRole('combobox', { name: 'Chain placement', exact: true }).selectOption('queue')
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption(original.buds[4].id)
  await expect(dialog).toContainText('Start an activity before queuing another.')
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption(worker)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText(['Portal Tuner · 2 cycles · Maker signature'])
  await expect(confirmed.getByRole('region', { name: 'Queue usage', exact: true })).toContainText('0 existing + 1 chain = 1 of 5 waiting slots.')
  expect(sent).toEqual([])
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  const queued = (await reply.json()).state as PlayerView
  expect(sent[0].command).toMatchObject({ type: 'queueProductionChain', workerId: worker })
  expect(queued.activities).toEqual({ ...before.activities, [worker]: { ...before.activities[worker], queue: [craft('portal-tuner', 2, true)] } })
  expect(queued.inventory).toEqual(before.inventory)
  expectSaved(queued, before)
  await noOverflow(page)
})

test('keeps reviewed quantities frozen across a floor change and refuses a genuine in-flight tail race before refreshed confirmation', async ({ page }, info) => {
  const username = await register(page), original = fixture(username, { ...stock, 'portal-dust': 3, greens: 3 })
  const details = await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, details)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  const compiled = confirmed.getByRole('list', { name: 'Compiled orders', exact: true })
  await post(page, { type: 'setProductionReserve', itemId: 'portal-compound', floor: 1 })
  await expect(confirmed.getByRole('alert')).toContainText('before queueing.', { timeout: 15_000 })
  await expect(compiled.getByRole('listitem')).toHaveText(['Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles · Maker signature'])
  await expect(dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(compiled.getByRole('listitem')).toHaveText(['Portal Compound · 2 cycles', 'Portal Tuner · 2 cycles · Maker signature'])
  await confirmed.locator('summary').filter({ hasText: /^Stock assumptions$/ }).click()
  await expect(confirmed).toContainText('Floor 1 · protected 1 · spendable 0 · floor deficit 0.')
  expect(sent).toEqual([])
  let competing: PlayerView | undefined
  await page.route('**/api/command', async route => {
    competing = await post(page, { type: 'queueActivity', order: craft('capture-kit', 1) })
    await route.continue()
  }, { times: 1 })
  const rejecting = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  const rejected = await rejecting
  expect(rejected.status()).toBe(409)
  const refusal = await rejected.json()
  expect(refusal.message).toBe('This crafting chain or the selected work changed. Refresh the preview and confirm again.')
  expect(refusal.state.activities).toEqual(competing!.activities)
  expect(refusal.state.activities.tender.queue).toEqual([tail, craft('capture-kit', 1)])
  await expect(confirmed.getByRole('alert')).toContainText('before queueing.')
  await expect(dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true })).toBeDisabled()
  await expect(confirmed.getByRole('region', { name: 'Queue usage', exact: true })).toContainText('1 existing + 2 chain = 3 of 5 waiting slots.')
  await page.screenshot({ path: info.outputPath('queued-chain-stale-refusal.png') })
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(confirmed.getByRole('region', { name: 'Queue usage', exact: true })).toContainText('2 existing + 2 chain = 4 of 5 waiting slots.')
  const accepting = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  const accepted = await accepting
  expect(accepted.status()).toBe(200)
  const queued = (await accepted.json()).state as PlayerView
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, craft('capture-kit', 1), craft('portal-compound', 2), craft('portal-tuner', 2, true)] })
  expect(queued.inventory).toEqual(before.inventory)
  expect(queued.productionReserves).toEqual({ 'portal-compound': 1 })
  expectSaved(queued, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['queueProductionChain', 'queueProductionChain'])
  await noOverflow(page)
})

test('refuses a six-order chain in five waiting slots while retaining separate saving and authorized replacement', async ({ page }) => {
  const username = await register(page)
  const supplies = { scrap: 3, quartz: 1, 'portal-dust': 2, greens: 2, basalt: 1, resin: 1, 'mirror-bloom': 1, driftwood: 1, eel: 1 }
  const configured = fixture(username, supplies)
  const original = run(configured, { type: 'removeQueued', index: 0, expected: queueActionSnapshot(configured, 'tender', { type: 'removeQueued', index: 0 }) })
  const details = await load(page, username, original, 'tide-kit', 'Tide Capture Kit')
  const before = await state(page), sent = requests(page), dialog = await open(page, details, 1, 'queue', false)
  await expect(dialog).toContainText('This work queue is full.')
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Chain placement', exact: true }).selectOption('replace')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText([
    'Capture Kit · 1 cycle', 'Portal Compound · 2 cycles', 'Prism Capture Kit · 1 cycle', 'Prism Compound · 1 cycle', 'Tide Compound · 1 cycle', 'Tide Capture Kit · 1 cycle',
  ])
  await expect(confirmed).toContainText('Replaces Scrap and 0 queued orders. Unfinished cycle progress is discarded.')
  await dialog.getByRole('button', { name: 'Save chain as plan', exact: true }).click()
  await expect(dialog.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveCount(6)
  await dialog.getByRole('button', { name: 'Back to chain', exact: true }).click()
  expect(sent).toEqual([])
  const applying = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
  const reply = await applying
  expect(reply.status()).toBe(200)
  const applied = (await reply.json()).state as PlayerView
  expect(applied.activities.tender).toMatchObject({ order: craft('capture-kit', 1), remainingCount: 1, status: 'running', queue: [craft('portal-compound', 2), craft('prism-kit', 1), craft('prism-compound', 1), craft('tide-compound', 1), craft('tide-kit', 1)] })
  expect(applied.activities[before.buds[1].id]).toEqual(before.activities[before.buds[1].id])
  expect(applied.inventory).toEqual(before.inventory)
  expectSaved(applied, before)
  expect(sent.map(entry => entry.command.type)).toEqual(['applyProductionChain'])
  await noOverflow(page)
})

test('recovers a committed but lost chain response using visible Cancel and same-id Retry without duplicating any order', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  const details = await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, details)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    expect(route.request().postDataJSON().command.type).toBe('queueProductionChain')
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state as PlayerView
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('close this dialog')
  expect(committed!.activities.tender).toEqual({ ...before.activities.tender, queue: [tail, ...orders] })
  expect((await state(page)).activities).toEqual(committed!.activities)
  await expect(dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('queued-chain-lost-response.png') })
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
  expect(recovered.activities).toEqual({ ...before.activities, tender: { ...before.activities.tender, queue: [tail, ...orders] } })
  expect(recovered.inventory).toEqual(before.inventory)
  expectSaved(recovered, before)
  await noOverflow(page)
})

test('reviews a tuner-only chain against currently held compound without promising supplies after the kept Prism Kit prefix', async ({ page }) => {
  const username = await register(page)
  let original = fixture(username, { 'portal-compound': 1, 'capture-kit': 1, quartz: 1, scrap: 2, fiber: 2 })
  original = run(original, { type: 'startActivity', order: craft('prism-kit', 1) })
  original = run(original, { type: 'pauseActivity' }, original.lastAt + 500)
  const details = await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, details, 1)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Kept current order', exact: true })).toContainText('Prism Capture Kit · 1 cycle')
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText(['Portal Tuner · 1 cycle · Maker signature'])
  await confirmed.locator('summary').filter({ hasText: /^Stock assumptions$/ }).click()
  await expect(confirmed).toContainText('Portal Compound: 1 consumed · 1 from 1 held · 0 crafted.')
  await expect(dialog).toContainText('Their consumption is not forecast or reserved.')
  await expect(dialog).toContainText('The compiled orders stay fixed; they may wait for materials, reserve floors or storage and do not guarantee future stock.')
  expect(sent).toEqual([])
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Confirm chain queueing', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  const queued = (await reply.json()).state as PlayerView
  expect(queued.activities.tender).toEqual({ ...before.activities.tender, queue: [craft('portal-tuner', 1, true)] })
  expect(queued.activities.tender).toMatchObject({ status: 'paused', remainingMs: 5_500, nextAt: null })
  expect(queued.inventory).toEqual(before.inventory)
  expectSaved(queued, before)
  await noOverflow(page)
})
