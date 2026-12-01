import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'

for (const [label, size] of [['desktop', { width: 1280, height: 900 }], ['narrow', { width: 390, height: 800 }]] as const) {
  test(`shows the statistics page and completion log (${label})`, async ({ page }) => {
    const id = randomUUID()
    const username = `stats_${id.slice(0, 8)}`
    const url = process.env.DATABASE_URL
    if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
    assertTestDatabase(url)
    const pool = new Pool({ connectionString: url })
    const now = Date.now()
    try {
      const state = preparedFixture(username, now, ['breakwater', 'mirrorgill', 'whispermoth'], 40)
      await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
      await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, state, now])
    } finally { await pool.end() }
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(size)
    await page.goto('/#statistics')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in to outpost' }).click()

    await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Completion log · \d+%$/ })).toBeVisible()
    const log = page.getByRole('table').first()
    await expect(log.getByRole('row', { name: /Species discovered/ })).toContainText('9 / 15')
    await expect(log.getByRole('row', { name: /Titles earned/ })).toContainText('0 / 3')
    await expect(page.getByRole('heading', { name: /^Skills · total level \d+$/ })).toBeVisible()
    await expect(page.getByText('Battles won', { exact: true })).toBeVisible()

    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(widths[0]).toBeLessThanOrEqual(widths[1])
    expect(errors).toEqual([])
  })
}
