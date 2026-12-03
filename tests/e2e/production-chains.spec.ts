import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

const craft = (recipeId: string, count: number, markMaker?: boolean) => ({ kind: 'craft' as const, recipeId, count, ...(markMaker === undefined ? {} : { markMaker }) })
const tunerStock = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 4, fiber: 4 }

async function register(page: Page) {
  const username = `chain_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Crafting chains 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username]) }
  finally { await pool.end() }
}

function pausedWork(username: string, inventory: Record<string, number>) {
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = inventory
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 50 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 20 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[1].id }, fixture.lastAt).state
  return fixture
}

async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function load(page: Page, username: string, fixture: GameState, recipeId: string, name: string) {
  await seed(username, fixture)
  await page.goto(`/#crafting/${recipeId}`)
  await page.reload()
  const details = page.getByRole('region', { name: `${name} details`, exact: true })
  await expect(details).toBeVisible()
  return details
}
function requests(page: Page) {
  const sent: GameCommand[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON().command)
  })
  return sent
}
function commandResponse(page: Page) {
  return page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/command')
}
async function post(page: Page, command: GameCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('inspects and cancels a fixed chain without commands, saves it separately, then explicitly applies it', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedWork(username, tunerStock)
  const details = await load(page, username, fixture, 'portal-tuner', 'Portal Tuner')
  const sent = requests(page)
  const before = await state(page)
  await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('2')
  await details.getByLabel('Maker signature', { exact: true }).check()
  await details.getByRole('combobox', { name: 'Make', exact: true }).selectOption('continuous')
  await expect(details.getByRole('button', { name: 'Build crafting chain', exact: true })).toBeDisabled()
  await expect(details).toContainText('Choose a finite quantity to build a crafting chain.')
  await details.getByRole('combobox', { name: 'Make', exact: true }).selectOption('quantity')
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
  await expect(dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true })).toHaveValue('2')
  await expect(dialog.getByRole('combobox', { name: 'Chain worker', exact: true })).toHaveValue('tender')
  await dialog.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const compound = dialog.getByRole('article', { name: 'Portal Compound material', exact: true })
  await expect(compound).toContainText('Needed 2 · Owned 1 · Use from stock 1 · Missing 1')
  await compound.locator('summary').filter({ hasText: /^Sources for Portal Compound$/ }).click()
  await expect(compound).toContainText('Synthesis')
  await expect(compound.getByRole('link')).toHaveCount(0)
  await compound.getByRole('combobox', { name: 'Recipe for Portal Compound', exact: true }).selectOption('other-source')
  await expect(dialog).toContainText('Hold all required leaf materials first')
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await compound.getByRole('combobox', { name: 'Recipe for Portal Compound', exact: true }).selectOption('portal-compound')
  await dialog.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await expect(dialog.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Portal Compound')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText([
    'Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles · Maker signature',
  ])
  await expect(confirmed).toContainText('Replaces Scrap and 0 queued orders. Unfinished cycle progress is discarded.')
  await confirmed.locator('summary').filter({ hasText: /^Stock assumptions$/ }).click()
  await expect(confirmed).toContainText('Portal Compound: 2 consumed · 1 from 1 held · 1 crafted.')
  await expect(dialog).toContainText('Other workers keep their work and may spend these materials later.')
  await noOverflow(page)
  await confirmed.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('chain-inspection.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  expect((await state(page)).inventory).toEqual(before.inventory)

  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await dialog.getByRole('button', { name: 'Save chain as plan', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Chain plan slot', exact: true }).selectOption('1')
  await dialog.getByLabel('Chain plan name', { exact: true }).fill('Tomorrow fixed tuners')
  await expect(dialog).toContainText('Current work continues unchanged.')
  await dialog.getByRole('button', { name: 'Save compiled plan', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan'])
  const saved = await state(page)
  const orders = [craft('portal-compound', 1), craft('portal-tuner', 2, true)]
  expect(saved.productionPlans).toEqual([null, { name: 'Tomorrow fixed tuners', orders }])
  expect(saved.activities).toEqual(before.activities)
  expect(saved.inventory).toEqual(before.inventory)
  expect(saved.pendingRewards).toEqual(before.pendingRewards)
  await page.reload()
  await expect(page.getByRole('article', { name: 'Production plan 2', exact: true })).toContainText('Tomorrow fixed tuners')
  await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('2')
  await details.getByLabel('Maker signature', { exact: true }).check()
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const applying = commandResponse(page)
  await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
  const response = await applying
  expect(response.status()).toBe(200)
  const applied = (await response.json()).state as PlayerView
  await expect(dialog).toHaveCount(0)
  expect(sent.map(command => command.type)).toEqual(['authorProductionPlan', 'applyProductionChain'])
  expect(applied.activities.tender).toMatchObject({ order: orders[0], queue: [orders[1]], remainingCount: 1, status: 'running' })
  expect(applied.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(applied.inventory).toEqual(before.inventory)
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(applied.productionPlans).toEqual(saved.productionPlans)
  await noOverflow(page)
})

test('refreshes a changed compiled batch and rejects a competing work change before a fresh confirmation', async ({ page }, info) => {
  const username = await register(page)
  const fixture = pausedWork(username, tunerStock)
  const details = await load(page, username, fixture, 'portal-tuner', 'Portal Tuner')
  const sent = requests(page)
  await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('2')
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('listitem')).toHaveText(['Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles'])

  fixture.inventory = { ...tunerStock, 'portal-compound': 2 }
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(confirmed.getByRole('alert')).toContainText('changed', { timeout: 15_000 })
  await expect(dialog.getByRole('button', { name: 'Confirm chain application', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true })).toHaveValue('2')
  await expect(confirmed.getByRole('listitem')).toHaveText(['Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles'])
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(fixture.activities)
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(confirmed.getByRole('listitem')).toHaveText(['Portal Tuner · 2 cycles'])
  await expect(dialog.getByRole('button', { name: 'Confirm chain application', exact: true })).toBeEnabled()

  // Hold an ordinary read in transit so another session's genuine command races the
  // displayed confirmation. The real command endpoint must independently reject it.
  let releaseRefresh!: () => void
  const refreshGate = new Promise<void>(resolve => { releaseRefresh = resolve })
  const polling = page.waitForRequest(request => request.method() === 'GET' && new URL(request.url()).pathname === '/api/state')
  await page.route('**/api/state', async route => { await refreshGate; await route.continue().catch(() => {}) })
  let competing!: PlayerView
  try {
    await polling
    competing = await post(page, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } })
    const rejection = commandResponse(page)
    await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
    const rejected = await rejection
    expect(rejected.status()).toBe(409)
    const rejectedBody = await rejected.json()
    expect(rejectedBody.message).toMatch(/changed/i)
    expect(rejectedBody.state.activities).toEqual(competing.activities)
    expect(rejectedBody.state.inventory).toEqual(competing.inventory)
  } finally {
    releaseRefresh()
    await page.unroute('**/api/state')
  }
  await expect(confirmed.getByRole('alert')).toContainText('changed')
  await expect(dialog.getByRole('button', { name: 'Confirm chain application', exact: true })).toBeDisabled()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('chain-stale-confirmation.png') })
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  await expect(confirmed).toContainText('Replaces Scrap and 1 queued orders.')
  const acceptance = commandResponse(page)
  await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
  const accepted = await acceptance
  expect(accepted.status()).toBe(200)
  const applied = (await accepted.json()).state as PlayerView
  await expect(dialog).toHaveCount(0)
  expect(applied.activities.tender).toMatchObject({ order: craft('portal-tuner', 2, false), queue: [] })
  expect(applied.activities[fixture.buds[1].id]).toEqual(competing.activities[fixture.buds[1].id])
  expect(applied.productionPlans).toBeUndefined()
  expect(sent.map(command => command.type)).toEqual(['applyProductionChain', 'applyProductionChain'])
})

