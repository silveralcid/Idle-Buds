import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, publicState } from '../../src/game/index.ts'
import type { FormationPreset, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const solo: FormationPreset = { name: 'Solo', budIds: [], weapon: null, armor: null }
const run = (state: GameState, command: GameCommand, at = state.lastAt) => applyCommand(state, command, at).state
async function register(page: Page) {
  const username = `pa_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Preset authoring browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(name: string) {
  let state = progressedFixture(name, Date.now() - 1_500)
  state.inventory = { scrap: 40, fiber: 20 }
  state.equipment = [
    { id: 'owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'owned-slinger', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 1, technique: 'Guard' },
    { id: 'owned-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
    { id: 'owned-maul', definitionId: 'basalt-maul', slot: 'weapon', bonus: 5 },
  ]
  state.loadout = { weapon: 'owned-blade', armor: 'owned-vest' }
  state.productionPlans = [{ name: 'Keep work', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 20 }] }]
  state = run(state, { type: 'startActivity', workerId: state.buds[0].id, order: { kind: 'gather', nodeId: 'earth-scrap', count: 20 } })
  state = run(state, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
  return run(state, { type: 'pauseActivity', workerId: state.buds[0].id }, state.lastAt + 1_000)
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
async function state(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }
async function post(page: Page, command: GameCommand | WorldCommand) {
  const response = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).state as PlayerView
}
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
function response(page: Page) {
  return page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
}
const slot = (page: Page, index = 1) => page.getByRole('article', { name: `Preset ${index}`, exact: true })
async function open(page: Page, mode: 'Create' | 'Edit' = 'Create', index = 1) {
  await slot(page, index).getByRole('button', { name: `${mode} preset`, exact: true }).click()
  return page.getByRole('dialog', { name: `${mode} formation preset`, exact: true })
}
async function add(dialog: Locator, id: string) {
  await dialog.getByRole('combobox', { name: 'Add preset Bud', exact: true }).selectOption(id)
  await dialog.getByRole('button', { name: 'Add Bud', exact: true }).click()
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
function expectOnlyPreset(actual: PlayerView, original: GameState, expected: FormationPreset, index = 0) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect({ ...actual, presets: reconciled.presets }).toEqual({ ...reconciled, presets: reconciled.presets })
  expect(actual.presets?.[index]).toEqual(expected)
}

test('prepares, reorders and cancels without commands while patrol continues, then saves committed Buds and locked owned gear separately from live work', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.breeding = { primaryId: original.buds[1].id, secondaryId: original.buds[4].id, speciesId: 'coilbit', readyAt: original.lastAt + 100_000, enhanced: false }
  original.presets = [null, { ...solo, name: 'Keep slot' }]
  await load(page, username, original)
  await expect(page.getByRole('button', { name: 'Stop patrol to edit', exact: true })).toBeVisible()
  const sent = requests(page)
  let dialog = await open(page)
  await expect(dialog.getByRole('region', { name: 'Preset lineup', exact: true })).toContainText('Tender solo')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Tomorrow team')
  await add(dialog, original.buds[0].id)
  await add(dialog, original.buds[1].id)
  await add(dialog, original.buds[5].id)
  await dialog.getByRole('button', { name: 'Move preset Bud 2 forward', exact: true }).click()
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[1].id)
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 2', exact: true })).toHaveValue(original.buds[0].id)
  await dialog.getByRole('button', { name: 'Remove preset Bud 3', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption('owned-maul')
  await dialog.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption('')
  const preview = dialog.getByRole('region', { name: 'Preset application preview', exact: true })
  await expect(preview).toContainText('Stop the patrol first')
  await expect(preview).toContainText('Free the preset Buds from work or breeding')
  await expect(preview).toContainText('Melee Lv 22')
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeEnabled()
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('Tomorrow team')
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[1].id)
  await expect(dialog.getByRole('combobox', { name: 'Preset weapon', exact: true })).toHaveValue('owned-maul')
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('independent-preset-preview.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled.presets).toEqual(original.presets)
  expect(canceled.formation).toEqual(original.formation)
  expect(canceled.loadout).toEqual(original.loadout)
  expect(canceled.activities[original.buds[0].id]).toEqual(original.activities[original.buds[0].id])

  dialog = await open(page)
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill(' Tomorrow team ')
  await add(dialog, original.buds[1].id)
  await add(dialog, original.buds[0].id)
  await dialog.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption('owned-maul')
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  const saved = (await reply.json()).state as PlayerView
  const expected: FormationPreset = { name: 'Tomorrow team', budIds: [original.buds[1].id, original.buds[0].id], weapon: 'owned-maul', armor: null }
  expectOnlyPreset(saved, original, expected)
  expect(saved.presets?.[1]).toEqual(original.presets![1])
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'authorPreset', slot: 0, preset: { ...expected, name: ' Tomorrow team ' }, expected: 'null' }])
  await page.reload()
  await expect(slot(page).getByRole('heading', { name: 'Tomorrow team', exact: true })).toBeVisible()
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  expect((await state(page)).presets?.[0]).toEqual(expected)
  await noOverflow(page)
})

test('edits a saved lineup and owned loadout without applying, then explicitly stops patrol and applies the saved preset', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  const source: FormationPreset = { name: 'Existing', budIds: [original.buds[4].id, original.buds[5].id], weapon: 'owned-slinger', armor: null }
  original.presets = [source]
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, 'Edit')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Reordered team')
  await dialog.getByRole('button', { name: 'Move preset Bud 1 back', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption('owned-vest')
  const expected: FormationPreset = { name: 'Reordered team', budIds: [original.buds[5].id, original.buds[4].id], weapon: 'owned-slinger', armor: 'owned-vest' }
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const saved = (await (await saving).json()).state as PlayerView
  await expect(dialog).toHaveCount(0)
  expectOnlyPreset(saved, original, expected)
  expect(sent[0].command).toEqual({ type: 'authorPreset', slot: 0, preset: expected, expected: JSON.stringify(source) })
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  const stopping = response(page)
  await page.getByRole('button', { name: 'Stop patrol to edit', exact: true }).click()
  expect((await stopping).status()).toBe(200)
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeEnabled()
  const applying = response(page)
  await slot(page).getByRole('button', { name: 'Apply', exact: true }).click()
  const applied = (await (await applying).json()).state as PlayerView
  expect(sent.map(entry => entry.command.type)).toEqual(['authorPreset', 'stopActivity', 'applyPreset'])
  expect(applied.formation).toEqual(expected.budIds)
  expect(applied.loadout).toEqual({ weapon: 'owned-slinger', armor: 'owned-vest' })
  expect(applied.activities[original.buds[0].id]).toEqual(original.activities[original.buds[0].id])
  expect(applied.equipment).toEqual(original.equipment)
  expect(applied.productionPlans).toEqual(original.productionPlans)
  await page.reload()
  expect((await state(page)).presets).toEqual([expected])
  expect((await state(page)).formation).toEqual(expected.budIds)
  await noOverflow(page)
})

test('keeps a local draft through a polled slot conflict and rejects a real in-flight overwrite before explicit reopen', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.presets = [{ ...solo, name: 'Starting' }]
  await load(page, username, original)
  const sent = requests(page)
  let dialog = await open(page, 'Edit')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('My local draft')
  await add(dialog, original.buds[5].id)
  await post(page, { type: 'renamePreset', slot: 0, name: 'Another editor' })
  await expect(dialog.getByRole('alert')).toContainText('changed since the editor opened', { timeout: 15_000 })
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('My local draft')
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[5].id)
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  dialog = await open(page, 'Edit')
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('Another editor')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('In flight draft')
  await page.route('**/api/command', async route => {
    await post(page, { type: 'renamePreset', slot: 0, name: 'Won the race' })
    await route.continue()
  }, { times: 1 })
  const rejecting = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const rejected = await rejecting
  expect(rejected.status()).toBe(409)
  const refusal = await rejected.json()
  expect(refusal.message).toBe('This saved preset changed while you were editing. Close the editor and reopen it before saving.')
  expect(refusal.state.presets).toEqual([{ ...solo, name: 'Won the race' }])
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('In flight draft')
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('preset-slot-conflict.png') })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  dialog = await open(page, 'Edit')
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('Won the race')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Reopened and saved')
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  expect((await saving).status()).toBe(200)
  expect(sent.map(entry => entry.command.type)).toEqual(['authorPreset', 'authorPreset'])
  expect((await state(page)).presets).toEqual([{ ...solo, name: 'Reopened and saved' }])
  await noOverflow(page)
})

test('retains saved references after real Bud and gear escrow changes and requires explicit owned remapping', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  const source: FormationPreset = { name: 'Before ownership change', budIds: [original.buds[4].id], weapon: 'owned-slinger', armor: null }
  original.presets = [source]
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, 'Edit')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Remapped draft')
  await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: original.buds[4].id }, quantity: 1, unitPrice: 10 })
  await post(page, { type: 'market.list', asset: { kind: 'gear', instanceId: 'owned-slinger' }, quantity: 1, unitPrice: 10 })
  await expect(dialog).toContainText('Remove or replace unavailable Buds before saving.', { timeout: 15_000 })
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true })).toHaveValue(original.buds[4].id)
  await expect(dialog.getByRole('combobox', { name: 'Preset weapon', exact: true })).toHaveValue('owned-slinger')
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('textbox', { name: 'Preset name', exact: true })).toHaveValue('Remapped draft')
  await page.screenshot({ path: info.outputPath('preset-unavailable-assets.png') })
  expect((await state(page)).presets).toEqual([source])
  expect(sent).toEqual([])
  await dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true }).selectOption(original.buds[5].id)
  await expect(dialog).toContainText('Remove or replace unavailable gear before saving.')
  await dialog.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption('owned-blade')
  await dialog.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption('owned-vest')
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeEnabled()
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  const saved = (await reply.json()).state as PlayerView
  expect(saved.presets).toEqual([{ name: 'Remapped draft', budIds: [original.buds[5].id], weapon: 'owned-blade', armor: 'owned-vest' }])
  expect(saved.formation).toEqual(original.formation)
  expect(saved.loadout).toEqual(original.loadout)
  expect(sent).toHaveLength(1)
  await noOverflow(page)
})

test('enforces local name and five-Bud bounds without commands and saves an intentionally empty solo preset', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  let dialog = await open(page)
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('   ')
  await expect(dialog.getByRole('button', { name: 'Save preset', exact: true })).toBeDisabled()
  await expect(dialog).toContainText('Preset names are 1 to 24 printable characters.')
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Maximum lineup')
  for (const bud of original.buds.slice(0, 5)) await add(dialog, bud.id)
  await expect(dialog.getByRole('region', { name: 'Preset lineup', exact: true })).toContainText('5/5 Buds')
  await expect(dialog.getByRole('combobox', { name: 'Add preset Bud', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Add Bud', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('combobox', { name: 'Preset Bud 1', exact: true }).locator(`option[value="${original.buds[1].id}"]`)).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Move preset Bud 1 forward', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Move preset Bud 5 back', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(sent).toEqual([])
  dialog = await open(page)
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Solo')
  const saving = response(page)
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  const saved = (await (await saving).json()).state as PlayerView
  expectOnlyPreset(saved, original, solo)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'authorPreset', slot: 0, preset: solo, expected: 'null' }])
  await noOverflow(page)
})

test('permits local cancellation after a committed save response is lost and recovers the same receipt without a conflicting second save', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page)
  await dialog.getByRole('textbox', { name: 'Preset name', exact: true }).fill('Retry-safe preset')
  await add(dialog, original.buds[5].id)
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Save preset', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  const expected: FormationPreset = { name: 'Retry-safe preset', budIds: [original.buds[5].id], weapon: null, armor: null }
  expect((await state(page)).presets).toEqual([expected])
  const recorded = (await reply.json()).state as PlayerView
  expectOnlyPreset(recorded, original, expected)
  await noOverflow(page)
})
