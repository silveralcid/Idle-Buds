import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000, screenshot: 'on' })

async function account(page: Page) {
  const username = `sources_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Sources acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

test('challenge rewards, clan uses and actual store availability are visible and navigable', async ({ page }) => {
  await account(page)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/#inventory/portal-compound')
  const details = page.getByRole('region', { name: 'Item details', exact: true })
  const firstClear = details.getByRole('link', { name: /Bramble Warden · First clear \(one time\)/ })
  await expect(firstClear).toBeVisible()
  await expect(details.getByText('Add a Bud to your formation', { exact: true })).toBeVisible()
  await firstClear.click()
  await expect(page.getByRole('article', { name: 'Bramble Warden challenge', exact: true })).toBeVisible()

  await page.goto('/#inventory/tide-shell')
  await expect(details.getByRole('link', { name: /Tide Leviathan · First clear \(one time\)/ })).toBeVisible()
  await expect(details.getByText('Hollowtide access', { exact: true })).toBeVisible()

  await page.goto('/#inventory/fiber')
  await details.locator('summary').filter({ hasText: 'More' }).click()
  await details.getByRole('link', { name: 'Bramble Bundle', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Community', level: 1 })).toBeVisible()

  await page.goto('/#inventory/scrap')
  await expect(details.getByRole('link', { name: /Get Scrap from General store/ })).toBeVisible()
  await expect(details.getByText(/Purchase · \d+ in stock · 6 coins each/)).toBeVisible()
  await details.getByRole('link', { name: /Get Scrap from General store/ }).click()
  await expect(page.getByRole('heading', { name: 'Market', level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('earned first-clear sources stay marked after a persisted reload', async ({ page }) => {
  const username = await account(page)
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const fixture = progressedFixture(username, Date.now())
  fixture.challenges = { 'bramble-warden': { attempts: 1, clears: 1, firstClearAt: 0, lastAt: 0, last: { won: true, waves: [] } } }
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username])
  } finally { await pool.end() }
  await page.goto('/#inventory/portal-compound')
  await page.reload()
  const details = page.getByRole('region', { name: 'Item details', exact: true })
  await expect(details.getByText('First-clear reward already earned', { exact: true })).toBeVisible()
  await page.goto('/#inventory/portal-dust')
  await expect(details.getByRole('link', { name: /Bramble Warden · Repeat clears/ })).toBeVisible()
  await expect(details.getByText('×2 · Victory required · Attempt cooldown applies', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})
