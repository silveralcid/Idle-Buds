import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
type Kind = 'plan' | 'setup'
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 6 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 3 } as const
const kit = { kind: 'craft', recipeId: 'capture-kit', count: 2 } as const
const blade = { kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true } as const
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
const action = (kind: Kind) => kind === 'plan' ? 'Confirm application' : 'Confirm setup application'
const commandType = (kind: Kind) => kind === 'plan' ? 'applyProductionPlan' : 'applyProductionSetup'

async function register(page: Page) {
  const username = `apply_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Saved application browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(username: string, count = 6) {
  let value = progressedFixture(username, Date.now() - 1_000)
  value.formation = []
  value.inventory = {}
  value.upgrades.tool = 0
  value.productionPlans = [{ name: 'Supply batch', orders: [kit, blade] }]
  value.productionSetups = [{ name: 'Supply team', workers: [
    { workerId: 'tender', orders: [kit, blade] },
    { workerId: value.buds[0].id, orders: [{ ...kit, count: 1 }, { ...blade, count: 2 }] },
  ] }]
  value.presets = [{ name: 'Keep lineup', budIds: [value.buds[2].id], weapon: null, armor: null }]
  value = run(value, { type: 'startActivity', workerId: value.buds[1].id, order: fiber })
  value = run(value, { type: 'pauseActivity', workerId: value.buds[1].id })
  value = run(value, { type: 'startActivity', workerId: value.buds[0].id, order: { ...kit, count: 6 } })
  value = run(value, { type: 'startActivity', workerId: 'tender', order: { ...scrap, count } })
  value = run(value, { type: 'queueActivity', workerId: 'tender', order: fiber })
  return run(value, { type: 'pauseActivity', workerId: 'tender' }, value.lastAt + 500)
}
async function load(page: Page, username: string, value: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}
/** Observe normal application reads, without a second state-polling loop. */
async function appState(page: Page, ready: (value: PlayerView) => boolean = () => true, timeout = 20_000): Promise<PlayerView> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const reply = await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state', { timeout: Math.max(1, deadline - Date.now()) })
    expect(reply.status(), await reply.text()).toBe(200)
    const value = (await reply.json()).state as PlayerView
    if (ready(value)) return value
  }
  throw new Error('The application did not observe the required state before the deadline.')
}
async function post(page: Page, command: GameCommand) {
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
async function open(page: Page, kind: Kind) {
  await page.getByRole('article', { name: `Production ${kind} 1`, exact: true }).getByRole('button', { name: `Apply ${kind}`, exact: true }).click()
  return page.getByRole('dialog', { name: kind === 'plan' ? 'Apply Supply batch' : 'Apply setup: Supply team', exact: true })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function unchanged(actual: PlayerView, before: PlayerView) {
  expect(actual.activities).toEqual(before.activities)
  expect(actual.inventory).toEqual(before.inventory)
  expect(actual.pendingRewards).toEqual(before.pendingRewards)
  expect(actual.productionPlans).toEqual(before.productionPlans)
  expect(actual.productionSetups).toEqual(before.productionSetups)
  expect(actual.presets).toEqual(before.presets)
  expect(actual.buds).toEqual(before.buds)
  expect(actual.loadout).toEqual(before.loadout)
}
// Literal public contract, independent of the production snapshot helpers.
function reviewed(value: PlayerView, kind: Kind) {
  const work = (id: string) => value.activities[id] ? { order: value.activities[id].order, queue: value.activities[id].queue } : null
  return kind === 'plan'
    ? { type: 'applyProductionPlan', slot: 0, workerId: 'tender', plan: value.productionPlans![0], work: work('tender') }
    : { type: 'applyProductionSetup', slot: 0, workerIds: ['tender', value.buds[0].id], setup: value.productionSetups![0], work: [work('tender'), work(value.buds[0].id)] }
}
async function editSource(page: Page, before: PlayerView, kind: Kind) {
  if (kind === 'plan') {
    const plan: ProductionPlan = { name: 'Supply batch', orders: [{ ...kit, count: 4 }, blade] }
    return post(page, { type: 'authorProductionPlan', slot: 0, plan, expected: JSON.stringify(before.productionPlans![0]) })
  }
  const setup: ProductionSetup = { name: 'Supply team', workers: [
    { workerId: 'tender', orders: [{ ...kit, count: 4 }, blade] },
    structuredClone(before.productionSetups![0]!.workers[1]),
  ] }
  return post(page, { type: 'authorProductionSetup', slot: 0, setup, expected: JSON.stringify(before.productionSetups![0]) })
}

for (const kind of ['plan', 'setup'] as const) {
  test(`${kind}: polling retains reviewed source and replacement work until explicit local refresh or cancellation`, async ({ page }, info) => {
    const username = await register(page), initial = fixture(username)
    await load(page, username, initial)
    const before = await state(page), sent = requests(page), dialog = await open(page, kind)
    await expect(dialog).toContainText('Capture Kit · 2 cycles')
    await expect(dialog).toContainText('Unfinished cycle progress is discarded.')
    const changed = await editSource(page, before, kind)
    await expect(dialog.getByRole('alert')).toContainText('changed', { timeout: 15_000 })
    await expect(dialog).toContainText('Capture Kit · 2 cycles')
    await expect(dialog).not.toContainText('Capture Kit · 4 cycles')
    await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
    await page.screenshot({ path: info.outputPath(`${kind}-stale-application-review.png`) })
    await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
    await expect(dialog).toContainText('Capture Kit · 4 cycles')
    await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeEnabled()
    await noOverflow(page)
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect(sent).toEqual([])
    unchanged(await state(page), changed)
  })

  for (const race of ['saved source', 'selected work'] as const) {
    test(`${kind}: the real server atomically refuses an in-flight change to ${race}, then accepts a refreshed application`, async ({ page }, info) => {
      const username = await register(page), initial = fixture(username)
      await load(page, username, initial)
      const before = await state(page), sent = requests(page), dialog = await open(page, kind)
      let competing: PlayerView | undefined
      await page.route('**/api/command', async route => {
        expect(route.request().postDataJSON().command.type).toBe(commandType(kind))
        competing = race === 'saved source' ? await editSource(page, before, kind)
          : await post(page, { type: 'queueActivity', workerId: 'tender', order: { ...kit, count: 1 } })
        await route.continue()
      }, { times: 1 })
      const rejecting = response(page)
      await dialog.getByRole('button', { name: action(kind), exact: true }).click()
      const refused = await rejecting
      expect(refused.status()).toBe(409)
      const refusal = await refused.json()
      expect(refusal.message).toBe(`This saved ${kind} or configured work changed. Refresh the review and confirm again.`)
      unchanged(refusal.state, competing!)
      expect(sent).toHaveLength(1)
      expect(JSON.parse((sent[0].command as { expected: string }).expected)).toEqual(reviewed(before, kind))
      await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
      await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
      const accepting = response(page)
      await dialog.getByRole('button', { name: action(kind), exact: true }).click()
      const accepted = await accepting
      expect(accepted.status()).toBe(200)
      const applied = (await accepted.json()).state as PlayerView
      await expect(dialog).toHaveCount(0)
      expect(applied.activities.tender).toMatchObject({ order: { ...kit, count: race === 'saved source' ? 4 : 2 }, queue: [blade], status: 'blocked' })
      if (kind === 'setup') expect(applied.activities[initial.buds[0].id]).toMatchObject({ order: { ...kit, count: 1 }, queue: [{ ...blade, count: 2 }], status: 'blocked' })
      else expect(applied.activities[initial.buds[0].id]).toEqual(before.activities[initial.buds[0].id])
      expect(applied.activities[initial.buds[1].id]).toEqual(before.activities[initial.buds[1].id])
      expect(applied.inventory).toEqual(before.inventory)
      expect(applied.pendingRewards).toEqual(before.pendingRewards)
      expect(applied.productionPlans).toEqual(competing!.productionPlans)
      expect(applied.productionSetups).toEqual(competing!.productionSetups)
      expect(sent.map(entry => entry.command.type)).toEqual([commandType(kind), commandType(kind)])
      expect(sent[1].id).not.toBe(sent[0].id)
      expect(JSON.parse((sent[1].command as { expected: string }).expected)).toEqual(reviewed(competing!, kind))
      await noOverflow(page)
      await page.screenshot({ path: info.outputPath(`${kind}-${race.replaceAll(' ', '-')}-recovered.png`) })
    })
  }

  test(`${kind}: ordinary elapsed progress keeps the reviewed configuration confirmable and retains earned output`, async ({ page }) => {
    const username = await register(page), initial = fixture(username, 1_000)
    await load(page, username, initial)
    const sent = requests(page), dialog = await open(page, kind)
    const resumed = await post(page, { type: 'resumeActivity', workerId: 'tender' })
    const progressed = await appState(page, value => value.stats.gathered > resumed.stats.gathered)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeEnabled()
    expect(sent).toEqual([])
    const accepting = response(page)
    await dialog.getByRole('button', { name: action(kind), exact: true }).click()
    const reply = await accepting
    expect(reply.status()).toBe(200)
    const applied = (await reply.json()).state as PlayerView
    expect(applied.activities.tender).toMatchObject({ order: kit, queue: [blade], remainingCount: 2 })
    expect(applied.stats.gathered).toBeGreaterThanOrEqual(progressed.stats.gathered)
    expect(applied.xp.Mining).toBeGreaterThanOrEqual(progressed.xp.Mining)
    expect(JSON.parse((sent[0].command as { expected: string }).expected)).toEqual(reviewed(resumed, kind))
    expect(applied.productionPlans).toEqual(initial.productionPlans)
    expect(applied.productionSetups).toEqual(initial.productionSetups)
  })

  test(`${kind}: a committed response loss retries the original UUID and snapshot even after the saved source changes`, async ({ page }, info) => {
    const username = await register(page), initial = fixture(username)
    await load(page, username, initial)
    const before = await state(page), sent = requests(page), dialog = await open(page, kind)
    let committed: PlayerView | undefined
    await page.route('**/api/command', async route => {
      const reply = await route.fetch()
      expect(reply.status()).toBe(200)
      committed = (await reply.json()).state
      await route.abort('failed')
    }, { times: 1 })
    await dialog.getByRole('button', { name: action(kind), exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('close this dialog')
    await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
    expect(committed!.activities.tender).toMatchObject({ order: kit, queue: [blade] })
    const changed = await editSource(page, committed!, kind)
    await page.screenshot({ path: info.outputPath(`${kind}-committed-response-lost.png`) })
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    const retry = page.getByRole('button', { name: 'Retry action', exact: true })
    await expect(retry).toBeEnabled()
    const retrying = response(page)
    await retry.click()
    const reply = await retrying
    expect(reply.status()).toBe(200)
    expect((await reply.json()).state).toEqual(committed)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual(sent[0])
    expect(JSON.parse((sent[0].command as { expected: string }).expected)).toEqual(reviewed(before, kind))
    await expect(retry).toHaveCount(0)
    const recovered = await state(page)
    unchanged(recovered, changed)
    await noOverflow(page)
  })
}

test('setup entry reordering preserves the displayed review, and explicit remapping requires a fresh review before applying', async ({ page }, info) => {
  const username = await register(page), initial = fixture(username)
  await load(page, username, initial)
  const before = await state(page), sent = requests(page), dialog = await open(page, 'setup')
  const reversed: ProductionSetup = { name: 'Supply team', workers: [...before.productionSetups![0]!.workers].reverse() }
  await post(page, { type: 'authorProductionSetup', slot: 0, setup: reversed, expected: JSON.stringify(before.productionSetups![0]) })
  await expect(dialog.getByRole('alert')).toContainText('changed', { timeout: 15_000 })
  await expect(dialog.getByRole('combobox', { name: 'Worker for entry 1', exact: true })).toHaveValue('tender')
  await expect(dialog.getByRole('button', { name: 'Confirm setup application', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog.getByRole('combobox', { name: 'Worker for entry 1', exact: true })).toHaveValue(before.buds[0].id)
  await expect(dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true })).toHaveValue('tender')
  await dialog.getByRole('combobox', { name: 'Worker for entry 1', exact: true }).selectOption('tender')
  await expect(dialog.getByRole('button', { name: 'Confirm setup application', exact: true })).toBeDisabled()
  await dialog.getByRole('combobox', { name: 'Worker for entry 2', exact: true }).selectOption(before.buds[0].id)
  await expect(dialog.getByRole('button', { name: 'Confirm setup application', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm setup application', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('setup-remapped-reviewed-order.png') })
  const applying = response(page)
  await dialog.getByRole('button', { name: 'Confirm setup application', exact: true }).click()
  const reply = await applying
  expect(reply.status()).toBe(200)
  const applied = (await reply.json()).state as PlayerView
  expect(applied.activities.tender).toMatchObject({ order: { ...kit, count: 1 }, queue: [{ ...blade, count: 2 }] })
  expect(applied.activities[before.buds[0].id]).toMatchObject({ order: kit, queue: [blade] })
  expect(applied.productionSetups![0]).toEqual(reversed)
  expect(sent[0].command).toMatchObject({ type: 'applyProductionSetup', workerIds: ['tender', before.buds[0].id] })
})

test('natural queue promotion invalidates the plan replacement review without erasing earned output', async ({ page }) => {
  const username = await register(page), initial = fixture(username, 1)
  await load(page, username, initial)
  const sent = requests(page), dialog = await open(page, 'plan')
  const resumed = await post(page, { type: 'resumeActivity', workerId: 'tender' })
  const promoted = await appState(page, value => value.activities.tender.order.kind === 'gather' && value.activities.tender.order.nodeId === 'earth-fiber')
  await expect(dialog.getByRole('alert')).toContainText('changed')
  await expect(dialog.getByRole('button', { name: 'Confirm application', exact: true })).toBeDisabled()
  await expect(dialog).toContainText('Scrap')
  expect(promoted.stats.gathered).toBeGreaterThan(resumed.stats.gathered)
  expect(promoted.inventory.scrap).toBe(1)
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm application', exact: true })).toBeEnabled()
  const applying = response(page)
  await dialog.getByRole('button', { name: 'Confirm application', exact: true }).click()
  const reply = await applying
  expect(reply.status()).toBe(200)
  const applied = (await reply.json()).state as PlayerView
  expect(applied.inventory.scrap).toBe(1)
  expect(JSON.parse((sent[0].command as { expected: string }).expected).work).toEqual({ order: fiber, queue: [] })
})
