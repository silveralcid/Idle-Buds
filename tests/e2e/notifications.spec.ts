import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `notify_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Notify acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seedOneGatherFromLevelUp(username: string) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    const fixture = progressedFixture(username, Date.now())
    fixture.activities = {}
    fixture.xp.Mining = xpForLevel(26, 'tender') - 1
    await pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [fixture, username])
  } finally { await pool.end() }
}

test('a muted kind raises no toast but the Journal records it', async ({ page }) => {
  test.setTimeout(90_000)
  const username = await register(page)
  await seedOneGatherFromLevelUp(username)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  const toasts = page.getByRole('status', { name: 'Journal notifications' })
  await expect(toasts.locator('.journal-toast').last()).toBeVisible()
  await toasts.locator('.journal-toast').last().getByRole('button', { name: /^Dismiss/ }).click()
  await expect(toasts.locator('.journal-toast')).toHaveCount(0)

  // Mute skill level-ups in Settings.
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(settings.getByText('The Journal always keeps every entry.', { exact: false })).toBeVisible()
  await settings.getByLabel('Skill level-ups').uncheck()
  await settings.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('button', { name: 'Resume', exact: true }).click()

  await page.evaluate(() => { window.location.hash = '#mining' })
  await page.getByRole('button', { name: 'Gather Scrap', exact: true }).click()
  // The level-up lands in the Journal while no toast ever appears.
  await page.evaluate(() => { window.location.hash = '#journal' })
  await expect(page.getByRole('heading', { name: 'Journal', level: 1 })).toBeVisible()
  await expect(page.getByRole('list').getByText('Mining reached level 26.')).toBeVisible({ timeout: 60_000 })
  await expect(toasts.locator('.journal-toast')).toHaveCount(0)
  await page.waitForTimeout(1_000)
  await expect(toasts.locator('.journal-toast')).toHaveCount(0)
})
