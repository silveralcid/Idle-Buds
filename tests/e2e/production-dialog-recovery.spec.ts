import { expect, test, type Locator, type Page } from '@playwright/test'
import type { AdvanceSummary, GameCommand, PlayerView, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'

test.use({ actionTimeout: 15_000 })

type Kind = 'plan' | 'setup'
type Mode = 'author' | 'capture' | 'rename'
type Reply = { state: PlayerView; message: string; summary?: AdvanceSummary }
const target = 2
const unconfirmed = 'The outpost did not confirm that action. Retry it to recover the result.'
const stale = 'This saved slot changed while you were editing. Close the editor and reopen it before saving.'
const reviewedPlan: ProductionPlan = { name: 'Reviewed plan', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }
const reviewedSetup: ProductionSetup = { name: 'Reviewed setup', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }] }
// Literal reviewed sources keep the command expectations independent of the snapshot helper.
const planSnapshot = '{"name":"Reviewed plan","orders":[{"count":2,"kind":"gather","nodeId":"earth-scrap"}]}'
const setupSnapshot = '{"name":"Reviewed setup","workers":[{"orders":[{"count":2,"kind":"gather","nodeId":"earth-scrap"}],"workerId":"tender"}]}'

async function post(page: Page, command: GameCommand): Promise<PlayerView> {
  const reply = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command },
  })
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}

