import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `meals_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Meals acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function state(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

async function expectNoOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }))
  expect(widths.content).toBeLessThanOrEqual(widths.viewport)
}

async function seed(username: string, change: (fixture: ReturnType<typeof progressedFixture>) => void) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    const fixture = progressedFixture(username, Date.now())
    change(fixture)
    await pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [fixture, username])
  } finally { await pool.end() }
}

test('keep fed renews the meal bonus during unattended gathering and can be stopped', async ({ page }) => {
  test.setTimeout(120_000)
  const username = await register(page)
  await seed(username, (fixture) => { fixture.inventory = { 'trail-stew': 4 }; fixture.activities = {}; fixture.foodUntil = Date.now() + 3_000; delete fixture.mealPlan })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()

  await page.evaluate(() => { window.location.hash = '#inventory/trail-stew' })
  const inspector = page.getByRole('region', { name: 'Item details' })
  await expect(inspector.getByRole('heading', { name: 'Trail Stew', level: 2 })).toBeVisible()
  await inspector.getByLabel('Keep at least').fill('2')
  await inspector.getByRole('button', { name: 'Keep fed with Trail Stew', exact: true }).click()
  await expect.poll(async () => (await state(page)).mealPlan).toEqual({ itemId: 'trail-stew', reserve: 2 })
  await expect(inspector.getByRole('button', { name: 'Stop keeping fed' })).toBeVisible()
  await expect(inspector.getByText(/Covers about/)).toBeVisible()
  await expectNoOverflow(page)

  await page.evaluate(() => { window.location.hash = '#mining' })
  await page.getByRole('button', { name: 'Gather Scrap', exact: true }).click()
  const before = (await state(page)).foodUntil
  await expect.poll(async () => (await state(page)).inventory['trail-stew'], { timeout: 90_000 }).toBe(3)
  expect((await state(page)).foodUntil).toBeGreaterThan(before)
  await expect(page.getByText(/Keep fed: Trail Stew · 1 above reserve/)).toBeVisible()
  await expectNoOverflow(page)

  await page.evaluate(() => { window.location.hash = '#inventory/trail-stew' })
  await page.getByRole('region', { name: 'Item details' }).getByRole('button', { name: 'Stop keeping fed' }).click()
  await expect.poll(async () => (await state(page)).mealPlan).toBeUndefined()
  await expectNoOverflow(page)
})
