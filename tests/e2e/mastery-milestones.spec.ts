import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { createPlayer } from '../../src/game/index.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

const password = 'Mastery acceptance 2026!'
test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `mastery_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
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

async function seed(username: string, fixture: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [fixture, fixture.lastAt, username]) }
  finally { await pool.end() }
}

async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
function watchCommands(page: Page) {
  const commands: { command: { type: string } }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') commands.push(request.postDataJSON())
  })
  return commands
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function unchanged(a: PlayerView, b: PlayerView) {
  const { lastAt: _timeA, ...first } = a
  const { lastAt: _timeB, ...second } = b
  expect(first).toEqual(second)
}

test('players choose bounded mastery goals, pin and reload them, then see a real earned skill level complete live', async ({ page }, info) => {
  const username = await register(page)
  const fixture = createPlayer(username, Date.now(), `mastery-${username}`)
  fixture.xp.Crafting = 59_538 // Independent boundary: one XP below level 41.
  fixture.inventory = { scrap: 3 }
  await seed(username, fixture)
  await page.goto('/#statistics')
  const commands = watchCommands(page)
  const before = await state(page)
  const mastery = page.locator('details[aria-label="Mastery milestones"]')
  await expect(mastery).not.toHaveAttribute('open', '')
  await expect(page.getByRole('article', { name: 'Crafting mastery · level 41', exact: true })).toHaveCount(0)
  await mastery.locator('summary').click()
  await expect(mastery.getByRole('article')).toHaveCount(3)
  const crafting = mastery.getByRole('article', { name: 'Crafting mastery · level 41', exact: true })
  await expect(crafting.getByText('Progress: 40 / 41', { exact: true })).toBeVisible()
  await expect(crafting.getByRole('link', { name: 'Crafting Lv 40 / 41', exact: true })).toBeVisible()
  await crafting.getByRole('button', { name: 'Pin Crafting mastery · level 41', exact: true }).click()
  await mastery.getByRole('combobox', { name: 'Mastery group', exact: true }).selectOption('production')
  await expect(mastery.getByRole('article')).toHaveCount(7)
  await mastery.getByRole('button', { name: 'Pin Mining · level 99', exact: true }).click()
  await mastery.getByRole('combobox', { name: 'Mastery group', exact: true }).selectOption('progression')
  await mastery.getByRole('button', { name: 'Pin Production skills · level 25', exact: true }).click()
  await expect(mastery.getByRole('button', { name: 'Pin Combat skills · level 22', exact: true })).toBeDisabled()
  await mastery.getByRole('combobox', { name: 'Mastery status', exact: true }).selectOption('complete')
  await expect(mastery.getByText('No mastery milestones match these filters.', { exact: true })).toBeVisible()
  await mastery.getByRole('combobox', { name: 'Mastery status', exact: true }).selectOption('incomplete')
  await expect(mastery.getByRole('article')).toHaveCount(3)
  await noOverflow(page)
  await crafting.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('mastery-statistics.png') })

  await page.goto('/#overview')
  const pinned = page.getByRole('region', { name: 'Pinned objectives', exact: true })
  const pinnedCrafting = pinned.getByRole('article', { name: 'Crafting mastery · level 41', exact: true })
  await expect(pinned.getByText('3/3 pinned', { exact: true })).toBeVisible()
  await expect(pinnedCrafting.getByText('Progress: 40 / 41', { exact: true })).toBeVisible()
  await expect(pinned.getByRole('article', { name: 'Mining · level 99', exact: true }).getByText('Progress: 1 / 99', { exact: true })).toBeVisible()
  await expect(pinned.getByRole('article', { name: 'Production skills · level 25', exact: true }).getByText('Progress: 1 / 7', { exact: true })).toBeVisible()
  await page.reload()
  await expect(pinnedCrafting.getByText('Progress: 40 / 41', { exact: true })).toBeVisible()
  await pinnedCrafting.getByRole('link', { name: 'Train Crafting', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  expect(commands).toEqual([])
  unchanged(await state(page), before)

  // The only gameplay command in this test deliberately earns the next Crafting level.
  await page.getByRole('button', { name: 'Select Capture Kit', exact: true }).click()
  await page.getByRole('button', { name: 'Make Capture Kit', exact: true }).click()
  await expect.poll(() => commands.length).toBe(1)
  await page.goto('/#overview')
  await expect(pinnedCrafting.getByText('Complete', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(pinnedCrafting.getByText('Progress: 41 / 41', { exact: true })).toBeVisible()
  const earned = await state(page)
  expect(earned.xp.Crafting).toBe(59_550)
  expect(earned.inventory).toEqual({ 'capture-kit': 1 })
  expect(commands.map(entry => entry.command.type)).toEqual(['startActivity'])
  await page.reload()
  await expect(pinnedCrafting.getByText('Complete', { exact: true })).toBeVisible()
  await noOverflow(page)
  await pinnedCrafting.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('mastery-outpost.png') })
  await pinnedCrafting.getByRole('button', { name: 'Unpin Crafting mastery · level 41', exact: true }).click()
  await expect(pinnedCrafting).toHaveCount(0)
  await page.reload()
  await expect(pinned.getByText('2/3 pinned', { exact: true })).toBeVisible()
  expect(commands).toHaveLength(1)
  unchanged(await state(page), earned)
})

test('completed mastery groups stay bounded and mastery pins remain isolated between accounts', async ({ page }) => {
  const first = await register(page)
  const fixture = createPlayer(first, Date.now(), `mastery-${first}`)
  for (const skill of Object.keys(fixture.xp) as (keyof typeof fixture.xp)[]) fixture.xp[skill] = 10_000_000
  await seed(first, fixture)
  await page.goto('/#statistics')
  const commands = watchCommands(page)
  const mastery = page.locator('details[aria-label="Mastery milestones"]')
  await expect(mastery.locator('summary')).toHaveText('Mastery milestones · 14/14 complete')
  await mastery.locator('summary').click()
  await mastery.getByRole('combobox', { name: 'Mastery status', exact: true }).selectOption('complete')
  await expect(mastery.getByRole('article')).toHaveCount(3)
  await mastery.getByRole('combobox', { name: 'Mastery group', exact: true }).selectOption('production')
  await expect(mastery.getByRole('article')).toHaveCount(7)
  await mastery.getByRole('button', { name: 'Pin Mining · level 99', exact: true }).click()
  await mastery.getByRole('combobox', { name: 'Mastery group', exact: true }).selectOption('combat')
  await expect(mastery.getByRole('article')).toHaveCount(4)
  await expect(mastery.getByRole('article', { name: 'Vitality · level 99', exact: true }).getByText('Progress: 99 / 99', { exact: true })).toBeVisible()
  await mastery.getByRole('combobox', { name: 'Mastery status', exact: true }).selectOption('incomplete')
  await expect(mastery.getByText('No mastery milestones match these filters.', { exact: true })).toBeVisible()
  await signOut(page)

  await register(page)
  const pinned = page.getByRole('region', { name: 'Pinned objectives', exact: true })
  await expect(pinned.getByText('0/3 pinned', { exact: true })).toBeVisible()
  await page.goto('/#statistics')
  await expect(mastery.locator('summary')).toHaveText('Mastery milestones · 0/14 complete')
  await mastery.locator('summary').click()
  await mastery.getByRole('combobox', { name: 'Mastery group', exact: true }).selectOption('combat')
  await mastery.getByRole('button', { name: 'Pin Vitality · level 99', exact: true }).click()
  await page.goto('/#overview')
  await expect(pinned.getByRole('article', { name: 'Vitality · level 99', exact: true }).getByText('Progress: 1 / 99', { exact: true })).toBeVisible()
  await signOut(page)

  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(first)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in to outpost', exact: true }).click()
  await page.goto('/#overview')
  await expect(pinned.getByRole('article', { name: 'Mining · level 99', exact: true }).getByText('Complete', { exact: true })).toBeVisible()
  await expect(pinned.getByRole('article', { name: 'Vitality · level 99', exact: true })).toHaveCount(0)
  await expect(pinned.getByText('1/3 pinned', { exact: true })).toBeVisible()
  expect(commands).toEqual([])
  await noOverflow(page)
})