async function prepare(page: Page) {
  const username = `dialog_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production dialog recovery 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()

  // All fixture writes use the authenticated API. Pausing before queueing freezes live work.
  await post(page, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 12 } })
  await post(page, { type: 'pauseActivity' })
  await post(page, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } })
  for (const slot of [0, 1]) {
    await post(page, { type: 'authorProductionPlan', slot, expected: 'null',
      plan: { name: `Keep plan ${slot + 1}`, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: slot + 3 }] } })
    await post(page, { type: 'authorProductionSetup', slot, expected: 'null',
      setup: { name: `Keep setup ${slot + 1}`, workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: slot + 3 }] }] } })
  }
  await post(page, { type: 'authorProductionPlan', slot: target, plan: reviewedPlan, expected: 'null' })
  await post(page, { type: 'authorProductionSetup', slot: target, setup: reviewedSetup, expected: 'null' })
  await page.goto('/#crafting')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  await expect(slot(page, 'plan').getByRole('heading', { name: reviewedPlan.name, exact: true })).toBeVisible()
  await expect(slot(page, 'setup').getByRole('heading', { name: reviewedSetup.name, exact: true })).toBeVisible()
  const before = await state(page)
  expect(before.activities.tender).toMatchObject({ status: 'paused', nextAt: null,
    order: { kind: 'gather', nodeId: 'earth-scrap', count: 12 },
    queue: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] })
  expect(before.productionPlans).toHaveLength(3)
  expect(before.productionSetups).toHaveLength(3)
  return before
}

function slot(page: Page, kind: Kind) {
  return page.getByRole('article', { name: `Production ${kind} ${target + 1}`, exact: true })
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

async function open(page: Page, kind: Kind, mode: Mode, name: string): Promise<Locator> {
  if (kind === 'setup' && mode === 'capture') {
    const section = page.getByRole('region', { name: 'Production setups', exact: true })
    await section.locator('summary').filter({ hasText: /^Choose workers to save/ }).click()
    await section.getByRole('checkbox', { name: /^Tender · / }).check()
  }
  const button = mode === 'author' ? `Edit ${kind}` : mode === 'capture' ? `Replace saved ${kind}` : kind === 'plan' ? 'Rename' : 'Rename setup'
  await slot(page, kind).getByRole('button', { name: button, exact: true }).click()
  const title = mode === 'author' ? 'Edit' : mode === 'capture' ? 'Save' : 'Rename'
  const dialog = page.getByRole('dialog', { name: `${title} production ${kind}`, exact: true })
  await dialog.getByLabel(kind === 'plan' ? 'Plan name' : 'Setup name', { exact: true }).fill(name)
  if (mode === 'author') await dialog.getByRole('article', { name: 'Order 1', exact: true }).getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('7')
  return dialog
}

function saved(kind: Kind, mode: Mode, name: string): ProductionPlan | ProductionSetup {
  const orders: ProductionPlan['orders'] = mode === 'capture'
    ? [{ kind: 'gather', nodeId: 'earth-scrap', count: 12 }, { kind: 'gather', nodeId: 'earth-fiber', count: 5 }]
    : [{ kind: 'gather', nodeId: 'earth-scrap', count: mode === 'author' ? 7 : 2 }]
  return kind === 'plan' ? { name, orders } : { name, workers: [{ workerId: 'tender', orders }] }
}

function command(kind: Kind, mode: Mode, name: string): GameCommand {
  if (kind === 'plan') {
    if (mode === 'author') return { type: 'authorProductionPlan', slot: target, plan: saved(kind, mode, name) as ProductionPlan, expected: planSnapshot }
    return mode === 'capture' ? { type: 'saveProductionPlan', slot: target, name, workerId: 'tender' }
      : { type: 'renameProductionPlan', slot: target, name }
  }
  if (mode === 'author') return { type: 'authorProductionSetup', slot: target, setup: saved(kind, mode, name) as ProductionSetup, expected: setupSnapshot }
  return mode === 'capture' ? { type: 'saveProductionSetup', slot: target, name, workerIds: ['tender'] }
    : { type: 'renameProductionSetup', slot: target, name }
}

function expectOnlySavedSlot(actual: PlayerView, before: PlayerView, kind: Kind, expected: ProductionPlan | ProductionSetup) {
  const whole = structuredClone(before)
  // Paused work and fresh accounts have no scheduled rewards; only reconciliation time advances.
  whole.lastAt = actual.lastAt
  if (kind === 'plan') whole.productionPlans![target] = expected as ProductionPlan
  else whole.productionSetups![target] = expected as ProductionSetup
  expect(actual).toEqual(whole)
}

for (const kind of ['plan', 'setup'] as const) for (const mode of ['author', 'capture', 'rename'] as const) {
  test(`${kind} ${mode}: visible Cancel exposes the original retry after a committed response is lost`, async ({ page }, info) => {
    const before = await prepare(page)
    const sent = requests(page)
    const name = `Recovered ${kind} ${mode}`
    const dialog = await open(page, kind, mode, name)
    const save = dialog.getByRole('button', { name: `Save ${kind}`, exact: true })
    let committed: Reply | undefined
    await page.route('**/api/command', async route => {
      const reply = await route.fetch()
      expect(reply.status(), await reply.text()).toBe(200)
      committed = await reply.json() as Reply
      await route.abort('failed')
    }, { times: 1 })
    await save.click()
    // Wait for the settled pending state; checking Cancel immediately after click could pass spuriously.
    await expect(page.getByText(unconfirmed, { exact: true })).toBeVisible()
    await expect(save).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
    expect(sent).toHaveLength(1)
    expect(sent[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    expect(sent[0].command).toEqual(command(kind, mode, name))
    expect(committed).toBeDefined()
    expectOnlySavedSlot(committed!.state, before, kind, saved(kind, mode, name))

    // A later authorized write makes accidental re-execution distinguishable from receipt replay.
    const laterName = `Later ${kind} version`
    const later = await post(page, kind === 'plan' ? { type: 'renameProductionPlan', slot: target, name: laterName }
      : { type: 'renameProductionSetup', slot: target, name: laterName })
    expectOnlySavedSlot(later, before, kind, saved(kind, mode, laterName))
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
    if (mode === 'author') {
      await cancel.scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath(`${kind}-pending-cancel.png`) })
    }
    await cancel.click()
    await expect(dialog).toHaveCount(0)
    expect(sent).toHaveLength(1)
    const retry = page.getByRole('button', { name: 'Retry action', exact: true })
    await expect(retry).toBeEnabled()
    const recovered = response(page)
    await retry.click()
    const reply = await recovered
    expect(reply.status()).toBe(200)
    expect(await reply.json()).toEqual(committed)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual(sent[0])
    await expect(retry).toHaveCount(0)
    await expect(slot(page, kind).getByRole('heading', { name: laterName, exact: true })).toBeVisible()
    await expect(slot(page, kind).getByRole('button', { name: `Edit ${kind}`, exact: true })).toBeEnabled()
    expectOnlySavedSlot(await state(page), before, kind, saved(kind, mode, laterName))
  })
}

test('Escape retains recovery of a lost authoring refusal without overwriting a concurrently saved plan', async ({ page }) => {
  const before = await prepare(page)
  const sent = requests(page)
  const dialog = await open(page, 'plan', 'author', 'Losing plan draft')
  const winner: ProductionPlan = { name: 'Concurrent plan', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 9 }] }
  let refused: Reply | undefined
  await page.route('**/api/command', async route => {
    // Hold the browser request while another authenticated command changes the reviewed source.
    const concurrent = await post(page, { type: 'authorProductionPlan', slot: target, plan: winner, expected: planSnapshot })
    expectOnlySavedSlot(concurrent, before, 'plan', winner)
    const reply = await route.fetch()
    expect(reply.status(), await reply.text()).toBe(409)
    refused = await reply.json() as Reply
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(page.getByText(unconfirmed, { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Save plan', exact: true })).toBeDisabled()
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toEqual(command('plan', 'author', 'Losing plan draft'))
  expect(refused?.message).toBe(stale)
  expectOnlySavedSlot(refused!.state, before, 'plan', winner)
  const newer = { ...winner, name: 'After refusal' }
  expectOnlySavedSlot(await post(page, { type: 'renameProductionPlan', slot: target, name: newer.name }), before, 'plan', newer)

  // Escape already closes the native modal on baseline; the six pointer cases qualify the defect.
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(sent).toHaveLength(1)
  const recovered = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await recovered
  expect(reply.status()).toBe(409)
  expect(await reply.json()).toEqual(refused)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toHaveCount(0)
  await expect(page.getByText(stale, { exact: true })).toBeVisible()
  await expect(slot(page, 'plan').getByRole('heading', { name: newer.name, exact: true })).toBeVisible()
  await expect(slot(page, 'plan').getByRole('button', { name: 'Edit plan', exact: true })).toBeEnabled()
  expectOnlySavedSlot(await state(page), before, 'plan', newer)
})
