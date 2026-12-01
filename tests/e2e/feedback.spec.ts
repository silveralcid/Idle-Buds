import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `fb_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Feedback acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function reports(username: string) {
  const url = process.env.DATABASE_URL!
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    return (await pool.query<{ kind: string; category: string; message: string; context: Record<string, unknown> }>(
      'SELECT kind, category, message, context FROM feedback WHERE username = $1 ORDER BY created_at', [username])).rows
  } finally { await pool.end() }
}

test('a player can report a bug with the attached context shown and optional', async ({ page }) => {
  const username = await register(page)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Report a bug' }).click()
  const dialog = page.getByRole('dialog', { name: 'Report a bug' })
  await expect(dialog.getByText(/Build .* · rules \d+ · save \d+/)).toBeVisible()
  await expect(dialog.getByLabel('Include recent activity')).toBeChecked()
  await dialog.getByLabel('Include recent activity').uncheck()
  await dialog.getByLabel('Category').selectOption('interface')
  await dialog.getByLabel('What went wrong?').fill('The button is misaligned.')
  await dialog.getByRole('button', { name: 'Send report' }).click()
  await expect(dialog.getByText('Thanks. Your report was saved.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()

  const [row] = await reports(username)
  expect(row).toMatchObject({ kind: 'bug', category: 'interface', message: 'The button is misaligned.' })
  expect(row.context).toMatchObject({ includesActivity: false, commands: [], errors: [] })
})

test('feedback form enforces the 2000 character limit', async ({ page }) => {
  await register(page)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  const field = page.getByRole('dialog', { name: 'Submit feedback' }).getByRole('textbox')
  await field.fill('a'.repeat(2500))
  await expect(field).toHaveValue('a'.repeat(2000))
})

test('a render crash shows the recovery screen and reports only when the player asks', async ({ page }) => {
  const username = await register(page)
  await page.evaluate(() => window.dispatchEvent(new Event('idle-buds-test-crash')))
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
  expect(await reports(username)).toHaveLength(0)

  // Reload clears the hash so a crash caused by one screen does not loop; the default screen opens.
  await page.evaluate(() => { window.location.hash = '#inventory' })
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  expect(new URL(page.url()).hash).toBe('')
  await page.evaluate(() => window.dispatchEvent(new Event('idle-buds-test-crash')))
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()

  await page.getByRole('button', { name: 'Report this crash' }).click()
  const dialog = page.getByRole('dialog', { name: 'Report this crash' })
  await expect(dialog.getByRole('textbox')).toHaveValue(/crashed/)
  await expect(dialog.getByText('Forced test crash').first()).toBeAttached()
  await dialog.getByRole('button', { name: 'Send report' }).click()
  await expect(dialog.getByText('Thanks. Your report was saved.')).toBeVisible()

  const [row] = await reports(username)
  expect(row).toMatchObject({ kind: 'error', category: 'crash' })
  expect((row.context.errors as string[]).join('\n')).toContain('Forced test crash')
})
