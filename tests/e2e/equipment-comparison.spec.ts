import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { xpForLevel } from '../../src/game/index.ts'
import type { GameState, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `compare_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Equipment comparison 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

async function savedState(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

async function seed(username: string): Promise<GameState> {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const fixture = progressedFixture(username, Date.now())
  fixture.activities = {}
  fixture.xp.Melee = 0
  fixture.xp.Ranged = xpForLevel(12, 'tender')
  fixture.xp.Vitality = xpForLevel(10, 'tender')
  fixture.equipment = [
    { id: 'compare-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'compare-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Artisan' },
    { id: 'compare-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
    { id: 'compare-support', definitionId: 'prism-vest', slot: 'armor', bonus: 4 },
    { id: 'compare-locked', definitionId: 'basalt-maul', slot: 'weapon', bonus: 7, technique: 'Guard' },
  ]
  fixture.loadout = { weapon: 'compare-blade', armor: 'compare-vest' }
  fixture.presets = [{ name: 'Keep', budIds: [...fixture.formation], weapon: 'compare-blade', armor: 'compare-vest' }]
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username]) }
  finally { await pool.end() }
  return fixture
}

async function formation(page: Page) {
  await page.evaluate(() => { window.location.hash = '#formation' })
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
}

test('equipment previews show actual rolls, skill effects and reserve rounding without issuing commands', async ({ page }, testInfo) => {
  const username = await register(page)
  const fixture = await seed(username)
  await page.reload()
  await formation(page)
  const commands: unknown[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/command')) commands.push(request.postDataJSON())
  })
  const weapon = page.getByLabel('Weapon comparison', { exact: true })
  await weapon.locator('summary').click()
  await weapon.getByRole('combobox', { name: 'Preview weapon', exact: true }).selectOption('gear:compare-blade')
  await expect(weapon.getByRole('row', { name: 'Tender Attack', exact: false }).first()).toContainText('6 (0)')
  await expect(weapon).toContainText('This is already equipped.')
  await weapon.getByRole('combobox', { name: 'Preview weapon', exact: true }).selectOption('gear:compare-slinger')
  await expect(weapon.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Tender Attack', exact: true }) })).toHaveText('Tender Attack610 (+4)')
  await expect(weapon.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Battle Tender Attack', exact: true }) })).toHaveText('Battle Tender Attack35 (+2)')
  await expect(weapon).toContainText('Made by Artisan')
  await expect(weapon.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Weapon technique', exact: true }) })).toContainText('StrikeGuard · changed')
  await expect(weapon).toContainText('Eligible now.')
  const armor = page.getByLabel('Armor comparison', { exact: true })
  await armor.locator('summary').click()
  await armor.getByRole('combobox', { name: 'Preview armor', exact: true }).selectOption('gear:compare-support')
  await expect(armor.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Tender Health', exact: true }) })).toHaveText('Tender Health2425 (+1)')
  await expect(armor.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Battle Tender Health', exact: true }) })).toHaveText('Battle Tender Health1212 (0)')
  await expect(armor.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Armor effect', exact: true }) })).toContainText('GuardMend · changed')
  const beforeApply = await savedState(page)
  expect(beforeApply.equipment).toEqual(fixture.equipment)
  expect(beforeApply.loadout).toEqual(fixture.loadout)
  expect(beforeApply.presets).toEqual(fixture.presets)
  expect(commands).toHaveLength(0)
  const widths = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth])
  expect(widths[1]).toBeLessThanOrEqual(widths[0])
  await weapon.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('equipment-comparison.png') })

  await page.getByRole('combobox', { name: 'Weapon', exact: true }).selectOption('compare-slinger')
  await expect(weapon).toContainText('This is already equipped.')
  await expect(weapon.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Tender Attack', exact: true }) })).toHaveText('Tender Attack1010 (0)')
  expect((await savedState(page)).loadout.weapon).toBe('compare-slinger')
  expect(commands).toHaveLength(1)
  await page.reload()
  await formation(page)
  await expect(page.getByRole('combobox', { name: 'Weapon', exact: true })).toHaveValue('compare-slinger')
  expect((await savedState(page)).presets).toEqual(fixture.presets)
})

test('locked gear remains inspectable and an escrowed candidate is removed from the live preview', async ({ page, browser }) => {
  const username = await register(page)
  await seed(username)
  await page.reload()
  await formation(page)
  const weapon = page.getByLabel('Weapon comparison', { exact: true })
  await weapon.locator('summary').click()
  const picker = weapon.getByRole('combobox', { name: 'Preview weapon', exact: true })
  await picker.selectOption('gear:compare-locked')
  await expect(weapon).toContainText('Melee Lv 22 · Current Lv 1 · Not met')
  await expect(weapon).toContainText('Cannot apply now: Requires Melee level 22.')
  expect((await savedState(page)).loadout.weapon).toBe('compare-blade')
  await picker.selectOption('gear:compare-slinger')
  const listed = await page.request.post('/api/command', {
    headers: { Origin: new URL(page.url()).origin },
    data: { id: crypto.randomUUID(), command: { type: 'market.list', asset: { kind: 'gear', instanceId: 'compare-slinger' }, quantity: 1, unitPrice: 30 } },
  })
  expect(listed.ok()).toBe(true)
  await expect(weapon).toContainText('That equipment is no longer owned')
  await expect(picker).toHaveValue('')
  await expect(picker.locator('option[value="gear:compare-slinger"]')).toHaveCount(0)
  await expect(weapon.getByRole('table')).toHaveCount(0)

  const otherContext = await browser.newContext({ baseURL: new URL(page.url()).origin })
  try {
    const other = await otherContext.newPage()
    await other.goto(new URL('/', page.url()).href)
    await register(other)
    await formation(other)
    await other.getByLabel('Weapon comparison', { exact: true }).locator('summary').click()
    await expect(other.getByRole('combobox', { name: 'Preview weapon', exact: true }).locator('option')).toHaveCount(2)
    const denied = await other.request.post('/api/command', {
      headers: { Origin: new URL(page.url()).origin },
      data: { id: crypto.randomUUID(), command: { type: 'equip', slot: 'weapon', gearId: 'compare-blade' } },
    })
    expect(denied.status()).toBe(409)
    expect((await savedState(other)).loadout).toEqual({})
  } finally { await otherContext.close() }
})
