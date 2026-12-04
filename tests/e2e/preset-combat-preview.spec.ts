import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { advance, applyCommand, publicState, xpForLevel } from '../../src/game/index.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state
async function register(page: Page) {
  const username = `preview_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Preset preview browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(username: string) {
  const value = progressedFixture(username, Date.now() - 1_000)
  value.xp.Melee = 0
  value.xp.Ranged = xpForLevel(12, 'tender')
  value.xp.Resonance = 0
  value.xp.Vitality = xpForLevel(10, 'tender')
  value.formation = [value.buds[4].id]
  Object.assign(value.buds[0], { xp: xpForLevel(10, 'bud'), trait: 'Keen', protected: false,
    ivs: { attack: 10, health: 9, gather: 0, craft: 0 }, technique: 'Strike' })
  Object.assign(value.buds[2], { xp: xpForLevel(5, 'bud'), trait: 'Stalwart', protected: false,
    ivs: { attack: 5, health: 6, gather: 0, craft: 0 }, technique: 'Guard' })
  value.equipment = [
    { id: 'owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'owned-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Test Artisan' },
    { id: 'owned-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
    { id: 'owned-support', definitionId: 'prism-vest', slot: 'armor', bonus: 4 },
    { id: 'owned-locked', definitionId: 'basalt-maul', slot: 'weapon', bonus: 7, technique: 'Guard' },
  ]
  value.loadout = { weapon: 'owned-blade', armor: 'owned-vest' }
  value.presets = [null, { name: 'Keep saved team', budIds: [value.buds[4].id], weapon: 'owned-blade', armor: 'owned-vest' }]
  value.productionPlans = [{ name: 'Keep production', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 10 }] }]
  return value
}
async function load(page: Page, username: string, value: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#formation' })
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
}
async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state
}
async function post(page: Page, command: GameCommand) {
  const reply = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state as PlayerView
}
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
const slot = (page: Page) => page.getByRole('article', { name: 'Preset 1', exact: true })
async function open(page: Page) {
  await slot(page).getByRole('button', { name: 'Create preset', exact: true }).click()
  return page.getByRole('dialog', { name: 'Create formation preset', exact: true })
}
async function add(dialog: Locator, id: string) {
  await dialog.getByRole('combobox', { name: 'Add preset Bud', exact: true }).selectOption(id)
  await dialog.getByRole('button', { name: 'Add Bud', exact: true }).click()
}
async function stat(region: Locator, name: string, value: number) {
  await expect(region.locator('dl > div').filter({ has: region.page().getByText(name, { exact: true }) }).locator('dd')).toHaveText(String(value))
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

// Arithmetic is literal: Ranged 12 + rolled weapon 3 gives 10 Attack;
// Vitality 10 + armor 4 gives 25 Health, reserve 5/12, and Command +1.
test('inspects whole-draft order, both exact gear pieces and solo/reserve values locally through polling and Cancel', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page)
  const preview = dialog.getByRole('region', { name: 'Preset combat preview', exact: true })
  const tender = preview.getByRole('region', { name: 'Preview Tender', exact: true })
  await expect(tender).toContainText('Tender · Solo')
  await stat(tender, 'Battle Attack', 4)
  await stat(tender, 'Battle Health', 21)
  await add(dialog, original.buds[0].id)
  await add(dialog, original.buds[2].id)
  await dialog.getByRole('button', { name: 'Move preset Bud 2 forward', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption('owned-slinger')
  await dialog.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption('owned-support')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('')
  await expect(tender).toContainText('Tender · Reserve')
  await stat(tender, 'Base Attack', 10)
  await stat(tender, 'Base Health', 25)
  await stat(tender, 'Battle Attack', 5)
  await stat(tender, 'Battle Health', 12)
  await expect(tender).toContainText('Primary discipline: Ranged')
  await expect(tender).toContainText('Resonance support: Yes')
  await expect(tender).toContainText('Weapon technique: Guard · Armor effect: Mend')
  const first = preview.getByRole('listitem', { name: 'Preview frontline 1', exact: true })
  const second = preview.getByRole('listitem', { name: 'Preview frontline 2', exact: true })
  await expect(first).toContainText(original.buds[2].id)
  await expect(second).toContainText(original.buds[0].id)
  await stat(first, 'Battle Attack', 4)
  await stat(first, 'Battle Health', 12)
  await stat(second, 'Battle Attack', 7)
  await stat(second, 'Battle Health', 13)
  await expect(first).toContainText('Signature: Second Wind')
  await expect(second).toContainText('Signature: Bulwark')
  await expect(preview).toContainText('before triggered effects')
  await expect(preview).toContainText('do not predict victory')
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[2].id)
  await expect(dialog.getByRole('combobox', { name: 'Preset weapon', exact: true })).toHaveValue('owned-slinger')
  await stat(tender, 'Base Attack', 10)
  expect(sent).toEqual([])
  await noOverflow(page)
  await preview.screenshot({ path: info.outputPath('whole-preset-combat-preview.png') })
  await dialog.getByRole('button', { name: 'Remove preset Bud 2', exact: true }).click()
  await dialog.getByRole('button', { name: 'Remove preset Bud 1', exact: true }).click()
  await expect(tender).toContainText('Tender · Solo')
  await stat(tender, 'Battle Attack', 10)
  await stat(tender, 'Battle Health', 25)
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect({ ...after, lastAt: before.lastAt }).toEqual(before)
  const reopened = await open(page)
  await expect(reopened.getByRole('combobox', { name: 'Preset weapon', exact: true })).toHaveValue('')
  await expect(reopened.getByRole('region', { name: 'Preview Tender', exact: true })).toContainText('Tender · Solo')
  await reopened.getByRole('button', { name: 'Cancel', exact: true }).click()
})

test('keeps hypothetical stats while application is blocked and saves only the exact draft', async ({ page }, info) => {
  const username = await register(page)
  let original = fixture(username)
  original = run(original, { type: 'startActivity', workerId: original.buds[0].id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } })
  original = run(original, { type: 'pauseActivity', workerId: original.buds[0].id })
  original = run(original, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth', count: 10 } })
  original = run(original, { type: 'pauseActivity' })
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page)
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Later team')
  await add(dialog, original.buds[0].id)
  await dialog.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption('owned-locked')
  await dialog.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption('owned-support')
  const preview = dialog.getByRole('region', { name: 'Preset application preview', exact: true })
  await expect(preview).toContainText('Stop the patrol first')
  await expect(preview).toContainText('Free the preset Buds from work or breeding')
  await expect(preview).toContainText('Melee Lv 22')
  const tender = preview.getByRole('region', { name: 'Preview Tender', exact: true })
  await stat(tender, 'Base Attack', 11)
  await stat(tender, 'Battle Attack', 5)
  await stat(tender, 'Base Health', 25)
  await stat(tender, 'Battle Health', 12)
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeEnabled()
  await noOverflow(page)
  await preview.screenshot({ path: info.outputPath('preset-stats-with-application-blockers.png') })
  expect(sent).toEqual([])
  const saving = page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const saved = (await reply.json()).state as PlayerView
  const expected = { name: 'Later team', budIds: [original.buds[0].id], weapon: 'owned-locked', armor: 'owned-support' }
  expect(saved.presets).toEqual([expected, original.presets![1]])
  const reconciled = publicState(advance(original, saved.lastAt).state)
  expect({ ...saved, presets: reconciled.presets }).toEqual(reconciled)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'authorPreset', slot: 0, preset: expected, expected: 'null' }])
  await expect(dialog).toHaveCount(0)
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  await page.reload()
  expect((await state(page)).presets).toEqual(saved.presets)
  await slot(page).getByRole('button', { name: 'Edit preset', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('region', { name: 'Preview Tender', exact: true })).toContainText('Tender · Reserve')
})

test('keeps an unavailable draft selection visible without partial or substituted numbers, then recovers by explicit removal', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page)
  await add(dialog, original.buds[0].id)
  await add(dialog, original.buds[2].id)
  const preview = dialog.getByRole('region', { name: 'Preset combat preview', exact: true })
  await expect(preview.getByRole('region', { name: 'Preview Tender', exact: true })).toBeVisible()
  const released = await post(page, { type: 'releaseBud', budId: original.buds[0].id, confirm: true })
  await expect(preview).toContainText('Combat preview unavailable:')
  await expect(preview.getByRole('region', { name: 'Preview Tender', exact: true })).toHaveCount(0)
  await expect(preview.getByRole('listitem')).toHaveCount(0)
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[0].id)
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeDisabled()
  await noOverflow(page)
  await preview.screenshot({ path: info.outputPath('unavailable-preset-preview.png') })
  await dialog.getByRole('button', { name: 'Remove preset Bud 1', exact: true }).click()
  const first = preview.getByRole('listitem', { name: 'Preview frontline 1', exact: true })
  await expect(first).toContainText(original.buds[2].id)
  await stat(first, 'Battle Attack', 3)
  await stat(first, 'Battle Health', 12)
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect({ ...after, lastAt: released.lastAt }).toEqual(released)
})
