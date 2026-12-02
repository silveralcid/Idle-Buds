import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `goals_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Goals acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function state(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

async function expectNoOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }))
  expect(widths.content).toBeLessThanOrEqual(widths.viewport)
}

async function seed(username: string, change: (fixture: ReturnType<typeof progressedFixture>) => void) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    const fixture = progressedFixture(username, Date.now())
    change(fixture)
    await pool.query('UPDATE players SET state = $1 WHERE account_id = (SELECT id FROM accounts WHERE username = $2)', [fixture, username])
  } finally { await pool.end() }
}

test('a production chain is navigable from ingredient to source to use and back, by keyboard', async ({ page }) => {
  await register(page)
  await page.evaluate(() => { window.location.hash = '#crafting/capture-kit' })
  const kit = page.getByRole('region', { name: 'Capture Kit details' })
  await expect(kit).toBeVisible()
  await expectNoOverflow(page)

  const source = kit.getByRole('link', { name: /^Get Scrap from Mining/ }).first()
  await source.focus()
  await page.keyboard.press('Enter')
  const scrap = page.getByRole('region', { name: 'Scrap details' })
  await expect(scrap).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Mining', level: 1 })).toBeFocused()
  await expectNoOverflow(page)
  // Following a link must not trap the keyboard: Tab leaves the heading.
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/^(H1|BODY)$/)

  await scrap.locator('a[href="#crafting/capture-kit"]').first().click()
  await expect(page.getByRole('region', { name: 'Capture Kit details' })).toBeVisible()
  await expectNoOverflow(page)
})

test('the first expedition keeps asking for Scrap after other gathering', async ({ page }) => {
  test.setTimeout(120_000)
  await register(page)
  await page.evaluate(() => { window.location.hash = '#woodcutting' })
  await page.getByRole('button', { name: 'Gather Fiber', exact: true }).click()
  await expect.poll(async () => (await state(page)).stats.gathered, { timeout: 90_000 }).toBeGreaterThanOrEqual(3)
  await page.evaluate(() => { window.location.hash = '#overview' })
  const guide = page.getByRole('region', { name: 'First expedition' })
  await expect(guide.getByText('Gather Scrap', { exact: true }).first()).toBeVisible()
  await expectNoOverflow(page)
})

test('next goals show an exact shortfall, become ready, and persist after buying', async ({ page }) => {
  test.setTimeout(120_000)
  const username = await register(page)
  // Storage rank 2 needs 10 Fiber; the player has everything else but is exactly one Fiber short.
  await seed(username, (fixture) => { fixture.inventory.fiber = 9; fixture.upgrades = { tool: 2, worker: 2, storage: 1, remote: 0 } })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  if (await page.getByRole('region', { name: 'First expedition' }).isVisible()) {
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('button', { name: 'Hide onboarding' }).click()
  }
  const goals = page.getByRole('region', { name: 'Next goals' })
  await expect(goals.getByRole('heading', { name: 'Next goals', level: 2 })).toBeVisible()
  const more = goals.getByRole('button', { name: /Show more goals/ })
  if (await more.isVisible()) await more.click()
  const goal = goals.getByRole('article').filter({ hasText: 'Storage Racks' }).first()
  await expect(goal).toBeVisible()
  await expect(goal.getByText('Locked', { exact: true })).toBeVisible()
  await expect(goal.getByRole('link', { name: /Fiber/ })).toBeVisible()
  await expectNoOverflow(page)

  // Gather the missing Fiber through the UI.
  await goal.getByRole('link', { name: /Fiber/ }).click()
  await page.getByRole('region', { name: 'Fiber details' }).waitFor()
  await page.getByRole('button', { name: 'Gather Fiber', exact: true }).click()
  await expect.poll(async () => (await state(page)).inventory.fiber ?? 0, { timeout: 90_000 }).toBeGreaterThanOrEqual(10)
  await page.evaluate(() => { window.location.hash = '#overview' })
  const ready = page.getByRole('region', { name: 'Next goals' }).getByRole('article').filter({ hasText: 'Storage Racks' }).first()
  await expect(ready.getByText('Ready', { exact: true })).toBeVisible()
  await expectNoOverflow(page)

  const oldTitle = await ready.getByRole('heading').first().innerText()

  // The action link opens the upgrades section, where the purchase is made.
  await ready.getByRole('link').last().click()
  await expect(page.locator('details[aria-label="Permanent upgrades"]')).toHaveAttribute('open', '')
  await page.getByRole('button', { name: 'Upgrade Storage Racks', exact: true }).click()
  await expect.poll(async () => (await state(page)).upgrades.storage).toBe(2)
  await page.evaluate(() => { window.location.hash = '#overview' })
  const titles = async () => page.getByRole('region', { name: 'Next goals' }).getByRole('heading', { level: 3 }).allInnerTexts()
  await expect.poll(titles).not.toContain(oldTitle)
  const advanced = await titles()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  await expect.poll(titles).toEqual(advanced)
  await expectNoOverflow(page)
})
