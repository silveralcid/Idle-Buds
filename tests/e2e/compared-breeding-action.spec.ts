import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { WorldCommand, WorldView } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { addEgg } from '../../src/game/breeding.ts'
import { MAX_EGGS } from '../../src/game/limits.ts'
import type { Bud, GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
const primary = 'breed-primary'
const mateA = 'breed-mate-a'
const mateB = 'breed-mate-b'
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state

async function database<T>(work: (pool: Pool) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { return await work(pool) } finally { await pool.end() }
}
async function register(page: Page) {
  const username = `breed_action_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Compared breeding acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function bud(id: string, speciesId: string, sex: Bud['sex'], iv: number, trait: Bud['trait'] = 'Keen'): Bud {
  return { id, speciesId, sex, ivs: { attack: iv, health: iv, gather: iv, craft: iv }, trait, xp: 0, bond: 0, protected: false }
}
function fixture(username: string, full = false) {
  const at = Date.now() - 5_000
  let value = progressedFixture(username, at)
  value.buds = [
    { ...bud(primary, 'pebbleback', 'Female', 2, 'Stalwart'), protected: true },
    bud(mateA, 'spriglet', 'Male', 8, 'Diligent'),
    bud(mateB, 'spriglet', 'Male', 8, 'Diligent'),
    bud('breed-same-sex', 'coilbit', 'Female', 4),
    bud('breed-prism', 'shardram', 'Male', 6),
    bud('breed-worker', 'coilbit', 'Male', 5),
    bud('breed-guard', 'tinwhisker', 'Male', 6),
    bud('breed-orb', 'beaconorb', 'Asexual', 5),
    bud('breed-root', 'roothalo', 'Asexual', 7),
  ]
  value.formation = ['breed-guard']
  value.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  value.inventory = { scrap: 60, fiber: 20, 'brood-tonic': 2 }
  value.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }]
  value.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: 'tender', orders: [{ kind: 'gather', nodeId: 'glass-quartz', count: 2 }] }] }]
  value.presets = [{ name: 'Keep formation', budIds: ['breed-guard'], weapon: null, armor: null }]
  value = run(value, { type: 'startActivity', workerId: 'breed-worker', order: { kind: 'gather', nodeId: 'earth-fiber', count: 4 } })
  value = run(value, { type: 'queueActivity', workerId: 'breed-worker', order: { kind: 'gather', nodeId: 'earth-fiber', count: 2 } })
  value = run(value, { type: 'pauseActivity', workerId: 'breed-worker' })
  value = run(value, { type: 'startActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 6 } })
  value = run(value, { type: 'queueActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } })
  value = run(value, { type: 'pauseActivity', workerId: 'tender' }, at + 1_000)
  if (full) {
    value.equipment = Array.from({ length: inventoryCapacity(value) - 3 }, (_, index) => ({ id: `breed-full-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
    value.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  }
  return value
}
async function load(page: Page, username: string, value: GameState) {
  await database(pool => pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]))
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#buds' })
  await expect(page.getByRole('heading', { name: 'Collection', level: 1 })).toBeVisible()
}
async function rawState(username: string): Promise<GameState> {
  return database(async pool => (await pool.query('SELECT state FROM players WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])).rows[0].state)
}
async function defense(username: string) {
  return database(async pool => (await pool.query('SELECT * FROM pvp_defenses WHERE account_id=(SELECT id FROM accounts WHERE username=$1)', [username])).rows)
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
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Compare Buds', exact: true })
const action = (page: Page) => dialog(page).getByRole('region', { name: 'Breed compared pair', exact: true })
async function openPair(page: Page, first: string, second: string) {
  if (await dialog(page).isVisible()) await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  const clear = page.getByRole('button', { name: 'Clear', exact: true })
  if (await clear.isVisible()) await clear.click()
  for (const id of [first, second]) await page.getByRole('article', { name: new RegExp(` ${id}$`) }).getByRole('button', { name: 'Compare', exact: true }).click()
  if (!await dialog(page).isVisible()) await page.getByRole('button', { name: 'Compare Buds', exact: true }).click()
  await expect(action(page)).toBeVisible()
  return action(page)
}
async function start(page: Page, status = 200) {
  const pending = response(page)
  await action(page).getByRole('button', { name: 'Begin breeding this pair', exact: true }).click()
  const reply = await pending, body = await reply.json()
  expect(reply.status(), body.message).toBe(status)
  return body as { state: PlayerView; message?: string }
}
function onlyBreeding(actual: PlayerView, before: GameState, breeding: PlayerView['breeding'], tonic: number) {
  const reconciled = publicState(advance(before, actual.lastAt).state)
  const inventory = { ...reconciled.inventory }
  if (tonic) inventory['brood-tonic'] = tonic
  else delete inventory['brood-tonic']
  expect(actual).toEqual({ ...reconciled, inventory, breeding })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}
async function screenshot(page: Page, region: Locator, path: string) {
  await expect(page.getByRole('status', { name: 'Journal notifications' }).locator('.journal-toast')).toHaveCount(0, { timeout: 12_000 })
  await region.getByRole('button', { name: 'Begin breeding this pair', exact: true }).evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  await page.screenshot({ path })
}

test('inspects and cancels without commands, then breeds the exact plain pair with A as primary and keeps unrelated progress on reload', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  let region = await openPair(page, primary, mateB)
  await expect(region).toContainText(`A · Pebbleback (${primary}) is the primary parent. B · Spriglet (${mateB}) is the partner.`)
  await expect(region).toContainText('Offspring species · Pebbleback')
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).not.toBeChecked()
  await expect(dialog(page)).toContainText('Gather IV: 40 % 2 (A) · 40 % 8 (B) · 20 % random 0–10')
  await dialog(page).getByRole('combobox', { name: 'Production skill', exact: true }).selectOption('Farming')
  await region.getByRole('checkbox', { name: /Use one Brood Tonic/ }).check()
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).toBeChecked()
  await expect(dialog(page).getByRole('combobox', { name: 'Production skill', exact: true })).toHaveValue('Farming')
  await noOverflow(page)
  await screenshot(page, region, info.outputPath('compared-breeding-reviewed-pair.png'))
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  expect(sent).toEqual([])
  const inspected = await state(page)
  expect(inspected).toEqual(publicState(advance(original, inspected.lastAt).state))

  region = await openPair(page, primary, mateB)
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).not.toBeChecked()
  const started = (await start(page)).state
  const expected = { primaryId: primary, secondaryId: mateB, speciesId: 'pebbleback', enhanced: false, readyAt: started.lastAt + 90_000 }
  onlyBreeding(started, original, expected, 2)
  expect(started.buds.find(entry => entry.id === primary)?.protected).toBe(true)
  expect(started.activities.tender).toMatchObject({ status: 'paused', remainingMs: 3_000, nextAt: null })
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'breed', primaryId: primary, secondaryId: mateB, enhanced: false }])
  await expect(dialog(page)).toHaveCount(0)
  await page.reload()
  onlyBreeding(await state(page), original, expected, 2)
  await page.evaluate(() => { window.location.hash = '#nursery' })
  await expect(page.getByText('Pebbleback × Spriglet', { exact: true })).toBeVisible()
  await noOverflow(page)
})

