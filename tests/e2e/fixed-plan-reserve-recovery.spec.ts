import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { AdvanceSummary, GameCommand, PlayerView, ProductionPlan } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

type Kind = 'batch' | 'chain' | 'reserve'
type Reply = { state: PlayerView; message: string; summary?: AdvanceSummary }
const target = 2
const unconfirmed = 'The outpost did not confirm that action. Retry it to recover the result.'
const reviewedPlan: ProductionPlan = { name: 'Reviewed saved plan', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 2 }] }
// Literal sources and orders keep these expectations independent of the snapshot and compiler helpers.
const reviewedSnapshot = '{"name":"Reviewed saved plan","orders":[{"count":2,"kind":"gather","nodeId":"earth-scrap"}]}'
const savedPlans: Record<'batch' | 'chain', ProductionPlan> = {
  batch: { name: 'Saved batch recovery', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] },
  chain: { name: 'Saved chain recovery', orders: [
    { kind: 'craft', recipeId: 'portal-compound', count: 1 },
    { kind: 'craft', recipeId: 'portal-tuner', count: 2, markMaker: true },
  ] },
}
const wording = {
  batch: { save: 'Save batch plan', back: 'Back to replenishment', slot: 'Batch plan slot', name: 'Batch plan name' },
  chain: { save: 'Save compiled plan', back: 'Back to chain', slot: 'Chain plan slot', name: 'Chain plan name' },
  reserve: { save: 'Save production floor' },
}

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

