import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'

for (const [label, size] of [['desktop', { width: 1280, height: 900 }], ['narrow', { width: 390, height: 800 }]] as const) {
  test(`attempts and clears a challenge, then watches its wave replay (${label})`, async ({ page }) => {
    const id = randomUUID()
    const username = `challenge_${id.slice(0, 8)}`
    const url = process.env.DATABASE_URL
    if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
    assertTestDatabase(url)
    const pool = new Pool({ connectionString: url })
    const now = Date.now()
    try {
      const state = preparedFixture(username, now, ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], 40)
      await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
      await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, state, now])
    } finally { await pool.end() }
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(size)
    await page.goto('/#combat')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in to outpost' }).click()

    const challenges = page.getByRole('region', { name: 'Challenges' })
    const bramble = challenges.getByRole('article', { name: 'Bramble Warden challenge' })
    await expect(bramble).toBeVisible()
    await expect(bramble.getByText('Repeat clears: Portal Dust ×2')).toBeVisible()
    await bramble.getByRole('button', { name: 'Attempt Bramble Warden' }).click()
    await expect(bramble.getByText('Cleared · Warden Breaker')).toBeVisible()
    await expect(bramble.getByText('Last attempt: Victory')).toBeVisible()
    // The new attempt rests for thirty minutes of game time.
    await expect(bramble.getByRole('button', { name: 'Attempt Bramble Warden' })).toBeDisabled()
    await expect(bramble.getByText(/^Ready in \d+m/)).toBeVisible()

    await bramble.getByRole('button', { name: 'Watch replay' }).click()
    const replay = bramble.getByRole('region', { name: 'Battle playback' })
    await expect(replay).toBeVisible()
    await replay.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(replay.locator('.battle-heading > small')).toContainText('Complete')
    await expect(replay.locator('.battle-heading > strong')).toHaveText('Victory')
    await bramble.getByRole('button', { name: 'Hide replay' }).click()
    await expect(replay).toHaveCount(0)

    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(widths[0]).toBeLessThanOrEqual(widths[1])
    expect(errors).toEqual([])
  })
}
