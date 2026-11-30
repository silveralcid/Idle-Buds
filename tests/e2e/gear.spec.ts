import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `gear_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Gear acceptance 2026!')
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

async function seed(username: string) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    const fixture = progressedFixture(username, Date.now())
    fixture.inventory = { quartz: 3, scrap: 2, resin: 1 }
    fixture.activities = {}
    await pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [fixture, username])
  } finally { await pool.end() }
}

test('gear odds are shown before crafting and the made gear shows its role, range and techniques', async ({ page }) => {
  test.setTimeout(120_000)
  const username = await register(page)
  await seed(username)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  await page.evaluate(() => { window.location.hash = '#crafting/prism-cleaver' })
  const details = page.getByRole('region', { name: 'Prism Cleaver details' })
  const quality = details.getByLabel('Gear quality')
  await expect(quality).toBeVisible()
  const odds = quality.locator('li')
  await expect(odds).toHaveCount(3)
  const percents = (await odds.allTextContents()).map((text) => Number(/([\d.]+)%/.exec(text)![1]))
  expect(Math.abs(percents.reduce((sum, value) => sum + value, 0) - 100)).toBeLessThanOrEqual(0.2)
  await expect(quality).toContainText(/At Crafting \d+ the \+\d+ roll is no longer possible|Best odds reached/)
  await expectNoOverflow(page)

  await details.getByRole('button', { name: 'Make Prism Cleaver', exact: true }).click()
  let gearId = ''
  await expect.poll(async () => {
    const gear = (await state(page)).equipment.find((entry) => entry.definitionId === 'prism-cleaver')
    gearId = gear?.id ?? ''
    return gear?.bonus ?? 0
  }, { timeout: 60_000 }).toBeGreaterThanOrEqual(3)
  const made = (await state(page)).equipment.find((entry) => entry.id === gearId)!
  expect(made.bonus).toBeLessThanOrEqual(5)

  await page.evaluate((id) => { window.location.hash = `#inventory/${id}` }, gearId)
  const inspector = page.getByRole('region', { name: 'Item details' })
  await expect(inspector).toContainText('Melee weapon')
  await expect(inspector).toContainText('3–5')
  await expect(inspector).toContainText('Techniques:')
  await expectNoOverflow(page)
})
