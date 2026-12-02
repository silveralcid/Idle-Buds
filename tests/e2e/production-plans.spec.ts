import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `plans_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Production plans 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function state(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username]) }
  finally { await pool.end() }
}

async function crafting(page: Page) {
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
}

async function noOverflow(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth])
  expect(widths[1]).toBeLessThanOrEqual(widths[0])
}

test('players save, inspect, rename, reload, apply to an eligible Bud and delete a production plan', async ({ page }, testInfo) => {
  const username = await register(page)
  await crafting(page)
  const plans = page.getByRole('region', { name: 'Production plans', exact: true })
  const slot = plans.getByRole('article', { name: 'Production plan 1', exact: true })
  await expect(slot.getByRole('button', { name: 'Save current work' })).toBeDisabled()
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  await seed(username, fixture)
  await page.reload()
  await crafting(page)

  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
  const kit = page.getByRole('region', { name: 'Capture Kit details', exact: true })
  await kit.getByRole('spinbutton', { name: 'Quantity' }).fill('2')
  await kit.getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities.tender?.status).toBe('blocked')
  await page.getByRole('button', { name: 'Select Scrap Blade', exact: true }).click()
  const blade = page.getByRole('region', { name: 'Scrap Blade details', exact: true })
  await blade.getByLabel('Maker signature').check()
  await blade.getByRole('button', { name: 'Queue Scrap Blade', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities.tender.queue.length).toBe(1)
  await slot.getByRole('button', { name: 'Save current work' }).click()
  await page.getByRole('dialog', { name: 'Save production plan' }).getByLabel('Plan name').fill('Supplies')
  await page.getByRole('dialog').getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(slot.getByRole('heading', { name: 'Supplies' })).toBeVisible()
  await expect(slot).toContainText('Capture Kit · 2 cycles')
  await expect(slot).toContainText('Scrap Blade · 1 cycle · Maker signature')
  await expect(slot).toContainText('Can apply and wait: Missing required inputs.')

  await slot.getByRole('button', { name: 'Rename', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Plan name').fill('Crafting supplies')
  await page.getByRole('dialog').getByRole('button', { name: 'Save plan', exact: true }).click()
  await expect(slot.getByRole('button', { name: 'Rename', exact: true })).toBeFocused()
  await page.reload()
  await crafting(page)
  await expect(slot.getByRole('heading', { name: 'Crafting supplies' })).toBeVisible()
  await noOverflow(page)
  await plans.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('production-plans.png') })

  await plans.getByLabel('Plan worker').selectOption(fixture.buds[2].id)
  await expect(slot).toContainText('Remove this Bud from the battle formation first.')
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  await plans.getByLabel('Plan worker').selectOption(fixture.buds[0].id)
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Other workers are kept in place.')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
  expect((await state(page)).activities[fixture.buds[0].id]).toBeUndefined()
  const tender = (await state(page)).activities.tender
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm application' }).click()
  await expect.poll(async () => (await state(page)).activities[fixture.buds[0].id]?.order).toEqual({ kind: 'craft', recipeId: 'capture-kit', count: 2 })
  const applied = await state(page)
  expect(applied.activities.tender).toEqual(tender)
  expect(applied.activities[fixture.buds[0].id].queue).toEqual([{ kind: 'craft', recipeId: 'scrap-blade', count: 1, markMaker: true }])
  expect(applied.activities[fixture.buds[0].id].status).toBe('blocked')
  await slot.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete plan', exact: true }).click()
  await expect(slot.getByRole('heading', { name: 'Slot 1 · Empty' })).toBeVisible()
  expect((await state(page)).activities).toEqual(applied.activities)
  await noOverflow(page)
})

test('locked later orders explain the blocker and replacement needs an explicit confirmation', async ({ page }, testInfo) => {
  const username = await register(page)
  let fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.discoveries = []
  fixture.productionPlans = [{ name: 'Advanced gear', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] }]
  fixture = applyCommand(fixture, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 10 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'queueActivity', order: { kind: 'gather', nodeId: 'earth-fiber', count: 3 } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity' }, fixture.lastAt + 1_000).state
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
  const slot = page.getByRole('article', { name: 'Production plan 1', exact: true })
  await expect(slot).toContainText('Discover this recipe before crafting it.')
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  expect((await state(page)).activities.tender).toEqual(fixture.activities.tender)

  fixture.discoveries = ['tide-resonator']
  await seed(username, fixture)
  await page.reload()
  await crafting(page)
  await slot.getByRole('button', { name: 'Apply plan', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Apply Advanced gear' })
  await expect(dialog).toContainText('Replaces Scrap and its 1 queued order. Unfinished cycle progress is discarded.')
  await expect(dialog).toContainText('Completed output and pending rewards are kept.')
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('production-plan-confirmation.png') })
  await dialog.getByRole('button', { name: 'Confirm application' }).click()
  await expect.poll(async () => (await state(page)).activities.tender.order).toEqual({ kind: 'craft', recipeId: 'capture-kit', count: 2 })
  const after = await state(page)
  expect(after.activities.tender).toMatchObject({ status: 'blocked', remainingCount: 2, remainingMs: 5_000, queue: [{ kind: 'craft', recipeId: 'tide-resonator', count: 1 }] })
  expect(after.inventory).toEqual({})
})
