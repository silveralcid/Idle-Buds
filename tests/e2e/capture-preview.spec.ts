import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { addBud } from '../../src/game/breeding.ts'
import { advance, applyCommand, publicState } from '../../src/game/index.ts'
import type { CaptureFilter, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const genes = { ivs: { attack: 3, health: 4, gather: 5, craft: 6 }, trait: 'Keen', sex: 'Female' } as const
const anyKit: CaptureFilter = { condition: 'any', itemId: 'capture-kit' }

async function seed(page: Page, build: (username: string, at: number) => GameState) {
  const username = `capture_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Capture preview acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  const original = build(username, Date.now())
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [original, original.lastAt, username])
  } finally { await pool.end() }
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#combat' })
  await expect(page.getByRole('heading', { name: 'Combat', level: 1 })).toBeVisible()
  return original
}

function fixture(username: string, at: number) {
  const state = progressedFixture(username, at)
  state.formation = []
  state.xp.Melee = 0
  state.xp.Vitality = 0
  state.inventory = { 'capture-kit': 3, 'prism-kit': 2, 'tide-kit': 2, scrap: 10 }
  state.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] }]
  state.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 2 }] }] }]
  state.presets = [{ name: 'Keep preset', budIds: [state.buds[0].id], weapon: null, armor: null }]
  return state
}

const capturePanel = (page: Page) => page.getByRole('region', { name: 'Automatic capture', exact: true })
const previewPanel = (page: Page) => page.getByRole('region', { name: 'Capture rule preview', exact: true })
async function openPreview(page: Page, speciesId: string) {
  await capturePanel(page).getByText('Preview capture rules', { exact: true }).click()
  const preview = previewPanel(page)
  await preview.getByRole('combobox', { name: 'Preview species', exact: true }).selectOption(speciesId)
  return preview
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state
}

async function post(page: Page, command: GameCommand | WorldCommand) {
  const reply = await page.request.post('/api/command', { headers: { Origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), command } })
  expect(reply.ok(), await reply.text()).toBe(true)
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
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
async function screenshotPreview(page: Page, path: string) {
  // Let transient notices expire normally rather than racing their six-second dismissal lifecycle.
  await expect(page.getByRole('status', { name: 'Journal notifications' }).locator('.journal-toast')).toHaveCount(0, { timeout: 12_000 })
  const preview = previewPanel(page)
  await preview.scrollIntoViewIfNeeded()
  await preview.screenshot({ path })
}
function expectOnlyFilters(actual: PlayerView, original: GameState, filters = original.captureFilters) {
  expect(actual).toEqual({ ...publicState(advance(original, actual.lastAt).state), captureFilters: filters })
}

test('edits, reorders and discards a preview during real production without commands, then separately saves and reloads exact rules', async ({ page }, info) => {
  const original = await seed(page, (username, at) => {
    const value = fixture(username, at)
    delete value.inventory['prism-kit']
    value.captureFilters = [{ condition: 'species', value: 'pebbleback', itemId: 'skip' }, anyKit]
    return applyCommand(value, { type: 'startActivity', order: { kind: 'gather', nodeId: 'earth-scrap', count: 100 } }, at).state
  })
  const sent = requests(page), capture = capturePanel(page)
  let preview = await openPreview(page, 'pebbleback')
  await expect(preview).toContainText('Evaluating saved rules.')
  await expect(preview).toContainText('First match: Rule 1 · Species: Pebbleback')
  await expect(preview).toContainText('Action: Skip capture')
  await expect(preview).toContainText('The first matching rule skips capture. No device would be used.')
  await expect(preview).not.toContainText('Chance per attempt')

  await capture.getByRole('combobox', { name: 'Action', exact: true }).nth(0).selectOption('prism-kit')
  await expect(preview).toContainText('Evaluating unsaved rules.')
  await expect(preview).toContainText('The first matching device is out of stock. Later rules are not tried.')
  await expect(preview).toContainText('Selected device in inventory: 0')
  await expect(preview).toContainText('Chance per attempt with current stats: 98%')
  await capture.getByRole('button', { name: 'Move rule 2 up', exact: true }).click()
  await expect(preview).toContainText('First match: Rule 1 · All encounters')
  await expect(preview).toContainText('Action: Capture Kit')
  await expect(preview).toContainText('Eligible for one capture attempt after a victory.')
  await expect(preview).toContainText('Chance per attempt with current stats: 88%')
  await preview.getByRole('combobox', { name: 'Preview species', exact: true }).selectOption('roothalo')
  await expect(preview).toContainText('Chance per attempt with current stats: 40%')
  await expect(preview).toContainText('Choosing a species here does not select a patrol encounter.')
  await expect(preview).toContainText('Actual chance is checked after victory-time skill XP')
  await expect.poll(async () => (await state(page)).stats.gathered, { timeout: 10_000, intervals: [250] }).toBeGreaterThan(original.stats.gathered)
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(preview.getByRole('combobox', { name: 'Preview species', exact: true })).toHaveValue('roothalo')
  await expect(capture.getByRole('combobox', { name: 'Match', exact: true }).nth(0)).toHaveValue('any')
  await expect(capture.getByRole('combobox', { name: 'Action', exact: true }).nth(1)).toHaveValue('prism-kit')
  await noOverflow(page)
  await screenshotPreview(page, info.outputPath('capture-unsaved-reordered-preview.png'))
  expect(sent).toEqual([])
  expectOnlyFilters(await state(page), original)

  await capture.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(preview).toContainText('Evaluating saved rules.')
  await expect(preview.getByRole('combobox', { name: 'Preview species', exact: true })).toHaveValue('roothalo')
  await expect(preview).toContainText('First match: Rule 2 · All encounters')
  await expect(capture.getByRole('combobox', { name: 'Action', exact: true }).nth(0)).toHaveValue('skip')
  expect(sent).toEqual([])
  expectOnlyFilters(await state(page), original)

  await capture.getByRole('combobox', { name: 'Match', exact: true }).nth(0).selectOption('rarity')
  await capture.getByRole('combobox', { name: 'Value', exact: true }).nth(0).selectOption('Rare')
  await capture.getByRole('combobox', { name: 'Action', exact: true }).nth(0).selectOption('tide-kit')
  await expect(preview).toContainText('First match: Rule 1 · Rarity: Rare')
  await expect(preview).toContainText('Chance per attempt with current stats: 80%')
  const filters: CaptureFilter[] = [{ condition: 'rarity', value: 'Rare', itemId: 'tide-kit' }, anyKit]
  const saving = response(page)
  await capture.getByRole('button', { name: 'Save capture rules', exact: true }).click()
  const reply = await saving
  expect(reply.status()).toBe(200)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'setCaptureFilters', filters }])
  expectOnlyFilters((await reply.json()).state as PlayerView, original, filters)
  await expect(preview).toContainText('Evaluating saved rules.')
  await expect(capture.getByRole('button', { name: 'Save capture rules', exact: true })).toHaveCount(0)
  await page.reload()
  preview = await openPreview(page, 'roothalo')
  await expect(preview).toContainText('Evaluating saved rules.')
  await expect(preview).toContainText('First match: Rule 1 · Rarity: Rare')
  await expect(preview).toContainText('Action: Tide Capture Kit')
  await expect(preview).toContainText('Selected device in inventory: 2')
  await expect(preview).toContainText('Chance per attempt with current stats: 80%')
  expectOnlyFilters(await state(page), original, filters)
  await noOverflow(page)
  await screenshotPreview(page, info.outputPath('capture-saved-preview.png'))
})

test('distinguishes ownership from permanent discovery through an actual release and previews a no-match draft without saving', async ({ page }, info) => {
  const original = await seed(page, (username, at) => {
    const value = fixture(username, at)
    value.captureFilters = [{ condition: 'undiscovered', itemId: 'capture-kit' }, { condition: 'new', itemId: 'prism-kit' }, { condition: 'any', itemId: 'skip' }]
    return value
  })
  const sent = requests(page), capture = capturePanel(page), preview = await openPreview(page, 'pebbleback')
  await expect(preview).toContainText('First match: Rule 3 · All encounters')
  await expect(preview).toContainText('Action: Skip capture')
  // A real authenticated second-client release supplies the state change; inspection sends no command.
  const released = await post(page, { type: 'releaseBud', budId: original.buds[0].id, confirm: true })
  await expect(preview).toContainText('First match: Rule 2 · Not currently owned')
  await expect(preview.getByRole('combobox', { name: 'Preview species', exact: true })).toHaveValue('pebbleback')
  await expect(preview).toContainText('Action: Prism Capture Kit')
  await expect(preview).toContainText('Chance per attempt with current stats: 98%')
  expect(released.speciesLog.pebbleback).toEqual(original.speciesLog.pebbleback)
  await preview.getByRole('combobox', { name: 'Preview species', exact: true }).selectOption('whispermoth')
  await expect(preview).toContainText('First match: Rule 1 · Never discovered')
  await expect(preview).toContainText('Chance per attempt with current stats: 82%')
  await preview.getByRole('combobox', { name: 'Preview species', exact: true }).selectOption('spriglet')
  await capture.getByRole('button', { name: 'Remove rule 3', exact: true }).click()
  await expect(preview).toContainText('Evaluating unsaved rules.')
  await expect(preview).toContainText('No rule matches this species. Capture would be skipped.')
  await expect(preview).not.toContainText('First match:')
  await expect(preview).not.toContainText('Selected device in inventory:')
  await expect(preview).not.toContainText('Chance per attempt')
  await noOverflow(page)
  await screenshotPreview(page, info.outputPath('capture-no-match-preview.png'))
  await capture.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(preview).toContainText('First match: Rule 3 · All encounters')
  expect(sent).toEqual([])
  const after = await state(page)
  expect({ ...after, lastAt: released.lastAt }).toEqual(released)
})

test('counts a real listed Bud reservation, shows full before missing stock, and never substitutes a stocked later rule', async ({ page }, info) => {
  const original = await seed(page, (username, at) => {
    const value = fixture(username, at)
    while (value.buds.length < 100) addBud(value, 'pebbleback', genes)
    value.inventory = { 'prism-kit': 5 }
    value.captureFilters = [anyKit, { condition: 'any', itemId: 'prism-kit' }]
    return value
  })
  const sent = requests(page), capture = capturePanel(page), preview = await openPreview(page, 'pebbleback')
  await expect(preview).toContainText('Your collection is full. No capture attempt would be made.')
  // Listing keeps its return space reserved: 99 owned Buds plus one real escrow reservation still fills 100 slots.
  const listed = await post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: original.buds[0].id }, quantity: 1, unitPrice: 10 })
  expect(listed.buds).toHaveLength(99)
  expect(Object.values(listed.storageReservations)).toEqual([{ kind: 'bud' }])
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(preview).toContainText('Collection spaces: 100/100')
  await expect(preview).toContainText('Your collection is full. No capture attempt would be made.')
  await expect(preview).toContainText('Selected device in inventory: 0')
  await expect(preview).toContainText('First match: Rule 1 · All encounters')
  await expect(preview).toContainText('Action: Capture Kit')
  await expect(preview).not.toContainText('Later rules are not tried.')
  await noOverflow(page)
  await screenshotPreview(page, info.outputPath('capture-full-with-market-reservation.png'))

  const freed = await post(page, { type: 'releaseBud', budId: original.buds[1].id, confirm: true })
  await expect(preview).toContainText('Collection spaces: 99/100')
  await expect(preview).toContainText('The first matching device is out of stock. Later rules are not tried.')
  await expect(preview).toContainText('Chance per attempt with current stats: 88%')
  await capture.getByRole('combobox', { name: 'Action', exact: true }).nth(0).selectOption('prism-kit')
  await expect(preview).toContainText('Evaluating unsaved rules.')
  await expect(preview).toContainText('Eligible for one capture attempt after a victory.')
  await expect(preview).toContainText('Selected device in inventory: 5')
  await expect(preview).toContainText('Chance per attempt with current stats: 98%')
  await capture.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(preview).toContainText('The first matching device is out of stock. Later rules are not tried.')
  expect(sent).toEqual([])
  const after = await state(page)
  expect({ ...after, lastAt: freed.lastAt }).toEqual(freed)
  await noOverflow(page)
})
