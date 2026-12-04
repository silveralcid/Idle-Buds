import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { advance, applyCommand, publicState } from '../../src/game/index.ts'
import type { FormationPreset, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state
const slot = (page: Page, index = 1) => page.getByRole('article', { name: `Preset ${index}`, exact: true })
// Literal protocol expectations are independent of the production snapshot helper.
const confirmation = (index: number, preset: FormationPreset | null) => JSON.stringify({ type: 'applyPreset', slot: index, preset })

async function register(page: Page) {
  const username = `papply_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Preset application browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(name: string) {
  let value = progressedFixture(name, Date.now() - 5_000)
  value.inventory = { scrap: 40, fiber: 20 }
  value.equipment = [
    { id: 'owned-live', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'owned-reviewed', definitionId: 'scrap-blade', slot: 'weapon', bonus: 4, technique: 'Guard' },
    { id: 'owned-alternate', definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 },
    { id: 'owned-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
  ]
  value.loadout = { weapon: 'owned-live', armor: 'owned-vest' }
  value.presets = [
    { name: 'Reviewed team', budIds: [value.buds[1].id, value.buds[0].id], weapon: 'owned-reviewed', armor: null },
    { name: 'Keep solo', budIds: [], weapon: null, armor: null },
  ]
  value.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'gather', nodeId: 'earth-scrap', count: 20 }] }]
  value.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] }] }]
  value = run(value, { type: 'startActivity', workerId: value.buds[5].id, order: { kind: 'gather', nodeId: 'earth-greens', count: 20 } })
  value = run(value, { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-fiber', count: 6 } })
  value = run(value, { type: 'queueActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } })
  value = run(value, { type: 'pauseActivity', workerId: 'tender' }, value.lastAt + 1_000)
  return run(value, { type: 'pauseActivity', workerId: value.buds[5].id })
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
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeEnabled()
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
const response = (page: Page) => page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
async function apply(page: Page, expectedStatus = 200, index = 1) {
  const applying = response(page)
  await slot(page, index).getByRole('button', { name: 'Apply', exact: true }).click()
  const reply = await applying
  const body = await reply.json() as { state: PlayerView; message?: string }
  expect(reply.status(), body.message).toBe(expectedStatus)
  return body
}
function expectOnlyApplication(actual: PlayerView, original: GameState, selected: FormationPreset, presets = original.presets) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect(actual).toEqual({
    ...reconciled, presets, formation: selected.budIds,
    loadout: { ...(selected.weapon === null ? {} : { weapon: selected.weapon }), ...(selected.armor === null ? {} : { armor: selected.armor }) },
  })
}
// All fixture work is paused, so these second-writer results can advance only their clock.
function expectOnlyClock(actual: PlayerView, previous: PlayerView) {
  expect(actual).toEqual({ ...previous, lastAt: actual.lastAt })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

test('applies the displayed ordered Bud IDs and exact gear despite unrelated live changes, preserving partial work and saved intent', async ({ page }, info) => {
  const username = await register(page), original = fixture(username), reviewed = original.presets![0]!
  await load(page, username, original)
  const sent = requests(page)
  // Observe the application's own read; no additional state polling loop.
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  expect(sent).toEqual([])
  await expect(slot(page)).toContainText('Coilbit, Pebbleback')
  await expect(slot(page)).toContainText('Scrap Blade')
  await page.route('**/api/command', async route => {
    await post(page, { type: 'setFormation', budIds: [original.buds[4].id] })
    await post(page, { type: 'equip', slot: 'weapon', gearId: 'owned-alternate' })
    await route.continue()
  }, { times: 1 })
  const applied = (await apply(page)).state
  expectOnlyApplication(applied, original, reviewed)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'applyPreset', slot: 0, expected: confirmation(0, reviewed) }])
  expect(applied.activities.tender).toMatchObject({ status: 'paused', remainingCount: 6, nextAt: null, queue: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] })
  await noOverflow(page)
  await slot(page).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('preset-reviewed-application.png') })
  await page.reload()
  expectOnlyApplication(await state(page), original, reviewed)
  await expect(slot(page, 2).getByRole('button', { name: 'Apply', exact: true })).toBeEnabled()
  const solo = (await apply(page, 200, 2)).state
  expectOnlyApplication(solo, original, original.presets![1]!)
  expect(sent[1].command).toEqual({ type: 'applyPreset', slot: 1, expected: confirmation(1, original.presets![1]!) })
})

test('refuses a real second-tab source edit after Apply is sent, then applies the newly reviewed lineup and gear', async ({ page }, info) => {
  const username = await register(page), original = fixture(username), reviewed = original.presets![0]!
  await load(page, username, original)
  const other = await page.context().newPage()
  try {
    await other.goto('/#formation')
    await expect(slot(other).getByRole('button', { name: 'Edit preset', exact: true })).toBeEnabled()
    const sent = requests(page)
    let changed: PlayerView | undefined
    const replacement: FormationPreset = { name: 'Replacement team', budIds: [original.buds[4].id, original.buds[0].id], weapon: 'owned-alternate', armor: 'owned-vest' }
    await page.route('**/api/command', async route => {
      await slot(other).getByRole('button', { name: 'Edit preset', exact: true }).click()
      const editor = other.getByRole('dialog', { name: 'Edit formation preset', exact: true })
      await editor.getByRole('textbox', { name: 'Preset name', exact: true }).fill(replacement.name)
      await editor.getByRole('combobox', { name: 'Preset Bud 1', exact: true }).selectOption(replacement.budIds[0])
      await editor.getByRole('combobox', { name: 'Preset weapon', exact: true }).selectOption(replacement.weapon!)
      await editor.getByRole('combobox', { name: 'Preset armor', exact: true }).selectOption(replacement.armor!)
      const saving = response(other)
      await editor.getByRole('button', { name: 'Save preset', exact: true }).click()
      const reply = await saving
      expect(reply.status()).toBe(200)
      changed = (await reply.json()).state
      await route.continue()
    }, { times: 1 })
    const rejected = await apply(page, 409)
    expect(rejected.message).toBe('This saved preset changed. Review it before applying.')
    expectOnlyClock(rejected.state, changed!)
    expect(rejected.state.formation).toEqual(original.formation)
    expect(rejected.state.loadout).toEqual(original.loadout)
    expect(sent[0].command).toEqual({ type: 'applyPreset', slot: 0, expected: confirmation(0, reviewed) })
    await expect(slot(page).getByRole('heading', { name: replacement.name, exact: true })).toBeVisible()
    await expect(slot(page)).toContainText('Shardram, Pebbleback')
    await noOverflow(page)
    await slot(page).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('preset-source-change-refused.png') })
    const accepted = (await apply(page)).state
    expectOnlyApplication(accepted, original, replacement, [replacement, original.presets![1]!])
    expect(sent).toHaveLength(2)
    expect(sent[1].command).toEqual({ type: 'applyPreset', slot: 0, expected: confirmation(0, replacement) })
    expect(sent[1].id).not.toBe(sent[0].id)
  } finally { await other.close() }
})

for (const conflict of ['renamed', 'cleared', 'recreated'] as const) {
  test(`refuses the original Apply after its saved source is ${conflict}`, async ({ page }) => {
    const username = await register(page), original = fixture(username), reviewed = original.presets![0]!
    await load(page, username, original)
    const sent = requests(page)
    let changed: PlayerView | undefined
    await page.route('**/api/command', async route => {
      if (conflict === 'renamed') changed = await post(page, { type: 'renamePreset', slot: 0, name: 'Renamed elsewhere' })
      else {
        changed = await post(page, { type: 'clearPreset', slot: 0, expected: JSON.stringify({ type: 'clearPreset', slot: 0, source: reviewed }) })
        if (conflict === 'recreated') changed = await post(page, {
          type: 'authorPreset', slot: 0, preset: { ...reviewed, budIds: [...reviewed.budIds].reverse() }, expected: 'null',
        })
      }
      await route.continue()
    }, { times: 1 })
    const rejected = await apply(page, 409)
    expect(rejected.message).toBe(conflict === 'cleared' ? 'This preset slot is empty.' : 'This saved preset changed. Review it before applying.')
    expectOnlyClock(rejected.state, changed!)
    expect(rejected.state.formation).toEqual(original.formation)
    expect(rejected.state.loadout).toEqual(original.loadout)
    expect(sent.map(entry => entry.command)).toEqual([{ type: 'applyPreset', slot: 0, expected: confirmation(0, reviewed) }])
    await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toHaveCount(0)
    await noOverflow(page)
  })
}

for (const invalid of ['missing', 'malformed'] as const) {
  test(`refuses a newly issued Apply with ${invalid} confirmation before changing the live lineup or equipment`, async ({ page }) => {
    const username = await register(page), original = fixture(username)
    await load(page, username, original)
    await page.route('**/api/command', async route => {
      const body = route.request().postDataJSON()
      body.command = { type: 'applyPreset', slot: 0, ...(invalid === 'missing' ? {} : { expected: '{' }) }
      await route.continue({ postData: JSON.stringify(body) })
    }, { times: 1 })
    const rejected = await apply(page, 409)
    expect(rejected.message).toBe(invalid === 'missing' ? 'Review this saved preset before applying it.' : 'Invalid preset application confirmation.')
    expect(rejected.state).toEqual(publicState(advance(original, rejected.state.lastAt).state))
    await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toHaveCount(0)
    const accepted = (await apply(page)).state
    expectOnlyApplication(accepted, original, original.presets![0]!)
  })
}

test('retains authoritative ownership refusal when a reviewed Bud is released before execution', async ({ page }) => {
  const username = await register(page), original = fixture(username), reviewed = original.presets![0]!
  await load(page, username, original)
  const sent = requests(page)
  let changed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    changed = await post(page, { type: 'releaseBud', budId: reviewed.budIds[0], confirm: true })
    await route.continue()
  }, { times: 1 })
  const rejected = await apply(page, 409)
  expect(rejected.message).toBe('1 Bud in this preset is no longer owned.')
  expectOnlyClock(rejected.state, changed!)
  expect(rejected.state.presets).toEqual(original.presets)
  expect(rejected.state.formation).toEqual(original.formation)
  expect(rejected.state.loadout).toEqual(original.loadout)
  expect(sent[0].command).toEqual({ type: 'applyPreset', slot: 0, expected: confirmation(0, reviewed) })
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  await expect(slot(page)).toContainText('1 saved Bud no longer owned')
  await noOverflow(page)
})

test('recovers a committed lost response using the original UUID and snapshot after newer saved and live changes', async ({ page }, info) => {
  const username = await register(page), original = fixture(username), reviewed = original.presets![0]!
  await load(page, username, original)
  const sent = requests(page)
  const replacement: FormationPreset = { name: 'After commitment', budIds: [original.buds[4].id], weapon: 'owned-alternate', armor: 'owned-vest' }
  let committed: PlayerView | undefined, newer: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    expectOnlyApplication(committed!, original, reviewed)
    await post(page, { type: 'authorPreset', slot: 0, preset: replacement, expected: JSON.stringify(reviewed) })
    await post(page, { type: 'setFormation', budIds: replacement.budIds })
    newer = await post(page, { type: 'equip', slot: 'weapon', gearId: replacement.weapon })
    await route.abort('failed')
  }, { times: 1 })
  await slot(page).getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  expect(sent[0].command).toEqual({ type: 'applyPreset', slot: 0, expected: confirmation(0, reviewed) })
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('preset-unconfirmed-original-request.png') })
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expect((await reply.json()).state).toEqual(committed)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(slot(page).getByRole('heading', { name: replacement.name, exact: true })).toBeVisible()
  await expect(slot(page).getByRole('button', { name: 'Apply', exact: true })).toBeEnabled()
  expectOnlyClock(await state(page), newer!)
  await page.reload()
  expectOnlyClock(await state(page), newer!)
})
