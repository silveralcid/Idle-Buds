import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page, Request } from '@playwright/test'
import type { PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `queue_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Queue acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  const body = await reply.json() as { state: PlayerView }
  expect(body.state, 'The successful state response must contain the player state.').toBeDefined()
  return body.state
}

async function expectNoOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }))
  expect(widths.content).toBeLessThanOrEqual(widths.viewport)
}

async function seed(username: string, inventory?: Record<string, number>) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    const fixture = progressedFixture(username, Date.now())
    if (inventory) fixture.inventory = inventory
    fixture.activities = {}
    await pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [fixture, username])
  } finally { await pool.end() }
}

const queued = async (page: Page) => (await state(page)).activities.tender.queue.map((order) => order.kind === 'craft' ? order.recipeId : order.kind)

test('a crafting queue can be built, reordered, trimmed, survive a reload and complete in order', async ({ page }) => {
  test.setTimeout(180_000)
  const username = await register(page)
  await seed(username, { scrap: 12, fiber: 6 })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  const before = await state(page)
  const gear = before.equipment.length
  const details = (name: string) => page.getByRole('region', { name: `${name} details` })
  const select = async (name: string, quantity: number) => {
    await page.getByRole('button', { name: `Select ${name}`, exact: true }).click()
    await details(name).getByRole('spinbutton', { name: 'Quantity' }).fill(String(quantity))
  }

  await select('Capture Kit', 2)
  await details('Capture Kit').getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities.tender?.order.kind).toBe('craft')

  await select('Scrap Blade', 1)
  await details('Scrap Blade').getByRole('button', { name: 'Queue Scrap Blade', exact: true }).click()
  await select('Fiber Vest', 1)
  await details('Fiber Vest').getByRole('button', { name: 'Queue Fiber Vest', exact: true }).click()
  await select('Capture Kit', 1)
  await details('Capture Kit').getByRole('button', { name: 'Queue Capture Kit', exact: true }).click()
  await expect.poll(() => queued(page)).toEqual(['scrap-blade', 'fiber-vest', 'capture-kit'])

  const list = page.getByRole('list', { name: 'Tender queue' })
  await expect(list.locator(':scope > li')).toHaveCount(3)
  await list.getByRole('button', { name: 'Remove Capture Kit from queue' }).click()
  await expect.poll(() => queued(page)).toEqual(['scrap-blade', 'fiber-vest'])
  await expect(list.getByRole('button', { name: 'Move Scrap Blade up' })).toBeDisabled()
  await expect(list.getByRole('button', { name: 'Move Fiber Vest down' })).toBeDisabled()
  await list.getByRole('button', { name: 'Move Fiber Vest up' }).click()
  await expect.poll(() => queued(page)).toEqual(['fiber-vest', 'scrap-blade'])
  await expectNoOverflow(page)

  const seen: string[] = []
  let latest: PlayerView | undefined
  let observationError: Error | undefined
  let reading = Promise.resolve()
  // Observe the app's own completed reads, including the reload's first state. Normal navigation
  // aborts are not completed responses; HTTP errors such as 429 still finish and must fail this test.
  const observe = (request: Request) => {
    if (request.method() !== 'GET' || new URL(request.url()).pathname !== '/api/state') return
    reading = reading.then(async () => {
      const reply = await request.response()
      expect(reply, 'The completed state request must have an HTTP response.').not.toBeNull()
      expect(reply!.status(), await reply!.text()).toBe(200)
      const body = await reply!.json() as { state: PlayerView }
      expect(body.state, 'The successful state response must contain the player state.').toBeDefined()
      latest = body.state
      const order = latest.activities.tender?.order
      const id = order?.kind === 'craft' ? order.recipeId : ''
      if (id && seen.at(-1) !== id) seen.push(id)
    }).catch(error => { observationError ??= error instanceof Error ? error : new Error(String(error)) })
  }
  const observed = async () => {
    await reading
    if (observationError) throw observationError
    return latest
  }
  page.on('requestfinished', observe)
  try {
    await page.reload()
    await page.evaluate(() => { window.location.hash = '#crafting' })
    await expect(page.getByRole('list', { name: 'Tender queue' }).locator(':scope > li')).toHaveCount(2)
    await expect(page.getByRole('list', { name: 'Tender queue' }).locator(':scope > li').first()).toContainText('Fiber Vest × 1')
    await expectNoOverflow(page)

    await expect.poll(async () => {
      const current = await observed()
      if (!current) return false
      const tender = current.activities.tender
      return tender === undefined || (tender.queue.length === 0 && tender.remainingCount === 0) || tender.status === 'complete'
    }, { timeout: 120_000, intervals: [500] }).toBe(true)
    await expect.poll(async () => (await observed())?.stats.crafted, { timeout: 30_000 }).toBe(before.stats.crafted + 4)
    const after = await state(page)
    expect(seen).toEqual(['capture-kit', 'fiber-vest', 'scrap-blade'])
    expect(after.inventory['capture-kit']).toBe(2)
    expect(after.inventory.scrap).toBe(1)
    expect(after.inventory.fiber).toBe(2)
    expect(after.equipment.length).toBe(gear + 2)
    expect(after.equipment.map((piece) => piece.definitionId)).toEqual(expect.arrayContaining(['fiber-vest', 'scrap-blade']))
    await expectNoOverflow(page)
  } finally {
    page.off('requestfinished', observe)
    await reading
  }
  if (observationError) throw observationError
})

test('a continuous order cannot be queued and says why', async ({ page }) => {
  await seed(await register(page))
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#crafting' })
  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
  const kit = page.getByRole('region', { name: 'Capture Kit details' })
  await kit.getByRole('spinbutton', { name: 'Quantity' }).fill('3')
  await kit.getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  await expect.poll(async () => (await state(page)).activities.tender?.order.kind).toBe('craft')
  await expect(kit.getByRole('button', { name: 'Queue Capture Kit', exact: true })).toBeEnabled()
  await kit.locator('.craft-quantity select').selectOption('continuous')
  await expect(kit.getByRole('button', { name: 'Queue Capture Kit', exact: true })).toBeDisabled()
  await expect(kit.getByText('Choose a quantity to queue')).toBeVisible()
  await expectNoOverflow(page)
})