test('requires held leaf materials and an eligible explicit worker before applying a six-order capture chain', async ({ page }, info) => {
  const username = await register(page)
  const supplies = { scrap: 3, quartz: 1, 'portal-dust': 2, greens: 2, basalt: 1, resin: 1, 'mirror-bloom': 1, driftwood: 1, eel: 1 }
  const fixture = pausedWork(username, supplies)
  const details = await load(page, username, fixture, 'tide-kit', 'Tide Capture Kit')
  const before = await state(page)
  const sent = requests(page)
  await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption(fixture.buds[0].id)
  await expect(dialog).toContainText('This Bud lacks the required work aptitude.')
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('combobox', { name: 'Chain worker', exact: true })).toHaveValue(fixture.buds[0].id)
  await dialog.getByRole('combobox', { name: 'Chain worker', exact: true }).selectOption('tender')
  await dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true }).fill('2')
  await expect(dialog).toContainText('Hold all required leaf materials first')
  await expect(dialog.getByRole('button', { name: 'Preview chain', exact: true })).toBeDisabled()
  await dialog.getByRole('spinbutton', { name: 'Final recipe cycles', exact: true }).fill('1')
  await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
  const confirmed = dialog.getByRole('region', { name: 'Confirmed chain', exact: true })
  await expect(confirmed.getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText([
    'Capture Kit · 1 cycle', 'Portal Compound · 2 cycles', 'Prism Capture Kit · 1 cycle',
    'Prism Compound · 1 cycle', 'Tide Compound · 1 cycle', 'Tide Capture Kit · 1 cycle',
  ])
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(before.activities)
  expect((await state(page)).inventory).toEqual(before.inventory)
  await noOverflow(page)
  await confirmed.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('six-order-chain.png') })
  const applying = commandResponse(page)
  await dialog.getByRole('button', { name: 'Confirm chain application', exact: true }).click()
  const response = await applying
  expect(response.status()).toBe(200)
  const applied = (await response.json()).state as PlayerView
  await expect(dialog).toHaveCount(0)
  expect(applied.activities.tender).toMatchObject({ order: craft('capture-kit', 1), queue: [
    craft('portal-compound', 2), craft('prism-kit', 1), craft('prism-compound', 1), craft('tide-compound', 1), craft('tide-kit', 1),
  ] })
  expect(applied.activities[fixture.buds[1].id]).toEqual(before.activities[fixture.buds[1].id])
  expect(applied.inventory).toEqual(before.inventory)
  expect(applied.pendingRewards).toEqual(before.pendingRewards)
  expect(sent.map(command => command.type)).toEqual(['applyProductionChain'])
})
