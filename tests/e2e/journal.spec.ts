import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { xpForLevel } from '../../src/game/xp-curve.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `journal_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Journal acceptance 2026!')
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

for (const [label, size] of [['desktop', { width: 1280, height: 900 }], ['narrow', { width: 390, height: 800 }]] as const) {
  test(`a real level-up shows a dismissible notification and a journal entry (${label})`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize(size)
    const username = await register(page)
    await seedOneGatherFromLevelUp(username)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
    // The seeded save arrives with older entries after a stored marker; dismissing the newest clears them all.
    const toasts = page.getByRole('status', { name: 'Journal notifications' })
    await expect(toasts.locator('.journal-toast').last()).toBeVisible()
    await toasts.locator('.journal-toast').last().getByRole('button', { name: /^Dismiss/ }).click()
    await expect(toasts.locator('.journal-toast')).toHaveCount(0)

    await page.evaluate(() => { window.location.hash = '#mining' })
    await page.getByRole('button', { name: 'Gather Scrap', exact: true }).click()
    const toast = toasts.locator('.journal-toast', { hasText: 'Mining reached level 26.' })
    await expect(toast).toBeVisible({ timeout: 60_000 })
    await expect(toasts).toHaveAttribute('aria-live', 'polite')
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(widths[0]).toBeLessThanOrEqual(widths[1])
    // Toasts fade on their own and stay unread on the Journal page.
    await expect(toast).toHaveCount(0, { timeout: 12_000 })

    await page.evaluate(() => { window.location.hash = '#journal' })
    await expect(page.getByRole('heading', { name: 'Journal', level: 1 })).toBeVisible()
    await expect(page.getByRole('list').getByText('Mining reached level 26.')).toBeVisible()
    await expect(page.getByRole('list').getByText('New', { exact: true }).first()).toBeVisible()
  })
}