test('enhances the explicitly reversed pair in full storage while preserving pending rewards and published defense, leaving Nursery comparison read-only', async ({ page }, info) => {
  const username = await register(page), original = fixture(username, true)
  await load(page, username, original)
  await post(page, { type: 'pvp.publish' })
  const before = await rawState(username), published = await defense(username), sent = requests(page)
  expect(published).toHaveLength(1)
  const region = await openPair(page, mateB, primary)
  await expect(region).toContainText(`A · Spriglet (${mateB}) is the primary parent. B · Pebbleback (${primary}) is the partner.`)
  await expect(region).toContainText('Offspring species · Spriglet')
  await region.getByRole('checkbox', { name: /Use one Brood Tonic/ }).check()
  await expect(region).toContainText('Consumes 1 Brood Tonic when breeding begins.')
  expect(sent).toEqual([])
  await noOverflow(page)
  await screenshot(page, region, info.outputPath('compared-breeding-enhanced-reversed.png'))
  const started = (await start(page)).state
  const expected = { primaryId: mateB, secondaryId: primary, speciesId: 'spriglet', enhanced: true, readyAt: started.lastAt + 90_000 }
  onlyBreeding(started, before, expected, 1)
  expect(started.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } })
  expect(started.buds).toEqual(original.buds)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'breed', primaryId: mateB, secondaryId: primary, enhanced: true }])
  await page.reload()
  onlyBreeding(await state(page), before, expected, 1)
  expect(await defense(username)).toEqual(published)

  await page.evaluate(() => { window.location.hash = '#nursery' })
  await page.getByRole('combobox', { name: 'Primary parent', exact: true }).selectOption(primary)
  await page.getByRole('region', { name: 'Breeding partner planner', exact: true }).getByRole('article', { name: `Spriglet partner ${mateA}`, exact: true }).getByRole('button', { name: 'Compare with primary', exact: true }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('region', { name: 'Breed compared pair', exact: true })).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: 'Begin breeding this pair', exact: true })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: /Use one Brood Tonic/ })).not.toBeChecked()
  expect(sent).toHaveLength(1)
  await noOverflow(page)
})

