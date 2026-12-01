import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'

const NEW_PASSWORD = 'a brand new passphrase'

async function seedTender(username: string) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  const id = randomUUID()
  const now = Date.now()
  try {
    await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
    await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)',
      [id, preparedFixture(username, now, ['pebbleback'], 5), now])
  } finally { await pool.end() }
}

test('changes the password from Settings, then signs in with the new one only', async ({ page }) => {
  const username = `acct_${randomUUID().slice(0, 8)}`
  await seedTender(username)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  const form = settings.locator('form').filter({ has: page.getByRole('heading', { name: 'Change password' }) })

  await form.getByLabel('Current password').fill('not my password at all')
  await form.getByLabel('New password').fill(NEW_PASSWORD)
  await form.getByRole('button', { name: 'Change password' }).click()
  await expect(form.getByRole('alert')).toContainText('Current password is incorrect.')

  await form.getByLabel('Current password').fill(FIXTURE_PASSWORD)
  await form.getByRole('button', { name: 'Change password' }).click()
  await expect(form.getByRole('status')).toContainText('Password changed')
  await expect(settings.getByRole('button', { name: 'Delete my account' })).toBeDisabled()

  await settings.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  await expect(page.getByText('Username or password is incorrect.')).toBeVisible()
  await page.getByLabel('Password').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
