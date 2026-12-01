import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SPECIES } from '../../src/data/catalog.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000, screenshot: 'on' })

/** Registers an account and replaces its save with a v3 save: two Buds plus the only Breakwater. */
async function seededAccount(page: Page) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with npm run test:browser.')
  assertTestDatabase(url)
  const username = `collect_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Collection acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()

  const now = Date.now()
  const state = progressedFixture(username, now)
  state.buds = []
  state.formation = []
  for (const id of ['pebbleback', 'spriglet', 'breakwater']) addBud(state, id, rollGenetics(SPECIES[id], eventRandom(state, `collection-${id}`)))
  state.version = 3
  Reflect.deleteProperty(state, 'speciesLog')
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query(
      'UPDATE players SET state = $1, foreground_at = $2 WHERE account_id = (SELECT id FROM accounts WHERE username = $3)',
      [state, now, username],
    )
  } finally { await pool.end() }
  return state.buds[2].id
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('discovery outlives a market listing and two Buds can be compared', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const breakwaterId = await seededAccount(page)

  await page.goto('/#buds')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Collection', level: 1 })).toBeVisible()
  await expect(page.getByText(/3\/15 species discovered · 3 owned/)).toBeVisible()
  await page.getByRole('button', { name: 'Species catalog', exact: true }).click()
  await expect(page.locator('article', { hasText: 'Voltrail' }).getByText('Undiscovered', { exact: true })).toBeVisible()
  const breakwater = page.locator('article', { hasText: 'Breakwater' })
  await expect(breakwater.getByText('Owned ×1', { exact: true })).toBeVisible()
  await expect(breakwater.getByText(/earlier history unknown/)).toBeVisible()

  await page.getByRole('button', { name: 'My Buds', exact: true }).click()
  await page.getByRole('article', { name: /^Pebbleback / }).getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByRole('article', { name: /^Spriglet / }).getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByRole('button', { name: 'Compare Buds', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Compare Buds' })
  await expect(dialog.getByRole('rowheader', { name: 'Attack' })).toBeVisible()
  await expect(dialog.getByText(/Breeding/).first()).toBeVisible()
  await expect(dialog.getByText(/Gather IV: 40 %/)).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()

  const listed = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin },
    data: { id: crypto.randomUUID(), command: { type: 'market.list', asset: { kind: 'bud', instanceId: breakwaterId }, quantity: 1, unitPrice: 10 } },
  })
  expect(listed.ok(), await listed.text()).toBe(true)

  await page.reload()
  await expect(page.getByText(/3\/15 species discovered · 2 owned · 1 reserved in market/)).toBeVisible()
  await page.getByRole('button', { name: 'Species catalog', exact: true }).click()
  await expect(page.locator('article', { hasText: 'Breakwater' }).getByText('Discovered · none owned', { exact: true })).toBeVisible()
  const saved = (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
  expect(saved.speciesLog.breakwater).toMatchObject({ caught: 0, hatched: 0, received: 0, migrated: true })
  expect(await noHorizontalScroll(page)).toBe(true)
  expect(errors).toEqual([])
})