test('keeps incompatible, working, formation, already-breeding and full-incubator pairs inspectable without issuing an action', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  for (const [partner, reason] of [
    ['breed-same-sex', 'This breeding group requires a male and female.'],
    ['breed-prism', 'These species are in different breeding groups.'],
    ['breed-worker', 'Remove both Buds from work and formation first.'],
    ['breed-guard', 'Remove both Buds from work and formation first.'],
  ]) {
    const region = await openPair(page, primary, partner)
    await expect(region).toContainText(reason)
    await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
    await noOverflow(page)
  }
  let region = await openPair(page, primary, mateB)
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeEnabled()
  await post(page, { type: 'breed', primaryId: 'breed-orb', secondaryId: 'breed-root', enhanced: false })
  await expect(region).toContainText('Breeding is already in progress.')
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  expect(sent).toEqual([])
  expect((await state(page)).breeding).toMatchObject({ primaryId: 'breed-orb', secondaryId: 'breed-root', speciesId: 'beaconorb', enhanced: false })

  // An independent persisted capacity fixture exercises the other canonical blocker.
  const full = fixture(username)
  for (let index = 0; index < MAX_EGGS; index += 1) addEgg(full, 'pebbleback', { ivs: { attack: 2, health: 2, gather: 2, craft: 2 }, trait: 'Stalwart', sex: 'Female' }, full.lastAt, 'bred')
  await load(page, username, full)
  region = await openPair(page, primary, mateB)
  await expect(region).toContainText('Your egg storage is full.')
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after).toEqual(publicState(advance(full, after.lastAt).state))
  await noOverflow(page)
})

test('keeps requested enhancement explicit when tonic stock changes and rejects a true post-click shortage without falling back to plain breeding', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  original.inventory['brood-tonic'] = 1
  await load(page, username, original)
  const sent = requests(page)
  let region = await openPair(page, primary, mateB)
  const tonic = region.getByRole('checkbox', { name: /Use one Brood Tonic/ })
  await tonic.check()
  const sell = { type: 'market.list', asset: { kind: 'item', itemId: 'brood-tonic' }, quantity: 1, unitPrice: 100 } as const
  await post(page, sell)
  await expect(region).toContainText('A Brood Tonic is required to enhance breeding.')
  await expect(tonic).toBeChecked()
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  expect((await state(page)).breeding).toBeNull()
  expect(sent).toEqual([])
  await screenshot(page, region, info.outputPath('compared-breeding-tonic-shortage.png'))
  const world = await (await page.request.get('/api/world')).json() as WorldView
  const listing = world.listings.find(entry => entry.owner === username && entry.asset.kind === 'item' && entry.asset.itemId === 'brood-tonic')
  expect(listing).toBeDefined()
  await post(page, { type: 'market.cancel', listingId: listing!.id })
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeEnabled()
  await expect(tonic).toBeChecked()
  let escrowed: GameState | undefined
  await page.route('**/api/command', async route => {
    await post(page, sell)
    escrowed = await rawState(username)
    await route.continue()
  }, { times: 1 })
  const rejected = await start(page, 409)
  expect(rejected.message).toBe('A Brood Tonic is required to enhance breeding.')
  expect(rejected.state.breeding).toBeNull()
  expect(rejected.state.inventory['brood-tonic']).toBeUndefined()
  expect(rejected.state).toEqual(publicState(advance(escrowed!, rejected.state.lastAt).state))
  await expect(dialog(page).getByRole('alert')).toContainText('Breeding was not confirmed.')
  await expect(tonic).toBeChecked()
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'breed', primaryId: primary, secondaryId: mateB, enhanced: true }])
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  region = await openPair(page, primary, mateB)
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).not.toBeChecked()
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeEnabled()
  await noOverflow(page)
})

