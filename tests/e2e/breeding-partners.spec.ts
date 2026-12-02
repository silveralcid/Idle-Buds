import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Bud, PlayerView } from '../../src/game/types.ts'
import { progressedFixture } from '../../tools/fixtures.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'

test.use({ actionTimeout: 15_000 })

function bud(id: string, speciesId: string, sex: Bud['sex'], iv: number, trait: Bud['trait'] = 'Keen'): Bud {
  return { id, speciesId, sex, ivs: { attack: iv, health: iv, gather: iv, craft: iv }, trait, xp: 0, bond: 0, protected: false }
}

async function seed(page: Page, tonics: number) {
  const username = `partners_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Breeding partners 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser test database.')
  assertTestDatabase(url)
  const fixture = progressedFixture(username, Date.now())
  fixture.activities = {}
  fixture.buds = [
    bud('partner-primary', 'pebbleback', 'Female', 2, 'Stalwart'),
    bud('partner-free', 'spriglet', 'Male', 8, 'Diligent'),
    bud('partner-female', 'coilbit', 'Female', 4),
    bud('partner-prism', 'shardram', 'Male', 6),
    bud('partner-busy', 'tinwhisker', 'Male', 7),
  ]
  fixture.formation = ['partner-busy']
  fixture.inventory = tonics ? { 'brood-tonic': tonics } : {}
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1 WHERE account_id=(SELECT id FROM accounts WHERE username=$2)', [fixture, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#nursery' })
  await expect(page.getByRole('heading', { name: 'Nursery', level: 1 })).toBeVisible()
  return fixture
}

async function savedState(page: Page): Promise<PlayerView> {
  return (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
}

test('players shortlist and compare partners before explicitly starting enhanced breeding', async ({ page }, testInfo) => {
  const fixture = await seed(page, 2)
  const commands: unknown[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/command')) commands.push(request.postDataJSON())
  })
  const planner = page.getByRole('region', { name: 'Breeding partner planner' })
  await expect(planner).toContainText('Choose an owned primary parent')
  await page.getByRole('combobox', { name: 'Primary parent', exact: true }).selectOption('partner-primary')
  await expect(planner).toContainText('2 compatible · 1 available now · 4 other owned Buds')
  await expect(planner.getByRole('article')).toHaveCount(2)
  const busy = planner.getByRole('article', { name: 'Tinwhisker partner partner-busy' })
  await expect(busy).toContainText('Partner: In formation')
  await expect(busy).toContainText('Remove both Buds from work and formation first.')
  await planner.getByRole('combobox', { name: 'Show partners', exact: true }).selectOption('all')
  await expect(planner.getByRole('article')).toHaveCount(4)
  await expect(planner.getByRole('article', { name: 'Coilbit partner partner-female' })).toContainText('This breeding group requires a male and female.')
  await expect(planner.getByRole('article', { name: 'Shardram partner partner-prism' })).toContainText('These species are in different breeding groups.')
  await planner.getByRole('combobox', { name: 'Show partners', exact: true }).selectOption('available')
  const mate = planner.getByRole('article', { name: 'Spriglet partner partner-free' })
  await expect(planner.getByRole('article')).toHaveCount(1)
  await mate.getByRole('button', { name: 'Compare with primary', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Compare Buds' })
  await expect(dialog).toContainText('Gather IV: 40 % 2 (A) · 40 % 8 (B) · 20 % random 0–10')
  await expect(dialog).toContainText('Trait: 40 % Stalwart (A) · 40 % Diligent (B) · 20 % random')
  await expect(dialog).toContainText('With a Brood Tonic each IV share rises to 45 % per parent, leaving 10 % random.')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(mate.getByRole('button', { name: 'Compare with primary', exact: true })).toBeFocused()
  await mate.getByRole('button', { name: 'Select partner', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Partner', exact: true })).toHaveValue('partner-free')
  await page.getByRole('checkbox', { name: /Use one Brood Tonic/ }).check()
  const before = await savedState(page)
  expect(before.buds).toEqual(fixture.buds)
  expect(before.inventory).toEqual(fixture.inventory)
  expect(before.breeding).toBeNull()
  expect(commands).toHaveLength(0)
  const widths = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth])
  expect(widths[1]).toBeLessThanOrEqual(widths[0])
  await planner.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('breeding-partners.png') })
  await page.getByRole('button', { name: 'Begin breeding', exact: true }).click()
  await expect.poll(async () => (await savedState(page)).breeding?.enhanced).toBe(true)
  const started = await savedState(page)
  expect(started.breeding).toMatchObject({ primaryId: 'partner-primary', secondaryId: 'partner-free', speciesId: 'pebbleback', enhanced: true })
  expect(started.inventory['brood-tonic']).toBe(1)
  expect(commands).toHaveLength(1)
  await expect(planner).toContainText('0 available now')
  await expect(page.getByRole('button', { name: 'Begin breeding', exact: true })).toBeDisabled()
  await page.reload()
  expect((await savedState(page)).breeding).toEqual(started.breeding)
})

test('enhancement shortages and ownership changes preserve explicit choices and block starting', async ({ page }) => {
  await seed(page, 0)
  const planner = page.getByRole('region', { name: 'Breeding partner planner' })
  await page.getByRole('combobox', { name: 'Primary parent', exact: true }).selectOption('partner-primary')
  await planner.getByRole('article', { name: 'Spriglet partner partner-free' }).getByRole('button', { name: 'Select partner', exact: true }).click()
  const tonic = page.getByRole('checkbox', { name: /Use one Brood Tonic/ })
  await tonic.check()
  await expect(tonic).toBeChecked()
  await expect(planner).toContainText('A Brood Tonic is required to enhance breeding.')
  await expect(page.getByRole('button', { name: 'Begin breeding', exact: true })).toBeDisabled()
  expect((await savedState(page)).breeding).toBeNull()
  await tonic.uncheck()
  await expect(page.getByRole('button', { name: 'Begin breeding', exact: true })).toBeEnabled()
  await planner.getByRole('article', { name: 'Spriglet partner partner-free' }).getByRole('button', { name: 'Compare with primary', exact: true }).click()

  const list = async (id: string) => {
    const response = await page.request.post('/api/command', {
      headers: { Origin: new URL(page.url()).origin },
      data: { id: crypto.randomUUID(), command: { type: 'market.list', asset: { kind: 'bud', instanceId: id }, quantity: 1, unitPrice: 10 } },
    })
    expect(response.ok()).toBe(true)
  }
  await list('partner-free')
  await expect(page.getByRole('dialog', { name: 'Compare Buds' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Partner', exact: true })).toHaveValue('')
  await expect(page.getByText('The selected partner is no longer available in your owned roster. Choose another partner.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Begin breeding', exact: true })).toBeDisabled()
  await expect(planner.getByRole('article', { name: 'Spriglet partner partner-free' })).toHaveCount(0)
  await list('partner-primary')
  await expect(page.getByRole('combobox', { name: 'Primary parent', exact: true })).toHaveValue('')
  await expect(planner).toContainText('Choose an owned primary parent')
  expect((await savedState(page)).breeding).toBeNull()
})
