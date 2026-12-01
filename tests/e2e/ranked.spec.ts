import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'

async function seedTender(username: string) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  const id = randomUUID()
  const now = Date.now()
  try {
    const state = preparedFixture(username, now, ['pebbleback', 'coilbit', 'spriglet'], 20)
    await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
    // Browser specs run serially (one worker). Clear leftover defenses so the pool starts empty for this pair.
    await pool.query('DELETE FROM pvp_defenses')
    await pool.query('INSERT INTO players(account_id, state, foreground_at, rating) VALUES ($1,$2,$3,2500)', [id, state, now])
  } finally { await pool.end() }
}

async function signIn(page: Page, username: string) {
  await page.goto('/#ranked')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  await expect(page.getByRole('heading', { name: 'Ranked', level: 1 })).toBeVisible()
}

test('explains ranked, refuses honestly with no opponent, then matches a published defense and replays it', async ({ page, browser }) => {
  const suffix = randomUUID().slice(0, 8)
  const [attacker, defender] = [`ranked_a_${suffix}`, `ranked_b_${suffix}`]
  await seedTender(attacker)
  await seedTender(defender)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await signIn(page, attacker)
  await expect(page.getByText(/chosen blind/)).toBeVisible()
  await expect(page.getByText(/Portal Vanguard is a cosmetic title/)).toBeVisible()
  const find = page.getByRole('button', { name: 'Find ranked match' })
  await expect(find).toBeDisabled()
  await expect(page.getByText('No other Tender has published a defense')).toBeVisible()
  await expect(page.getByText('No ranked matches yet.')).toBeVisible()

  // The other Tender publishes from their own session.
  const other = await browser.newContext({ viewport: page.viewportSize() })
  try {
    const otherPage = await other.newPage()
    await signIn(otherPage, defender)
    await otherPage.getByRole('button', { name: 'Publish defense' }).click()
    await expect(otherPage.getByRole('button', { name: 'Update defense' })).toBeVisible()
  } finally { await other.close() }

  await page.reload()
  await expect(find).toBeEnabled()
  await find.click()
  const history = page.getByRole('heading', { name: 'Match history' }).locator('..')
  await expect(history.getByText(new RegExp(`(Win|Loss|Draw) against ${defender}`))).toBeVisible()
  await expect(page.getByText(/chosen blind/)).toHaveCount(0)
  await history.getByText('Watch battle').click()
  const replay = history.getByRole('region', { name: 'Battle playback' })
  await expect(replay).toBeVisible()
  await replay.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(replay.locator('.battle-heading > small')).toContainText('Complete')

  // Fought just now: the one published defense is on cooldown, and the panel says so.
  await expect(find).toBeDisabled()
  await expect(page.getByText('You fought everyone available recently')).toBeVisible()

  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(widths[0]).toBeLessThanOrEqual(widths[1])
  expect(errors).toEqual([])
})