test('never substitutes a similar parent after ownership loss, including a market listing racing the clicked action', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  await openPair(page, primary, mateB)
  const list = (id: string) => post(page, { type: 'market.list', asset: { kind: 'bud', instanceId: id }, quantity: 1, unitPrice: 100 })
  await list(mateB)
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('article', { name: `Spriglet ${mateB}`, exact: true })).toHaveCount(0)
  await expect(page.getByRole('article', { name: `Spriglet ${mateA}`, exact: true })).toBeVisible()
  expect((await state(page)).breeding).toBeNull()
  expect(sent).toEqual([])
  const region = await openPair(page, primary, mateA)
  await region.getByRole('checkbox', { name: /Use one Brood Tonic/ }).check()
  let escrowed: GameState | undefined
  await page.route('**/api/command', async route => {
    await list(mateA)
    escrowed = await rawState(username)
    await route.continue()
  }, { times: 1 })
  const rejected = await start(page, 409)
  expect(rejected.message).toBe('Choose two different owned Buds.')
  expect(rejected.state).toEqual(publicState(advance(escrowed!, rejected.state.lastAt).state))
  expect(rejected.state.inventory['brood-tonic']).toBe(2)
  expect(rejected.state.breeding).toBeNull()
  expect(rejected.state.buds.some(entry => entry.id === mateA || entry.id === mateB)).toBe(false)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'breed', primaryId: primary, secondaryId: mateA, enhanced: true }])
  await expect(dialog(page)).toHaveCount(0)
  await noOverflow(page)
})

test('recovers a committed enhanced action by its original ID after another local pair is inspected, consuming only one tonic', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  let region = await openPair(page, primary, mateB)
  await region.getByRole('checkbox', { name: /Use one Brood Tonic/ }).check()
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    await route.abort('failed')
  }, { times: 1 })
  await region.getByRole('button', { name: 'Begin breeding this pair', exact: true }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('Breeding was not confirmed.')
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).toBeChecked()
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  await screenshot(page, region, info.outputPath('compared-breeding-unconfirmed.png'))
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  const retry = page.getByRole('button', { name: 'Retry action', exact: true })
  await expect(retry).toBeVisible()
  region = await openPair(page, mateA, primary)
  await expect(region).toContainText(`A · Spriglet (${mateA}) is the primary parent.`)
  await expect(region.getByRole('button', { name: 'Begin breeding this pair', exact: true })).toBeDisabled()
  await expect(region.getByRole('checkbox', { name: /Use one Brood Tonic/ })).not.toBeChecked()
  await dialog(page).getByRole('button', { name: 'Close', exact: true }).click()
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toEqual({ type: 'breed', primaryId: primary, secondaryId: mateB, enhanced: true })
  const expected = { primaryId: primary, secondaryId: mateB, speciesId: 'pebbleback', enhanced: true, readyAt: committed!.lastAt + 90_000 }
  onlyBreeding(await state(page), original, expected, 1)
  const retrying = response(page)
  await retry.click()
  const recovered = await retrying
  expect(recovered.status()).toBe(200)
  expect((await recovered.json()).state).toEqual(committed)
  await expect(retry).toHaveCount(0)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  const receipts = await database(pool => pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1) AND command_id=$2', [username, sent[0].id]))
  expect(receipts.rows).toEqual([{ n: 1 }])
  await page.reload()
  onlyBreeding(await state(page), original, expected, 1)
  await noOverflow(page)
})
