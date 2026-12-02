import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function account(page: Page) {
  const username = `workers_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Worker comparison 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username]) }
  finally { await pool.end() }
}

async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
function commands(page: Page) {
  const result: unknown[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/api/command')) result.push(request.postDataJSON()) })
  return result
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('actual recipe comparison explains cycle times and eligibility, then starts only the explicitly selected worker', async ({ page }, info) => {
  const username = await account(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  Object.assign(fixture.buds[0], { xp: 0, trait: 'Keen', bond: 0 })
  fixture.buds[0].ivs.craft = 0
  await seed(username, fixture)
  await page.goto('/#crafting/capture-kit')
  await page.reload()
  const kit = page.getByRole('region', { name: 'Capture Kit details', exact: true })
  const sent = commands(page)
  await kit.getByRole('spinbutton', { name: 'Quantity' }).fill('2')
  await kit.locator('summary').filter({ hasText: /^Compare workers for this order$/ }).click()
  const comparison = kit.getByRole('region', { name: 'Worker comparison for this order', exact: true })
  await expect(comparison).toContainText('Cycle times are theoretical')
  await expect(comparison.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('5s per cycle')
  const pebbleback = comparison.getByRole('article', { name: /^Pebbleback/ })
  await expect(pebbleback).toContainText('4.955s per cycle')
  await expect(pebbleback).toContainText('Will wait: Missing required inputs.')
  await expect(comparison.getByRole('article', { name: /^Coilbit/ })).toContainText('This Bud lacks the required work aptitude.')
  await expect(comparison.getByRole('article', { name: /^Spriglet/ })).toContainText('Battle formation')
  await pebbleback.getByRole('button', { name: /^Select Pebbleback/ }).click()
  await expect(kit.getByRole('combobox', { name: 'Worker', exact: true })).toHaveValue(fixture.buds[0].id)
  expect(sent).toEqual([])
  const before = await state(page)
  expect(before.activities).toEqual({})
  expect(before.inventory).toEqual({})
  expect(before.pendingRewards).toEqual(fixture.pendingRewards)
  await noOverflow(page)
  await comparison.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('actual-order-workers.png') })
  await kit.getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities[fixture.buds[0].id]?.order).toEqual({ kind: 'craft', recipeId: 'capture-kit', count: 2 })
  expect(sent).toHaveLength(1)
  const after = await state(page)
  expect(after.activities.tender).toBeUndefined()
  expect(after.activities[fixture.buds[0].id].status).toBe('blocked')
})

test('switching the compared Bud preserves a nondefault order and a new commitment never selects a substitute', async ({ page }, info) => {
  const username = await account(page)
  let fixture = progressedFixture(username, Date.now())
  fixture = applyCommand(fixture, { type: 'startActivity', workerId: fixture.buds[0].id, order: { kind: 'gather', nodeId: 'glass-quartz' } }, fixture.lastAt).state
  fixture = applyCommand(fixture, { type: 'pauseActivity', workerId: fixture.buds[0].id }, fixture.lastAt).state
  await seed(username, fixture)
  await page.goto('/#mining')
  await page.reload()
  const panel = page.getByRole('region', { name: 'Mining Bud', exact: true })
  await expect(panel.getByRole('combobox', { name: 'Activity', exact: true })).toHaveValue('glass-quartz')
  const sent = commands(page)
  await panel.locator('summary').filter({ hasText: /^Compare workers for this order$/ }).click()
  const comparison = panel.getByRole('region', { name: 'Worker comparison for this order', exact: true })
  const shardram = comparison.getByRole('article', { name: /^Shardram/ })
  await expect(shardram).toContainText('Quartz')
  await expect(shardram).toContainText('Also unassigns: Pebbleback')
  await shardram.getByRole('button', { name: /^Select Shardram/ }).click()
  await expect(panel.getByRole('combobox', { name: 'Bud', exact: true })).toHaveValue(fixture.buds[4].id)
  await expect(panel.getByRole('combobox', { name: 'Activity', exact: true })).toHaveValue('glass-quartz')
  expect((await state(page)).activities).toEqual(fixture.activities)
  fixture.formation = [fixture.buds[4].id]
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(panel).toContainText('Selected worker is unavailable or committed. Choose another worker explicitly.', { timeout: 15_000 })
  await expect(panel.getByRole('combobox', { name: 'Bud', exact: true })).toHaveValue(fixture.buds[4].id)
  await expect(panel.getByRole('button', { name: /^Assign / })).toHaveCount(0)
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual(fixture.activities)
  await noOverflow(page)
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('committed-selection.png') })
})

test('saved-plan comparisons check every order and removed selected workers block both apply and make', async ({ page }, info) => {
  const username = await account(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.inventory = {}
  fixture.discoveries = []
  fixture.productionPlans = [{ name: 'Advanced supplies', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }, { kind: 'craft', recipeId: 'tide-resonator', count: 1 }] }]
  await seed(username, fixture)
  await page.goto('/#crafting/capture-kit')
  await page.reload()
  const kit = page.getByRole('region', { name: 'Capture Kit details', exact: true })
  const plans = page.getByRole('region', { name: 'Production plans', exact: true })
  const slot = plans.getByRole('article', { name: 'Production plan 1', exact: true })
  const sent = commands(page)
  await slot.locator('summary').filter({ hasText: /^Compare workers for this plan$/ }).click()
  await expect(slot.getByRole('article', { name: 'Tender work comparison', exact: true })).toContainText('Win a Hollowtide patrol')
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  fixture.discoveries = ['tide-resonator']
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeEnabled({ timeout: 15_000 })
  const selectedId = fixture.buds[0].id
  await slot.getByRole('article', { name: /^Pebbleback/ }).getByRole('button', { name: /^Select Pebbleback/ }).click()
  await kit.getByRole('combobox', { name: 'Worker', exact: true }).selectOption(selectedId)
  await expect(plans.getByRole('combobox', { name: 'Plan worker', exact: true })).toHaveValue(selectedId)
  fixture.buds = fixture.buds.filter(bud => bud.id !== selectedId)
  fixture.lastAt = Date.now()
  await seed(username, fixture)
  await expect(slot).toContainText('This Bud is unavailable.', { timeout: 15_000 })
  await expect(slot.getByRole('button', { name: 'Apply plan', exact: true })).toBeDisabled()
  await expect(kit.getByRole('button', { name: 'Make Capture Kit', exact: true })).toBeDisabled()
  await expect(plans.getByRole('combobox', { name: 'Plan worker', exact: true })).toHaveValue(selectedId)
  await expect(kit.getByRole('combobox', { name: 'Worker', exact: true })).toHaveValue(selectedId)
  expect(sent).toEqual([])
  expect((await state(page)).activities).toEqual({})
  expect((await state(page)).productionPlans).toEqual(fixture.productionPlans)
  await noOverflow(page)
  await slot.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('stale-worker-blocked.png') })
})
