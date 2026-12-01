import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'
import { PRODUCTION_SKILLS } from '../../src/data/catalog.ts'
import { destinations } from '../../src/ui/view-model.ts'
import { auditPage, formatViolations } from './a11y-audit.ts'

test.use({ actionTimeout: 15_000 })

async function signIn(page: Page) {
  const id = randomUUID()
  const username = `a11y_${id.slice(0, 8)}`
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  const now = Date.now()
  try {
    const state = preparedFixture(username, now, ['breakwater', 'mirrorgill', 'whispermoth'], 40)
    await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
    await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, state, now])
  } finally { await pool.end() }
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  // The sign-in screen also has a level-1 heading in <main>; only the game shell has the Menu button.
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible()
}

test('every destination and dialog passes the structural accessibility audit', async ({ page }) => {
  await signIn(page)
  // Self-check: the audit must flag known-bad markup, so a zero result below is meaningful.
  await page.evaluate(() => {
    const bad = document.createElement('div')
    bad.id = 'a11y-selfcheck'
    bad.innerHTML = '<button id="dup"></button><span id="dup"></span><input><img src="x.png"><div aria-hidden="true"><a href="#x">hidden link</a></div>'
    document.querySelector('main')!.append(bad)
  })
  const seeded = (await auditPage(page)).map((violation) => violation.rule)
  for (const rule of ['name', 'label', 'duplicate-id', 'image-name', 'hidden-focusable']) expect(seeded).toContain(rule)
  await page.evaluate(() => document.getElementById('a11y-selfcheck')!.remove())
  const failures: string[] = []
  const check = async (name: string) => {
    const violations = await auditPage(page)
    if (violations.length) failures.push(`${name}\n${formatViolations(violations)}`)
  }
  await check('signed-in shell')
  const keys = [...destinations.map(([key]) => key), ...PRODUCTION_SKILLS.map((skill) => skill.toLowerCase())]
  for (const key of keys) {
    await page.evaluate((target) => { window.location.hash = target }, key)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
    // World-backed panels render after the world snapshot arrives.
    await expect(page.getByText(/^Loading world data/)).toHaveCount(0)
    await check(`#${key}`)
  }
  // Dialogs: active work, menu, settings and both feedback forms.
  await page.evaluate(() => { window.location.hash = 'overview' })
  await page.getByRole('button', { name: 'Active work' }).click()
  await expect(page.getByRole('dialog', { name: 'Active work' })).toBeVisible()
  await check('dialog Active work')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible()
  await check('dialog Menu')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await check('dialog Settings')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Report a bug' }).click()
  await expect(page.getByRole('dialog').first()).toBeVisible()
  await check('dialog Report a bug')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.getByRole('dialog').first()).toBeVisible()
  await check('dialog Submit feedback')
  expect(failures, failures.join('\n\n')).toEqual([])
})

test('keyboard reaches the navigation and operates the menu dialog', async ({ page }) => {
  await signIn(page)
  const inNavigation = () => page.evaluate(() => Boolean(document.activeElement?.closest('nav[aria-label="Outpost navigation"] a[href]')))
  // From the start of the page, tab until focus lands on a navigation link. Narrow layouts hide the navigation behind a toggle.
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0) })
  const toggle = page.getByRole('button', { name: 'Toggle navigation' })
  let reached = false
  for (let presses = 0; presses < 40 && !reached; presses++) {
    await page.keyboard.press('Tab')
    const onToggle = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Toggle navigation')
    if (onToggle && await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await page.keyboard.press('Enter')
    reached = await inNavigation()
  }
  expect(reached, 'Tab never reached a navigation link').toBe(true)
  // Skip the current page's link, then activate another destination with Enter.
  while (await page.evaluate(() => document.activeElement?.getAttribute('aria-current') === 'page')) await page.keyboard.press('Tab')
  const label = await page.evaluate(() => document.activeElement!.getAttribute('aria-label'))
  expect(label).toBeTruthy()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).not.toHaveText('Your outpost')
  await expect(page).not.toHaveURL(/#overview$/)

  // Menu dialog: keyboard open, focus moves in, Escape closes, focus returns to the trigger.
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  await menu.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Menu' })
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog')))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(menu).toBeFocused()
})
