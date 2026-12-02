import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createPlayer, xpForLevel } from '../../src/game/index.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { objectiveMilestones } from '../../src/ui/objectives-model.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `encyclo_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Encyclopedia acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function seed(username: string, state: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  state.lastAt = Date.now()
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [state, username]) }
  finally { await pool.end() }
}

async function savedState(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }

async function navigate(page: Page, label: string) {
  const toggle = page.getByRole('button', { name: 'Toggle navigation' })
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  const link = page.getByRole('navigation', { name: 'Outpost navigation' }).getByRole('link', { name: label, exact: true })
  await link.focus()
  await page.keyboard.press('Enter')
}

test('search, bounded pages, finite materials and gameplay navigation issue no commands', async ({ page }, info) => {
  const username = await register(page)
  const fixture = createPlayer(username, Date.now(), 'encyclopedia-browser')
  fixture.inventory = { scrap: 2 }
  await seed(username, fixture)
  // Existing per-account navigation preferences predate the new destination.
  await page.evaluate(name => localStorage.setItem(`idle-buds:ui:v1:${name}`, JSON.stringify({ entries: { account: ['inventory', 'overview', 'buds'] } })), username)
  await page.reload()
  const before = await savedState(page)
  const posts: string[] = []
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()) })
  await navigate(page, 'Encyclopedia')
  await expect(page.getByRole('heading', { name: 'Encyclopedia', level: 1 })).toBeFocused()
  const results = page.getByRole('region', { name: 'Encyclopedia results' })
  const expectedTotal = 118 + objectiveMilestones(fixture).length
  const expectedPages = Math.ceil(expectedTotal / 24)
  await expect(results.getByRole('article')).toHaveCount(24)
  await expect(results).toContainText(`${expectedTotal} results · Page 1 of ${expectedPages} · Showing 24`)
  const firstHref = await results.getByRole('article').first().getByRole('link').getAttribute('href')
  await results.getByRole('button', { name: 'Next results', exact: true }).click()
  await expect(results).toContainText(`Page 2 of ${expectedPages}`)
  expect(await results.getByRole('article').first().getByRole('link').getAttribute('href')).not.toBe(firstHref)
  await results.getByRole('button', { name: 'Previous results', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('  KIT capture ')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('recipe')
  await expect(results.getByRole('article')).toHaveCount(3)
  await results.getByRole('link', { name: 'Capture Kit', exact: true }).click()
  const detail = page.getByRole('region', { name: 'Encyclopedia detail', exact: true })
  await expect(detail.getByRole('heading', { name: 'Capture Kit', exact: true })).toBeVisible()
  await expect(detail).toContainText('Recipe prerequisites met')
  await detail.getByRole('spinbutton', { name: 'Cycles to plan', exact: true }).fill('2')
  await detail.locator('summary').filter({ hasText: /^Plan materials$/ }).click()
  const material = detail.getByRole('article', { name: 'Scrap material', exact: true })
  await expect(material).toContainText('Needed 6 · Owned 2 · Use from stock 2 · Missing 4')
  await material.locator('summary').filter({ hasText: /^Sources for Scrap$/ }).click()
  await expect(material.getByRole('link', { name: 'Get Scrap from Mining · Salvage Verge', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await detail.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('encyclopedia-materials.png') })
  await detail.getByRole('link', { name: 'Open Crafting', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Crafting', level: 1 })).toBeVisible()
  await navigate(page, 'Encyclopedia')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('milestone')
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('Crafting mastery')
  await results.getByRole('link', { name: 'Crafting mastery · level 41', exact: true }).click()
  await expect(detail).toContainText('1/41 progress')
  await detail.getByRole('link', { name: 'View and pin milestones', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible()
  const after = await savedState(page)
  for (const field of ['buds', 'inventory', 'xp', 'activities', 'pendingRewards', 'equipment', 'loadout', 'formation', 'discoveries', 'upgrades', 'presets', 'productionPlans', 'productionSetups'] as const) expect(after[field]).toEqual(before[field])
  expect(posts).toEqual([])
})

test('requirements refresh from the live save, earned discoveries persist, and ability text uses current rules', async ({ page }, info) => {
  const username = await register(page)
  const fixture = createPlayer(username, Date.now(), 'encyclopedia-refresh')
  await seed(username, fixture)
  await page.reload()
  const posts: string[] = []
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()) })
  await navigate(page, 'Encyclopedia')
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('Tide Resonator')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('recipe')
  await page.getByRole('region', { name: 'Encyclopedia results' }).getByRole('link', { name: 'Tide Resonator', exact: true }).click()
  const detail = page.getByRole('region', { name: 'Encyclopedia detail', exact: true })
  const requirements = detail.getByRole('region', { name: 'Current requirements', exact: true })
  await expect(requirements).toContainText('Crafting Lv 25 · Not met · Current 1')
  await expect(requirements).toContainText('Win a Hollowtide patrol · Not met')
  fixture.xp.Crafting = xpForLevel(25, 'tender')
  await seed(username, fixture)
  await expect(requirements).toContainText('Crafting Lv 25 · Met · Current 25', { timeout: 15_000 })
  await expect(detail).toContainText('Recipe prerequisites missing')
  fixture.discoveries.push('tide-resonator')
  await seed(username, fixture)
  await expect(detail).toContainText('Recipe prerequisites met', { timeout: 15_000 })
  await detail.getByRole('link', { name: 'Required blueprint', exact: true }).click()
  await expect(detail).toContainText('Blueprint discovered')
  fixture.xp.Crafting = 0
  await seed(username, fixture)
  await expect.poll(async () => (await savedState(page)).xp.Crafting).toBe(0)
  await expect(detail).toContainText('Blueprint discovered')
  await page.reload()
  await expect(detail).toContainText('Blueprint discovered')
  await page.evaluate(() => { window.location.hash = '#encyclopedia/recipe/retired-example' })
  await expect(page.getByRole('region', { name: 'Unavailable encyclopedia entry' })).toContainText('Its requirements and completion are unknown.')
  await page.getByRole('link', { name: 'Clear unavailable entry', exact: true }).click()
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('clan')
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('Bramble Bundle')
  await page.getByRole('region', { name: 'Encyclopedia results' }).getByRole('link', { name: 'Bramble Bundle', exact: true }).click()
  await expect(detail).toContainText('Depends on the active clan goal')
  await page.route('**/api/state', route => route.abort('failed'))
  await expect(detail).toContainText('Current clan state unknown', { timeout: 15_000 })
  await page.unroute('**/api/state')
  await expect(detail).toContainText('Depends on the active clan goal', { timeout: 15_000 })
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('challenge')
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('Bramble Warden')
  await page.getByRole('region', { name: 'Encyclopedia results' }).getByRole('link', { name: 'Bramble Warden', exact: true }).click()
  await detail.locator('summary').filter({ hasText: /^Inspect challenge opponents$/ }).click()
  const scout = detail.getByRole('region', { name: 'Bramble Warden opponent scouting', exact: true })
  await expect(scout.locator('a[href^="#encyclopedia/species/"]')).toHaveText(['Pebbleback', 'Pebbleback', 'Whispermoth'])
  await expect(scout.getByRole('article', { name: 'Position 1: Pebbleback', exact: true })).toContainText('Attack 5 · Health 24 · Core · Technique: Guard')
  await expect(scout.getByRole('article', { name: 'Position 3: Whispermoth', exact: true })).toContainText('Commander')
  await scout.getByRole('link', { name: 'Review formation', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
  await navigate(page, 'Encyclopedia')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('ability')
  await page.getByRole('searchbox', { name: 'Search encyclopedia', exact: true }).fill('Rally')
  await page.getByRole('region', { name: 'Encyclopedia results' }).getByRole('link', { name: 'Rally', exact: true }).click()
  await expect(detail).toContainText('same affinity gains +2 attack.')
  await expect(detail).toContainText('Activation limit: 1')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await detail.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('encyclopedia-ability.png') })
  await navigate(page, 'Collection')
  await page.getByRole('button', { name: 'Species catalog', exact: true }).click()
  await expect(page.getByRole('article', { name: 'Pebbleback species', exact: true })).toContainText('it gains 4 Guard.')
  expect(posts).toEqual([])
  expect((await savedState(page)).activities).toEqual({})
  expect((await savedState(page)).discoveries).toEqual(['tide-resonator'])
})
