import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { WorldCommand } from '../../server/world-types.ts'
import { advance, applyCommand, inventoryCapacity, inventorySlotsUsed, publicState, xpForLevel } from '../../src/game/index.ts'
import type { GameCommand, GameState, GearSlot, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function database<T>(work: (pool: Pool) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { return await work(pool) } finally { await pool.end() }
}

async function register(page: Page) {
  const username = `compare_apply_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Compared equipment acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(username: string, { full = false, production = true } = {}) {
  const at = Date.now() - 2_000
  let value = progressedFixture(username, at)
  value.inventory = { scrap: 60, fiber: 40 }
  value.captureFilters = [{ condition: 'any', itemId: 'skip' }]
  value.xp.Melee = 0
  value.xp.Ranged = xpForLevel(12, 'tender')
  value.xp.Vitality = xpForLevel(10, 'tender')
  value.equipment = [
    { id: 'apply-original-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'apply-similar-a', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Artisan' },
    { id: 'apply-similar-b', definitionId: 'bolt-slinger', slot: 'weapon', bonus: 3, technique: 'Guard', maker: 'Artisan' },
    { id: 'apply-original-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3, technique: 'Guard' },
    { id: 'apply-support', definitionId: 'prism-vest', slot: 'armor', bonus: 4, technique: 'Mend' },
    { id: 'apply-locked', definitionId: 'basalt-maul', slot: 'weapon', bonus: 7, technique: 'Guard' },
  ]
  value.loadout = { weapon: 'apply-original-blade', armor: 'apply-original-vest' }
  value.presets = [{ name: 'Keep formation', budIds: [...value.formation], weapon: 'apply-original-blade', armor: 'apply-original-vest' }]
  value.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }]
  value.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: value.buds[1].id, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] }] }]
  value.productionReserves = { fiber: 2 }
  if (production) {
    value = applyCommand(value, { type: 'startActivity', workerId: value.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 4 } }, at).state
    value = applyCommand(value, { type: 'startActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 3 } }, at).state
    value = applyCommand(value, { type: 'queueActivity', workerId: 'tender', order: { kind: 'gather', nodeId: 'earth-scrap', count: 2 } }, at).state
    for (const workerId of [value.buds[1].id, 'tender']) value = applyCommand(value, { type: 'pauseActivity', workerId }, at + 1_000).state
  }
  if (full) {
    while (inventorySlotsUsed(value) < inventoryCapacity(value)) {
      value.equipment.push({ id: `apply-storage-${value.equipment.length}`, definitionId: 'scrap-blade', slot: 'weapon', bonus: 1 })
    }
    value.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  }
  return value
}

async function load(page: Page, username: string, value: GameState) {
  await database(pool => pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]))
  await page.reload()
  await page.evaluate(() => { window.location.hash = '#formation' })
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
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
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

async function preview(page: Page, slot: GearSlot, id: string | null) {
  const region = page.getByLabel(`${slot === 'weapon' ? 'Weapon' : 'Armor'} comparison`, { exact: true })
  if (await region.getAttribute('open') === null) await region.locator('summary').click()
  await region.getByRole('combobox', { name: `Preview ${slot}`, exact: true }).selectOption(id === null ? 'none' : `gear:${id}`)
  return region
}

async function apply(page: Page, region: Locator, name: string) {
  const applying = response(page)
  await region.getByRole('button', { name, exact: true }).click()
  const reply = await applying
  expect(reply.status(), await reply.text()).toBe(200)
  return (await reply.json()).state as PlayerView
}

function onlyLoadout(actual: PlayerView, previous: GameState, loadout: PlayerView['loadout']) {
  // Reconcile ordinary time only. Expected equipment changes are literal, never derived by equip.
  expect(actual).toEqual({ ...publicState(advance(previous, actual.lastAt).state), loadout })
}

async function screenshot(page: Page, region: Locator, path: string) {
  await expect(page.getByRole('status', { name: 'Journal notifications' }).locator('.journal-toast')).toHaveCount(0, { timeout: 12_000 })
  const bounds = await region.boundingBox(), viewport = page.viewportSize()
  if (bounds && viewport && bounds.height > viewport.height) {
    // Keep the real fixed header outside the action and eligibility explanation on narrow screens.
    await region.getByRole('button', { name: /^(Equip compared|Unequip) / }).evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
    await page.screenshot({ path })
    return
  }
  await region.scrollIntoViewIfNeeded()
  await region.screenshot({ path })
}

test('applies the exact compared weapon and armor, explicitly unequips, and preserves saved intent, paused production and published defense', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  await post(page, { type: 'pvp.publish' })
  const published = await defense(username), before = await rawState(username), sent = requests(page)
  expect(published).toHaveLength(1)
  let weapon = await preview(page, 'weapon', 'apply-similar-b')
  await expect(weapon.getByRole('option', { name: /apply-similar-a/ })).toHaveCount(1)
  await expect(weapon.getByRole('option', { name: /apply-similar-b/ })).toHaveCount(1)
  await expect(weapon.locator('p').filter({ hasText: /^Preview:/ })).toContainText('apply-similar-b')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeEnabled()
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(weapon.getByRole('combobox', { name: 'Preview weapon', exact: true })).toHaveValue('gear:apply-similar-b')
  await noOverflow(page)
  await screenshot(page, weapon, info.outputPath('compared-exact-instance.png'))
  await weapon.getByRole('combobox', { name: 'Preview weapon', exact: true }).selectOption('')
  await weapon.locator('summary').click()
  expect(sent).toEqual([])
  onlyLoadout(await state(page), before, before.loadout)

  weapon = await preview(page, 'weapon', 'apply-similar-b')
  const equippedWeapon = await apply(page, weapon, 'Equip compared weapon')
  onlyLoadout(equippedWeapon, before, { weapon: 'apply-similar-b', armor: 'apply-original-vest' })
  await expect(weapon).toContainText('This is already equipped.')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  const armor = await preview(page, 'armor', 'apply-support')
  const equippedArmor = await apply(page, armor, 'Equip compared armor')
  onlyLoadout(equippedArmor, before, { weapon: 'apply-similar-b', armor: 'apply-support' })
  weapon = await preview(page, 'weapon', null)
  const unequipped = await apply(page, weapon, 'Unequip weapon')
  onlyLoadout(unequipped, before, { armor: 'apply-support' })
  await expect(weapon.getByRole('button', { name: 'Unequip weapon', exact: true })).toBeDisabled()
  expect(sent.map(entry => entry.command)).toEqual([
    { type: 'equip', slot: 'weapon', gearId: 'apply-similar-b' },
    { type: 'equip', slot: 'armor', gearId: 'apply-support' },
    { type: 'equip', slot: 'weapon', gearId: null },
  ])
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Weapon', exact: true })).toHaveValue('')
  await expect(page.getByRole('combobox', { name: 'Armor', exact: true })).toHaveValue('apply-support')
  onlyLoadout(await state(page), before, { armor: 'apply-support' })
  expect(await defense(username)).toEqual(published)
  await noOverflow(page)
})

test('allows exact same-slot swaps in full storage while blocking unequip and retaining awarded pending output', async ({ page }, info) => {
  const username = await register(page), original = fixture(username, { full: true })
  await load(page, username, original)
  const before = await rawState(username), sent = requests(page)
  expect(inventorySlotsUsed(before)).toBe(inventoryCapacity(before))
  let weapon = await preview(page, 'weapon', 'apply-similar-b')
  const swappedWeapon = await apply(page, weapon, 'Equip compared weapon')
  onlyLoadout(swappedWeapon, before, { weapon: 'apply-similar-b', armor: 'apply-original-vest' })
  weapon = await preview(page, 'weapon', null)
  await expect(weapon).toContainText('Free an inventory slot before unequipping.')
  await expect(weapon.getByRole('button', { name: 'Unequip weapon', exact: true })).toBeDisabled()
  let armor = await preview(page, 'armor', 'apply-support')
  const swappedArmor = await apply(page, armor, 'Equip compared armor')
  onlyLoadout(swappedArmor, before, { weapon: 'apply-similar-b', armor: 'apply-support' })
  armor = await preview(page, 'armor', null)
  await expect(armor.getByRole('button', { name: 'Unequip armor', exact: true })).toBeDisabled()
  await expect(armor).toContainText('Free an inventory slot before unequipping.')
  const after = await state(page)
  onlyLoadout(after, before, { weapon: 'apply-similar-b', armor: 'apply-support' })
  expect(after.pendingRewards).toEqual({ tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } })
  expect(inventorySlotsUsed(after)).toBe(inventoryCapacity(after))
  expect(sent.map(entry => entry.command)).toEqual([
    { type: 'equip', slot: 'weapon', gearId: 'apply-similar-b' },
    { type: 'equip', slot: 'armor', gearId: 'apply-support' },
  ])
  await noOverflow(page)
  await screenshot(page, armor, info.outputPath('compared-full-storage.png'))
})

test('keeps locked gear and assigned patrols inspectable but blocks changes and rejects a new patrol racing the click', async ({ page }) => {
  const username = await register(page), original = fixture(username, { production: false })
  await load(page, username, original)
  const sent = requests(page)
  let weapon = await preview(page, 'weapon', 'apply-locked')
  await expect(weapon).toContainText('Melee Lv 22 · Current Lv 1 · Not met')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  weapon = await preview(page, 'weapon', 'apply-similar-b')
  await post(page, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
  await expect(weapon).toContainText('Stop the current battle order before changing your formation or gear.')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  const paused = await post(page, { type: 'pauseActivity', workerId: 'tender' })
  expect(paused.activities.tender.status).toBe('paused')
  weapon = await preview(page, 'weapon', null)
  await expect(weapon.getByRole('button', { name: 'Unequip weapon', exact: true })).toBeDisabled()
  await expect(weapon).toContainText('Stop the current battle order before changing your formation or gear.')
  expect(sent).toEqual([])
  await post(page, { type: 'stopActivity', workerId: 'tender' })
  weapon = await preview(page, 'weapon', 'apply-similar-b')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeEnabled()
  let raced: GameState | undefined
  await page.route('**/api/command', async route => {
    await post(page, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } })
    await post(page, { type: 'pauseActivity', workerId: 'tender' })
    raced = await rawState(username)
    await route.continue()
  }, { times: 1 })
  const applying = response(page)
  await weapon.getByRole('button', { name: 'Equip compared weapon', exact: true }).click()
  const rejected = await applying
  expect(rejected.status()).toBe(409)
  expect((await rejected.json()).message).toBe('Stop the current battle order before changing your formation or gear.')
  expect(raced).toBeDefined()
  onlyLoadout(await state(page), raced!, raced!.loadout)
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'equip', slot: 'weapon', gearId: 'apply-similar-b' }])
  await noOverflow(page)
})

test('never substitutes a similar owned roll when the selected instance leaves ownership, including a server race', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const sent = requests(page)
  let weapon = await preview(page, 'weapon', 'apply-similar-b')
  await post(page, { type: 'market.list', asset: { kind: 'gear', instanceId: 'apply-similar-b' }, quantity: 1, unitPrice: 30 })
  await expect(weapon).toContainText('That equipment is no longer owned or does not fit this slot. Choose another item.')
  await expect(weapon.getByRole('combobox', { name: 'Preview weapon', exact: true })).toHaveValue('')
  await expect(weapon.getByRole('option', { name: /apply-similar-b/ })).toHaveCount(0)
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toHaveCount(0)
  expect((await state(page)).loadout).toEqual(original.loadout)
  expect(sent).toEqual([])

  // A new explicit choice is required. The authoritative command still rejects ownership lost after its click.
  weapon = await preview(page, 'weapon', 'apply-similar-a')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeEnabled()
  let escrowed: GameState | undefined
  await page.route('**/api/command', async route => {
    await post(page, { type: 'market.list', asset: { kind: 'gear', instanceId: 'apply-similar-a' }, quantity: 1, unitPrice: 30 })
    escrowed = await rawState(username)
    await route.continue()
  }, { times: 1 })
  const applying = response(page)
  await weapon.getByRole('button', { name: 'Equip compared weapon', exact: true }).click()
  const rejected = await applying
  expect(rejected.status()).toBe(409)
  expect((await rejected.json()).message).toBe('This gear is unavailable for the selected slot.')
  await expect(weapon).toContainText('That equipment is no longer owned')
  await expect(weapon.getByRole('combobox', { name: 'Preview weapon', exact: true })).toHaveValue('')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toHaveCount(0)
  expect(escrowed).toBeDefined()
  onlyLoadout(await state(page), escrowed!, original.loadout)
  expect((await state(page)).equipment).toEqual(original.equipment.filter(gear => !['apply-similar-a', 'apply-similar-b'].includes(gear.id)))
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'equip', slot: 'weapon', gearId: 'apply-similar-a' }])
  weapon = await preview(page, 'weapon', 'apply-original-blade')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  await noOverflow(page)
})

test('recovers a committed lost response with the same request ID and exact original instance after a different local preview', async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original)
  const before = await rawState(username), sent = requests(page)
  let weapon = await preview(page, 'weapon', 'apply-similar-b')
  let committed: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    await route.abort('failed')
  }, { times: 1 })
  await weapon.getByRole('button', { name: 'Equip compared weapon', exact: true }).click()
  const retry = page.getByRole('button', { name: 'Retry action', exact: true })
  await expect(retry).toBeVisible()
  weapon = await preview(page, 'weapon', 'apply-similar-a')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeDisabled()
  expect(sent).toHaveLength(1)
  expect(sent[0].command).toEqual({ type: 'equip', slot: 'weapon', gearId: 'apply-similar-b' })
  onlyLoadout(await state(page), before, { weapon: 'apply-similar-b', armor: 'apply-original-vest' })
  await noOverflow(page)
  await screenshot(page, weapon, info.outputPath('compared-unconfirmed-action.png'))
  const retrying = response(page)
  await retry.click()
  const recovered = await retrying
  expect(recovered.status()).toBe(200)
  expect((await recovered.json()).state).toEqual(committed)
  await expect(retry).toHaveCount(0)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(weapon.getByRole('combobox', { name: 'Preview weapon', exact: true })).toHaveValue('gear:apply-similar-a')
  await expect(weapon.getByRole('button', { name: 'Equip compared weapon', exact: true })).toBeEnabled()
  onlyLoadout(await state(page), before, { weapon: 'apply-similar-b', armor: 'apply-original-vest' })
  const receipts = await database(pool => pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE account_id=(SELECT id FROM accounts WHERE username=$1) AND command_id=$2', [username, sent[0].id]))
  expect(receipts.rows).toEqual([{ n: 1 }])
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Weapon', exact: true })).toHaveValue('apply-similar-b')
  onlyLoadout(await state(page), before, { weapon: 'apply-similar-b', armor: 'apply-original-vest' })
})
