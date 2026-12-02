import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SPECIES } from '../../src/data/catalog.ts'
import { pauseActivity, startActivity } from '../../src/game/activities.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { recordSpecies } from '../../src/game/collection.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000, screenshot: 'on' })

async function register(page: Page) {
  const username = `roster_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Roster acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seedRoster(page: Page) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with npm run test:browser.')
  assertTestDatabase(url)
  const username = await register(page), now = Date.now()
  const state = progressedFixture(username, now)
  state.buds = []
  state.formation = []
  state.speciesLog = {}
  for (const id of ['pebbleback', 'spriglet', 'tinwhisker', 'coilbit']) {
    addBud(state, id, rollGenetics(SPECIES[id], eventRandom(state, `roster-${id}`)))
    recordSpecies(state, id, 'caught', now)
  }
  state.buds[0].protected = true
  state.formation = [state.buds[2].id]
  startActivity(state, state.buds[1].id, { kind: 'gather', nodeId: 'earth-fiber' }, now)
  pauseActivity(state, state.buds[1].id, now)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state = $1, foreground_at = $2 WHERE account_id = (SELECT id FROM accounts WHERE username = $3)', [state, now, username])
  } finally { await pool.end() }
}

const owned = (page: Page) => page.getByRole('article', { name: / bud-/ })
const saved = async (page: Page) => (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
const holdings = (state: PlayerView) => ({ buds: state.buds, formation: state.formation, activities: state.activities, inventory: state.inventory, speciesLog: state.speciesLog, journal: state.journal })
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

test('combined roster filters preserve comparison and follow actual commitment changes', async ({ page }) => {
  const errors: string[] = [], commands: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await seedRoster(page)
  await page.goto('/#buds')
  await expect(owned(page)).toHaveCount(4)
  await page.getByRole('combobox', { name: 'Sort Buds', exact: true }).selectOption('name')
  const before = holdings(await saved(page))
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/command') commands.push(request.postDataJSON().command.type)
  })
  for (const name of ['Pebbleback', 'Tinwhisker']) {
    await page.getByRole('article', { name: new RegExp(`^${name} bud-`) }).getByRole('button', { name: 'Compare', exact: true }).click()
  }
  const affinity = page.getByRole('combobox', { name: 'Affinity', exact: true })
  const aptitude = page.getByRole('combobox', { name: 'Work aptitude', exact: true })
  const status = page.getByRole('combobox', { name: 'Bud status', exact: true })
  await affinity.selectOption('Bloom')
  await aptitude.selectOption('Mining')
  await status.selectOption('available')
  await expect(owned(page)).toHaveCount(0)
  await expect(page.getByText('No owned Buds match these filters. Clear filters to see your roster.', { exact: true })).toBeVisible()
  await expect(page.getByText(/Compare: Pebbleback vs Tinwhisker/)).toBeVisible()
  await aptitude.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('roster-no-matches.png'), fullPage: true })
  await page.getByRole('button', { name: 'Compare Buds', exact: true }).click()
  const comparison = page.getByRole('dialog', { name: 'Compare Buds', exact: true })
  await expect(comparison.getByRole('columnheader', { name: 'A · Pebbleback' })).toBeVisible()
  await expect(comparison.getByRole('columnheader', { name: 'B · Tinwhisker' })).toBeVisible()
  await noOverflow(page)
  await comparison.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
  await expect(affinity).toHaveValue('')
  await expect(aptitude).toHaveValue('')
  await expect(status).toHaveValue('all')
  await expect(owned(page)).toHaveCount(4)
  await status.selectOption('protected')
  await expect(owned(page).getByRole('heading', { level: 2 })).toHaveText(['Pebbleback'])
  await status.selectOption('available')
  await expect(owned(page).getByRole('heading', { level: 2 })).toHaveText(['Coilbit', 'Pebbleback'])
  await affinity.selectOption('Core')
  await aptitude.selectOption('Mining')
  await expect(owned(page).getByRole('heading', { level: 2 })).toHaveText(['Pebbleback'])
  await expect(owned(page).getByText('Protected', { exact: true })).toBeVisible()
  await aptitude.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('roster-filtered.png'), fullPage: true })
  await noOverflow(page)
  expect(holdings(await saved(page))).toEqual(before)
  expect(commands).toEqual([])

  await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
  await status.selectOption('working')
  await expect(owned(page).getByRole('heading', { level: 2 })).toHaveText(['Spriglet'])
  await expect(owned(page).getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  await owned(page).getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(owned(page)).toHaveCount(0)
  await status.selectOption('available')
  await expect(owned(page).getByRole('heading', { level: 2 })).toHaveText(['Coilbit', 'Pebbleback', 'Spriglet'])
  expect(commands).toEqual(['stopActivity'])

  const coilbit = page.getByRole('article', { name: /^Coilbit bud-/ })
  await coilbit.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(page.getByText(/Compare: Tinwhisker vs Coilbit/)).toBeVisible()
  await coilbit.getByText('Inspect Coilbit', { exact: true }).click()
  await coilbit.getByRole('button', { name: 'Release Bud', exact: true }).click()
  await page.getByRole('dialog', { name: 'Release Coilbit?' }).getByRole('button', { name: 'Release permanently' }).click()
  await expect(page.getByText(/Compare: Tinwhisker · choose one more Bud/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Compare Buds', exact: true })).toBeDisabled()
  await expect(page.getByText(/4\/15 species discovered · 3 owned/)).toBeVisible()
  await page.getByRole('button', { name: 'Species catalog', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Work aptitude', exact: true })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Species status', exact: true }).selectOption('previous')
  await expect(page.getByRole('article', { name: 'Coilbit species', exact: true }).getByText('Discovered · none owned', { exact: true })).toBeVisible()
  await noOverflow(page)
  expect(errors).toEqual([])
})

test('a fresh empty collection retains first-catch guidance even when filters are selected', async ({ page }) => {
  await register(page)
  await page.goto('/#buds')
  await page.getByRole('combobox', { name: 'Work aptitude', exact: true }).selectOption('Fishing')
  await page.getByRole('combobox', { name: 'Bud status', exact: true }).selectOption('working')
  await expect(page.getByText(/Craft a Capture Kit and win an Earth patrol to earn your first Bud/)).toBeVisible()
  await expect(page.getByText(/No owned Buds match these filters/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Work aptitude', exact: true })).toHaveValue('')
  await expect(page.getByRole('combobox', { name: 'Bud status', exact: true })).toHaveValue('all')
  await noOverflow(page)
})
