import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PRODUCTION_SKILLS, SPECIES } from '../../src/data/catalog.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { preparedFixture, progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000, screenshot: 'on' })

async function seedAccount(page: Page, build: (name: string, now: number) => GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Run with npm run test:browser.')
  assertTestDatabase(url)
  const username = `discovery_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Discovery acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  const now = Date.now()
  const fixture = build(username, now)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state = $1, foreground_at = $2 WHERE account_id = (SELECT id FROM accounts WHERE username = $3)', [fixture, now, username])
  } finally { await pool.end() }
}

async function allGoals(page: Page) {
  await page.goto('/#overview')
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  if (await page.getByRole('region', { name: 'First expedition' }).isVisible()) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await page.getByRole('button', { name: 'Hide onboarding' }).click()
  }
  const goals = page.getByRole('region', { name: 'Next goals' })
  await expect(goals).toBeVisible()
  const more = goals.getByRole('button', { name: /Show more goals/ })
  if (await more.isVisible()) await more.click()
  return goals
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('owned and lifetime catalog filters stay distinct after release, and the new capture preference persists', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await seedAccount(page, (name, now) => {
    const state = progressedFixture(name, now)
    state.buds = []
    state.formation = []
    for (const id of ['pebbleback', 'spriglet', 'breakwater']) addBud(state, id, rollGenetics(SPECIES[id], eventRandom(state, `discovery-${id}`)))
    state.unlockedZones = ['earth']
    state.stats.zoneWins = { earth: 0, glassreach: 0, hollowtide: 0 }
    for (const skill of PRODUCTION_SKILLS) state.xp[skill] = 0
    state.version = 3
    Reflect.deleteProperty(state, 'speciesLog')
    state.captureFilters = [{ condition: 'new', itemId: 'capture-kit' }]
    return state
  })
  await page.goto('/#buds')
  const specimen = page.getByRole('article', { name: /^Breakwater bud-/ })
  await specimen.getByText('Inspect Breakwater', { exact: true }).click()
  await specimen.getByRole('button', { name: 'Release Bud', exact: true }).click()
  await page.getByRole('dialog', { name: 'Release Breakwater?' }).getByRole('button', { name: 'Release permanently' }).click()
  await expect(page.getByText(/3\/15 species discovered · 2 owned/)).toBeVisible()
  await page.getByRole('button', { name: 'Species catalog', exact: true }).click()
  const species = page.getByRole('article', { name: / species$/ })
  const status = page.getByRole('combobox', { name: 'Species status', exact: true })
  await status.selectOption('missing')
  await expect(species).toHaveCount(13)
  await expect(page.getByRole('article', { name: 'Breakwater species', exact: true }).getByText('Discovered · none owned', { exact: true })).toBeVisible()
  await status.selectOption('undiscovered')
  await expect(species).toHaveCount(12)
  await expect(page.getByRole('article', { name: 'Breakwater species', exact: true })).toHaveCount(0)
  await status.selectOption('discovered')
  await expect(species).toHaveCount(3)
  await expect(page.getByRole('article', { name: 'Breakwater species', exact: true }).getByText(/earlier history unknown/)).toBeVisible()
  await status.selectOption('previous')
  await expect(species).toHaveCount(1)
  await expect(species.getByRole('heading', { level: 2 })).toHaveText(['Breakwater'])
  await status.selectOption('owned')
  await expect(species).toHaveCount(2)
  await status.selectOption('accessible')
  await page.getByRole('combobox', { name: 'Sort species', exact: true }).selectOption('name')
  await expect(species.getByRole('heading', { level: 2 })).toHaveText(['Coilbit', 'Tinwhisker', 'Whispermoth'])
  await noOverflow(page)
  await species.first().getByRole('link', { name: 'Find in Earth' }).click()
  const capture = page.getByRole('region', { name: 'Automatic capture' })
  await expect(capture.getByRole('combobox', { name: 'Match', exact: true })).toHaveValue('new')
  await expect(capture.getByRole('combobox', { name: 'Match', exact: true }).locator('option:checked')).toHaveText('Not currently owned')
  await capture.getByRole('combobox', { name: 'Match', exact: true }).selectOption('undiscovered')
  await capture.getByRole('button', { name: 'Save capture rules' }).click()
  await expect(capture.getByRole('button', { name: 'Save capture rules' })).toHaveCount(0)
  await page.reload()
  await expect(capture.getByRole('combobox', { name: 'Match', exact: true })).toHaveValue('undiscovered')
  const saved = (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
  expect(saved.captureFilters).toEqual([{ condition: 'undiscovered', itemId: 'capture-kit' }])
  expect(saved.speciesLog.breakwater).toMatchObject({ migrated: true, caught: 0, received: 0 })
  const goals = await allGoals(page)
  const discover = goals.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Discover Coilbit', exact: true }) })
  await expect(discover.getByText('Ready', { exact: true })).toBeVisible()
  await expect(discover.getByText(/3\/15 species recorded/)).toBeVisible()
  await discover.getByRole('link', { name: 'View Earth patrol', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Automatic capture' })).toBeVisible()
  await noOverflow(page)
  expect(errors).toEqual([])
})

test('challenge guidance navigates a missing prerequisite, becomes ready, and advances after the first clear', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await seedAccount(page, (name, now) => {
    const state = preparedFixture(name, now, ['breakwater', 'mirrorgill', 'whispermoth', 'latticelark', 'shardram'], 40)
    state.formation = []
    return state
  })
  let goals = await allGoals(page)
  const bramble = goals.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Clear Bramble Warden', exact: true }) })
  await expect(bramble.getByText('Locked', { exact: true })).toBeVisible()
  await expect(bramble.getByText(/bring a Bud with Pierce/)).toBeVisible()
  await bramble.getByRole('link', { name: 'Add a Bud to your formation' }).click()
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: /^Add Breakwater ·/ }).click()
  goals = await allGoals(page)
  const ready = goals.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Clear Bramble Warden', exact: true }) })
  await expect(ready.getByText('Ready', { exact: true })).toBeVisible()
  await noOverflow(page)
  await page.goto('/#formation')
  for (const name of ['Mirrorgill', 'Whispermoth', 'Latticelark', 'Shardram']) await page.getByRole('button', { name: new RegExp(`^Add ${name} ·`) }).click()
  goals = await allGoals(page)
  await goals.getByRole('link', { name: 'View Bramble Warden', exact: true }).click()
  const encounter = page.getByRole('article', { name: 'Bramble Warden challenge', exact: true })
  await encounter.getByRole('button', { name: 'Attempt Bramble Warden' }).click()
  await expect(encounter.getByText('Cleared · Warden Breaker', { exact: true })).toBeVisible()
  goals = await allGoals(page)
  await expect(goals.getByRole('heading', { name: 'Clear Bramble Warden', exact: true })).toHaveCount(0)
  await expect(goals.getByRole('heading', { name: 'Clear Prism Swarm', exact: true })).toBeVisible()
  await noOverflow(page)
  expect(errors).toEqual([])
})