async function prepare(page: Page, kind: Kind) {
  const username = `fixed_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Fixed plan recovery 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()

  if (kind === 'chain') {
    // The existing progressed fixture unlocks the real intermediate/final recipes.
    // Six Scrap and six Fiber satisfy the preview while retaining the configured floors.
    const fixture = progressedFixture(username, Date.now())
    fixture.inventory = { 'portal-compound': 1, 'portal-dust': 1, greens: 1, scrap: 6, fiber: 6 }
    const url = process.env.DATABASE_URL
    if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
    assertTestDatabase(url)
    const pool = new Pool({ connectionString: url })
    try {
      const result = await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username])
      expect(result.rowCount).toBe(1)
    } finally { await pool.end() }
  }

  // All configured work, saved sources and floors use ordinary authenticated commands.
  await post(page, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 12 } })
  await post(page, { type: 'pauseActivity' })
  await post(page, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 5 } })
  for (const slot of [0, 1]) await post(page, { type: 'authorProductionPlan', slot, expected: 'null',
    plan: { name: `Keep plan ${slot + 1}`, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: slot + 3 }] } })
  await post(page, { type: 'authorProductionPlan', slot: target, plan: reviewedPlan, expected: 'null' })
  await post(page, { type: 'setProductionReserve', itemId: 'fiber', floor: 2 })
  await post(page, { type: 'setProductionReserve', itemId: 'scrap', floor: 1 })
  await page.goto(kind === 'chain' ? '/#crafting/portal-tuner' : '/#crafting/capture-kit')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  await expect(page.getByRole('article', { name: 'Production plan 3', exact: true }).getByRole('heading', { name: reviewedPlan.name, exact: true })).toBeVisible()
  const before = await state(page)
  expect(before.activities.tender).toMatchObject({ status: 'paused', nextAt: null,
    order: { kind: 'gather', nodeId: 'earth-scrap', count: 12 },
    queue: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] })
  expect(before.productionPlans).toHaveLength(3)
  expect(before.productionReserves).toEqual({ fiber: 2, scrap: 1 })
  return before
}

function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}

async function open(page: Page, kind: Kind): Promise<Locator> {
  if (kind === 'reserve') {
    await page.getByRole('region', { name: 'Production input reserves', exact: true }).getByRole('button', { name: 'Edit Scrap floor', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Production input floor', exact: true })
    await expect(dialog.getByRole('combobox', { name: 'Reserve item', exact: true })).toHaveValue('scrap')
    await dialog.getByRole('spinbutton', { name: 'Production floor', exact: true }).fill('5')
    return dialog
  }

  let dialog: Locator
  if (kind === 'batch') {
    await page.getByRole('region', { name: 'Capture Kit details', exact: true }).getByRole('button', { name: 'Replenish stock', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Replenish Capture Kit', exact: true })
    await dialog.getByRole('spinbutton', { name: 'Desired stock', exact: true }).fill('3')
    await dialog.getByRole('button', { name: 'Save batch as plan', exact: true }).click()
    const preview = dialog.getByRole('region', { name: 'Fixed batch plan preview', exact: true })
    await expect(preview).toContainText('Inventory 0 + Pending 0 = Counted stock 0')
    await expect(preview).toContainText('3 cycles → 3 Capture Kit')
  } else {
    const details = page.getByRole('region', { name: 'Portal Tuner details', exact: true })
    await details.getByRole('spinbutton', { name: 'Quantity', exact: true }).fill('2')
    await details.getByRole('checkbox', { name: 'Maker signature', exact: true }).check()
    await details.getByRole('button', { name: 'Build crafting chain', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Crafting chain', exact: true })
    await dialog.getByRole('button', { name: 'Preview chain', exact: true }).click()
    await expect(dialog.getByRole('region', { name: 'Confirmed chain', exact: true }).getByRole('list', { name: 'Compiled orders', exact: true }).getByRole('listitem')).toHaveText([
      'Portal Compound · 1 cycle', 'Portal Tuner · 2 cycles · Maker signature',
    ])
    await dialog.getByRole('button', { name: 'Save chain as plan', exact: true }).click()
  }
  await dialog.getByRole('combobox', { name: wording[kind].slot, exact: true }).selectOption(String(target))
  await dialog.getByRole('textbox', { name: wording[kind].name, exact: true }).fill(savedPlans[kind].name)
  return dialog
}

function expectedCommand(kind: Kind): GameCommand {
  return kind === 'reserve' ? { type: 'setProductionReserve', itemId: 'scrap', floor: 5 }
    : { type: 'authorProductionPlan', slot: target, plan: savedPlans[kind], expected: reviewedSnapshot }
}

function expectOnlySavedChange(actual: PlayerView, before: PlayerView, kind: Kind, later = false) {
  const whole = structuredClone(before)
  // Paused work has no scheduled rewards; only reconciliation time can advance.
  whole.lastAt = actual.lastAt
  if (kind === 'reserve') whole.productionReserves = { fiber: 2, scrap: later ? 7 : 5 }
  else whole.productionPlans![target] = { ...savedPlans[kind], name: later ? `Later ${kind} plan` : savedPlans[kind].name }
  expect(actual).toEqual(whole)
}

for (const { kind, dismissal } of [
  { kind: 'batch', dismissal: 'Cancel' },
  { kind: 'chain', dismissal: 'Cancel' },
  { kind: 'reserve', dismissal: 'Cancel' },
  { kind: 'batch', dismissal: 'Escape' },
  { kind: 'reserve', dismissal: 'Escape' },
] as const) {
  test(`${kind} save: ${dismissal} exposes the original retry without overwriting a later saved change`, async ({ page }, info) => {
    const before = await prepare(page, kind)
    const sent = requests(page)
    const dialog = await open(page, kind)
    const save = dialog.getByRole('button', { name: wording[kind].save, exact: true })
    expect(sent).toEqual([])
    let committed: Reply | undefined
    await page.route('**/api/command', async route => {
      const reply = await route.fetch()
      expect(reply.status(), await reply.text()).toBe(200)
      committed = await reply.json() as Reply
      await route.abort('failed')
    }, { times: 1 })
    await save.click()
    // The settled notice prevents a transient, pre-response enabled Cancel from passing.
    await expect(page.getByText(unconfirmed, { exact: true })).toBeVisible()
    await expect(save).toBeDisabled()
    if (kind === 'reserve') {
      await expect(dialog.getByRole('combobox', { name: 'Reserve item', exact: true })).toBeDisabled()
      await expect(dialog.getByRole('spinbutton', { name: 'Production floor', exact: true })).toBeDisabled()
    } else {
      await expect(dialog.getByRole('button', { name: wording[kind].back, exact: true })).toBeDisabled()
      await expect(dialog.getByRole('combobox', { name: wording[kind].slot, exact: true })).toBeDisabled()
      await expect(dialog.getByRole('textbox', { name: wording[kind].name, exact: true })).toBeDisabled()
    }
    expect(sent).toHaveLength(1)
    expect(sent[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    expect(sent[0].command).toEqual(expectedCommand(kind))
    expect(committed).toBeDefined()
    expectOnlySavedChange(committed!.state, before, kind)

    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true })
    if (dismissal === 'Cancel') {
      await cancel.scrollIntoViewIfNeeded()
      await expect(cancel).toBeVisible()
      await expect(cancel).toBeInViewport()
      // Capture the actual pending controls even when baseline fails the next assertion.
      await page.screenshot({ path: info.outputPath(`${kind}-pending-cancel.png`) })
      await expect(cancel).toBeEnabled()
    }

    // A later authorized write makes accidental re-execution observable after recovery.
    const later = await post(page, kind === 'reserve' ? { type: 'setProductionReserve', itemId: 'scrap', floor: 7 }
      : { type: 'renameProductionPlan', slot: target, name: `Later ${kind} plan` })
    expectOnlySavedChange(later, before, kind, true)
    if (dismissal === 'Cancel') await cancel.click()
    else await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(sent).toHaveLength(1)
    const retry = page.getByRole('button', { name: 'Retry action', exact: true })
    await expect(retry).toBeEnabled()
    const recovered = page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
    await retry.click()
    const reply = await recovered
    expect(reply.status()).toBe(200)
    expect(await reply.json()).toEqual(committed)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual(sent[0])
    await expect(retry).toHaveCount(0)
    if (kind === 'reserve') {
      const floors = page.getByRole('region', { name: 'Production input reserves', exact: true })
      await expect(floors).toContainText('Scrap · floor 7')
      await expect(floors.getByRole('button', { name: 'Edit Scrap floor', exact: true })).toBeEnabled()
    } else {
      const slot = page.getByRole('article', { name: 'Production plan 3', exact: true })
      await expect(slot.getByRole('heading', { name: `Later ${kind} plan`, exact: true })).toBeVisible()
      await expect(slot.getByRole('button', { name: 'Edit plan', exact: true })).toBeEnabled()
    }
    expectOnlySavedChange(await state(page), before, kind, true)
  })
}
