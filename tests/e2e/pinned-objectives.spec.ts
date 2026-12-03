import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { preparedFixture, progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

const password = 'Pin acceptance 2026!'

async function register(page: Page) {
  const username = `pins_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByLabel('Username')).toBeVisible()
}

async function seed(username: string, state: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state = $1, foreground_at = $2 WHERE account_id = (SELECT id FROM accounts WHERE username = $3)', [state, state.lastAt, username])
  } finally { await pool.end() }
}

async function state(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

function watchCommands(page: Page) {
  const commands: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') commands.push(request.postData() ?? '')
  })
  return commands
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('milestone pins persist, enforce three slots and update after real hatching without issuing commands when viewed', async ({ page }, info) => {
  const username = await register(page)
  const now = Date.now()
  const fixture = preparedFixture(username, now, ['breakwater', 'mirrorgill', 'latticelark', 'shardram', 'kelpkeeper'], 60)
  fixture.eggs = [{ id: 'pinned-whispermoth', speciesId: 'whispermoth', readyAt: now - 1_000, source: 'wild' }]
  fixture.eggGenetics = { 'pinned-whispermoth': { ivs: { attack: 10, health: 10, gather: 10, craft: 10 }, trait: 'Stalwart', sex: 'Female' } }
  await seed(username, fixture)
  await page.goto('/#statistics')
  const commands = watchCommands(page)
  const before = await state(page)
  const milestones = page.getByRole('region', { name: 'Milestones', exact: true })
  await milestones.getByRole('button', { name: 'Pin Earth field collection', exact: true }).click()
  await milestones.getByRole('button', { name: 'Pin First clear: Bramble Warden', exact: true }).click()
  await milestones.getByRole('button', { name: 'Pin First species discovered', exact: true }).click()
  await expect(milestones.getByRole('button', { name: 'Pin Glassreach field collection', exact: true })).toBeDisabled()

  await page.goto('/#overview')
  const pinned = page.getByRole('region', { name: 'Pinned objectives', exact: true })
  const earth = pinned.getByRole('article', { name: 'Earth field collection', exact: true })
  await expect(pinned.getByText('3/3 pinned', { exact: true })).toBeVisible()
  await expect(earth.getByText('Progress: 4 / 5', { exact: true })).toBeVisible()
  await page.reload()
  await expect(earth.getByText('Progress: 4 / 5', { exact: true })).toBeVisible()
  await earth.getByRole('link', { name: 'View Earth encounters', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Combat', level: 1 })).toBeVisible()
  const viewed = await state(page)
  expect(commands).toEqual([])
  expect(viewed.inventory).toEqual(before.inventory)
  expect(viewed.equipment).toEqual(before.equipment)
  expect(viewed.speciesLog).toEqual(before.speciesLog)
  expect(viewed.challenges).toEqual(before.challenges)
  expect(viewed.journal).toEqual(before.journal)

  await page.goto('/#nursery')
  await page.getByRole('button', { name: 'Hatch egg', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hatch egg', exact: true })).toHaveCount(0)
  await page.goto('/#overview')
  await expect(earth.getByText('Progress: 5 / 5', { exact: true })).toBeVisible()
  await expect(earth.getByText('Complete', { exact: true })).toBeVisible()
  expect(commands).toHaveLength(1)
  const hatched = await state(page)
  await page.reload()
  await expect(earth.getByText('Complete', { exact: true })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('pinned-objectives.png'), fullPage: true })
  await earth.getByRole('button', { name: 'Unpin Earth field collection', exact: true }).click()
  await expect(earth).toHaveCount(0)
  await page.reload()
  await expect(pinned.getByText('2/3 pinned', { exact: true })).toBeVisible()
  const after = await state(page)
  expect(commands).toHaveLength(1)
  expect(after.journal).toEqual(hatched.journal)
  expect(after.speciesLog).toEqual(hatched.speciesLog)
  expect(after.inventory).toEqual(hatched.inventory)
})

test('a pinned upgrade keeps its exact target after a purchase advances the next suggestion', async ({ page }) => {
  const username = await register(page)
  const fixture = progressedFixture(username, Date.now())
  fixture.upgrades = { tool: 2, worker: 2, storage: 1, remote: 0 }
  fixture.inventory.fiber = 10
  await seed(username, fixture)
  // A slow first state response must not skip the conditional onboarding/goal controls.
  await page.route('**/api/state', async route => {
    const response = await route.fetch()
    await new Promise(resolve => setTimeout(resolve, 300))
    await route.fulfill({ response })
  }, { times: 1 })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  if (await page.getByRole('region', { name: 'First expedition', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await page.getByRole('button', { name: 'Hide onboarding', exact: true }).click()
  }
  const commands = watchCommands(page)
  const goals = page.getByRole('region', { name: 'Next goals', exact: true })
  await expect(goals).toBeVisible()
  const more = goals.getByRole('button', { name: /Show more goals/ })
  if (await more.isVisible()) await more.click()
  await goals.getByRole('button', { name: 'Pin Storage Racks 2/3', exact: true }).click()
  const pinned = page.getByRole('region', { name: 'Pinned objectives', exact: true })
  const storage = pinned.getByRole('article', { name: 'Storage Racks 2/3', exact: true })
  await expect(storage.getByText('Ready', { exact: true })).toBeVisible()
  await page.reload()
  await expect(storage.getByRole('heading', { name: 'Storage Racks 2/3', exact: true })).toBeVisible()
  expect(commands).toEqual([])

  await storage.getByRole('link', { name: 'Open upgrades', exact: true }).click()
  await expect(page.locator('details[aria-label="Permanent upgrades"]')).toHaveAttribute('open', '')
  await page.getByRole('button', { name: 'Upgrade Storage Racks', exact: true }).click()
  await expect.poll(async () => (await state(page)).upgrades.storage).toBe(2)
  await page.goto('/#overview')
  await expect(storage.getByText('Complete', { exact: true })).toBeVisible()
  await expect(goals.getByRole('heading', { name: 'Storage Racks 2/3', exact: true })).toHaveCount(0)
  await page.reload()
  await expect(storage.getByText('Complete', { exact: true })).toBeVisible()
  expect(commands).toHaveLength(1)
  await noOverflow(page)
})

test('accounts isolate pins and malformed or retired identifiers remain safe and removable', async ({ page }) => {
  const first = await register(page)
  const commands = watchCommands(page)
  await page.goto('/#statistics')
  await page.getByRole('button', { name: 'Pin First species discovered', exact: true }).click()
  await signOut(page)
  const second = await register(page)
  const pinned = page.getByRole('region', { name: 'Pinned objectives', exact: true })
  await expect(pinned.getByText('0/3 pinned', { exact: true })).toBeVisible()
  await page.goto('/#statistics')
  await page.getByRole('button', { name: 'Pin Earth field collection', exact: true }).click()
  await signOut(page)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(first)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in to outpost', exact: true }).click()
  await page.goto('/#overview')
  await expect(pinned.getByRole('article', { name: 'First species discovered', exact: true })).toBeVisible()
  await expect(pinned.getByRole('article', { name: 'Earth field collection', exact: true })).toHaveCount(0)
  await page.evaluate(({ first, second }) => {
    const key = `idle-buds:ui:v1:${first}`
    const preferences = JSON.parse(localStorage.getItem(key)!)
    preferences.pins = ['objective:collection:first:v1', 'objective:collection:first:v1', null, 7, 'objective:retired:v99']
    localStorage.setItem(key, JSON.stringify(preferences))
    if (JSON.parse(localStorage.getItem(`idle-buds:ui:v1:${second}`)!).pins[0] !== 'objective:collection:zone:earth:v1') throw new Error('Second account pin was overwritten')
  }, { first, second })
  await page.reload()
  await expect(pinned.getByText('2/3 pinned', { exact: true })).toBeVisible()
  await expect(pinned.getByRole('article', { name: 'First species discovered', exact: true })).toHaveCount(1)
  const unknown = pinned.getByRole('article', { name: 'Unavailable objective', exact: true })
  await expect(unknown).toBeVisible()
  await expect(unknown.getByText('Complete', { exact: true })).toHaveCount(0)
  await unknown.getByRole('button', { name: 'Unpin unavailable objective', exact: true }).click()
  await expect(unknown).toHaveCount(0)
  await page.reload()
  await expect(pinned.getByText('1/3 pinned', { exact: true })).toBeVisible()
  expect(commands).toEqual([])
  await noOverflow(page)
})
