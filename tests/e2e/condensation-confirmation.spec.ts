import { Pool } from 'pg'
import { expect, test, type Page } from '@playwright/test'
import { SPECIES } from '../../src/data/catalog.ts'
import { addBud, rollGenetics } from '../../src/game/breeding.ts'
import { advance, applyCommand, inventoryCapacity, publicState } from '../../src/game/index.ts'
import { eventRandom } from '../../src/game/random.ts'
import type { GameCommand, GameState, PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })

async function register(page: Page) {
  const username = `condense_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Condensation acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}

function fixture(username: string, at = Date.now()) {
  const original = progressedFixture(username, at)
  original.formation = []
  for (const label of ['fallback-a', 'selected-b']) {
    addBud(original, 'pebbleback', rollGenetics(SPECIES.pebbleback, eventRandom(original, label)))
  }
  return { original, recipientId: original.buds[0].id, donorA: original.buds[6].id, donorB: original.buds[7].id }
}

async function load(page: Page, username: string, original: GameState) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try {
    await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [original, original.lastAt, username])
  } finally { await pool.end() }
  await page.goto('/#buds')
  await expect(page.getByRole('article', { name: `Pebbleback ${original.buds[0].id}`, exact: true })).toBeVisible()
}

async function state(page: Page): Promise<PlayerView> {
  const reply = await page.request.get('/api/state')
  expect(reply.ok(), await reply.text()).toBe(true)
  return (await reply.json()).state
}

async function post(page: Page, command: GameCommand) {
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

async function open(page: Page, recipientId: string, donorId: string) {
  const recipient = page.getByRole('article', { name: `Pebbleback ${recipientId}`, exact: true })
  const picker = recipient.getByRole('combobox', { name: 'Condensation donor', exact: true })
  if (!await picker.isVisible()) await recipient.getByText('Inspect Pebbleback', { exact: true }).click()
  await picker.selectOption(donorId)
  await recipient.getByRole('button', { name: 'Condense duplicate', exact: true }).click()
  return page.getByRole('dialog', { name: 'Condense duplicate Bud?', exact: true })
}

const response = (page: Page) => page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

function preserveWork(original: GameState) {
  let value = original
  for (const command of [
    { type: 'startActivity', workerId: value.buds[1].id, order: { kind: 'gather', nodeId: 'earth-fiber', count: 4 } },
    { type: 'startActivity', workerId: 'tender', order: { kind: 'craft', recipeId: 'capture-kit', count: 2 } },
  ] as const) value = applyCommand(value, command, original.lastAt).state
  for (const workerId of [value.buds[1].id, 'tender']) {
    value = applyCommand(value, { type: 'pauseActivity', workerId }, original.lastAt + 1_000).state
  }
  value.inventory = { scrap: 30, fiber: 30 }
  value.equipment = Array.from({ length: inventoryCapacity(value) - 2 }, (_, index) => ({ id: `condense-gear-${index}`, definitionId: 'scrap-blade', slot: 'weapon' as const, bonus: 1 }))
  value.pendingRewards = { tender: { items: { 'portal-dust': 2 }, gear: [] }, Cooking: { items: { minnow: 1 }, gear: [] } }
  value.productionPlans = [{ name: 'Keep plan', orders: [{ kind: 'craft', recipeId: 'capture-kit', count: 3 }] }]
  value.productionSetups = [{ name: 'Keep setup', workers: [{ workerId: value.buds[1].id, orders: [{ kind: 'gather', nodeId: 'earth-fiber', count: 5 }] }] }]
  value.presets = [{ name: 'Keep preset', budIds: [value.buds[2].id], weapon: value.equipment[0].id, armor: null }]
  return value
}

function expectExactCondensation(actual: PlayerView, original: GameState, recipientId: string, donorId: string) {
  const reconciled = publicState(advance(original, actual.lastAt).state)
  expect(actual).toEqual({
    ...reconciled,
    buds: reconciled.buds.filter(bud => bud.id !== donorId).map(bud => bud.id === recipientId ? { ...bud, bond: bud.bond + 1 } : bud),
  })
}

test('retains selected donor B when authenticated protection makes fallback A eligible during confirmation', async ({ page }, info) => {
  const username = await register(page), { original, recipientId, donorA, donorB } = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  const dialog = await open(page, recipientId, donorB)
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeEnabled()

  // This real authenticated second-client mutation is deliberately outside the UI request log.
  await post(page, { type: 'protectBud', budId: donorB, protected: true })
  await expect(page.getByRole('article', { name: `Pebbleback ${donorB}`, exact: true }).getByText('Protected', { exact: true })).toBeVisible()

  // The original defect silently re-resolves the now-ineligible B to the first eligible donor A.
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog).not.toContainText(`(${donorA})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('condensation-protected-donor.png') })
  await dialog.getByRole('button', { name: 'Keep both Buds', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.buds).toEqual(before.buds.map(bud => bud.id === donorB ? { ...bud, protected: true } : bud))
  expect(after.inventory).toEqual(before.inventory)
  expect(after.activities).toEqual(before.activities)
  expect(after.pendingRewards).toEqual(before.pendingRewards)
})

test('previews and cancels without commands, then consumes only the explicit pair while preserving other assets, partial pauses and pending output', async ({ page }, info) => {
  const username = await register(page), seed = fixture(username, Date.now() - 3_000)
  const original = preserveWork(seed.original), { recipientId, donorA, donorB } = seed
  await load(page, username, original)
  const before = await state(page), sent = requests(page)
  let dialog = await open(page, recipientId, donorB)
  await expect(dialog).toContainText(`(${recipientId})`)
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog).not.toContainText(`(${donorA})`)
  await page.waitForResponse(reply => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/state')
  await expect(dialog).toContainText(`(${donorB})`)
  await noOverflow(page)
  await page.screenshot({ path: info.outputPath('condensation-exact-pair-preview.png') })
  await dialog.getByRole('button', { name: 'Keep both Buds', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toEqual([])
  const canceled = await state(page)
  expect(canceled).toEqual(publicState(advance(original, canceled.lastAt).state))

  dialog = await open(page, recipientId, donorB)
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Condense permanently', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'condenseBud', budId: recipientId, donorId: donorB, confirm: true }])
  const condensed = (await reply.json()).state as PlayerView
  expectExactCondensation(condensed, original, recipientId, donorB)
  expect(condensed.activities).toEqual(before.activities)
  expect(condensed.pendingRewards).toEqual(before.pendingRewards)
  expect(condensed.pendingRewards.tender.items).toEqual({ 'portal-dust': 2 })
  await page.reload()
  await expect(page.getByRole('article', { name: `Pebbleback ${donorB}`, exact: true })).toHaveCount(0)
  await expect(page.getByRole('article', { name: `Pebbleback ${donorA}`, exact: true })).toBeVisible()
  expectExactCondensation(await state(page), original, recipientId, donorB)
  await noOverflow(page)
})

test('retains a donor assigned to paused work and requires reopening after that exact donor becomes available again', async ({ page }) => {
  const username = await register(page), { original, recipientId, donorA, donorB } = fixture(username)
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, recipientId, donorB)
  await post(page, { type: 'startActivity', workerId: donorB, order: { kind: 'gather', nodeId: 'earth-scrap' } })
  const assigned = await post(page, { type: 'pauseActivity', workerId: donorB })
  const donor = page.getByRole('article', { name: `Pebbleback ${donorB}`, exact: true })
  await expect(donor.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog).not.toContainText(`(${donorA})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
  expect((await state(page)).buds).toEqual(assigned.buds)
  expect((await state(page)).activities).toEqual(assigned.activities)

  const freed = await post(page, { type: 'stopActivity', workerId: donorB })
  await expect(donor.getByText('Assigned', { exact: true })).toHaveCount(0)
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Keep both Buds', exact: true }).click()
  const reopened = await open(page, recipientId, donorB)
  await expect(reopened).toContainText(`(${donorB})`)
  await expect(reopened.getByRole('button', { name: 'Condense permanently', exact: true })).toBeEnabled()
  await reopened.getByRole('button', { name: 'Keep both Buds', exact: true }).click()
  expect(sent).toEqual([])
  const after = await state(page)
  expect(after.buds).toEqual(freed.buds)
  expect(after.activities).toEqual(freed.activities)
  await noOverflow(page)
})

for (const removed of ['donor', 'recipient'] as const) {
  test(`retains the exact pair after authenticated ${removed} removal without substituting or closing its confirmation`, async ({ page }, info) => {
    const username = await register(page), { original, recipientId, donorA, donorB } = fixture(username)
    await load(page, username, original)
    const before = await state(page), sent = requests(page), dialog = await open(page, recipientId, donorB)
    const removedId = removed === 'donor' ? donorB : recipientId
    await post(page, { type: 'releaseBud', budId: removedId, confirm: true })
    await expect(page.getByRole('article', { name: `Pebbleback ${removedId}`, exact: true })).toHaveCount(0)
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(`(${recipientId})`)
    await expect(dialog).toContainText(`(${donorB})`)
    await expect(dialog).not.toContainText(`(${donorA})`)
    await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
    await page.screenshot({ path: info.outputPath(`condensation-${removed}-removed.png`) })
    await dialog.getByRole('button', { name: 'Keep both Buds', exact: true }).click()
    expect(sent).toEqual([])
    const after = await state(page)
    expect(after.buds).toEqual(before.buds.filter(bud => bud.id !== removedId))
    expect(after.inventory).toEqual(before.inventory)
    expect(after.activities).toEqual(before.activities)
    expect(after.speciesLog).toEqual(before.speciesLog)
    await noOverflow(page)
  })
}

test('sends the confirmed donor unchanged and retains the dialog when protection races after the click', async ({ page }) => {
  const username = await register(page), { original, recipientId, donorA, donorB } = fixture(username)
  await load(page, username, original)
  const before = await state(page), sent = requests(page), dialog = await open(page, recipientId, donorB)
  await page.route('**/api/command', async route => {
    await post(page, { type: 'protectBud', budId: donorB, protected: true })
    await route.continue()
  }, { times: 1 })
  const confirming = response(page)
  await dialog.getByRole('button', { name: 'Condense permanently', exact: true }).click()
  const reply = await confirming
  expect(reply.status()).toBe(409)
  expect((await reply.json()).message).toBe('Both Buds must be unassigned and the donor unprotected.')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(`(${recipientId})`)
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog).not.toContainText(`(${donorA})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
  expect(sent.map(entry => entry.command)).toEqual([{ type: 'condenseBud', budId: recipientId, donorId: donorB, confirm: true }])
  const rejected = await state(page)
  expect(rejected.buds).toEqual(before.buds.map(bud => bud.id === donorB ? { ...bud, protected: true } : bud))
  expect(rejected.inventory).toEqual(before.inventory)
  expect(rejected.activities).toEqual(before.activities)
  await dialog.getByRole('button', { name: 'Close confirmation', exact: true }).click()
  await noOverflow(page)
})

test('recovers a committed lost response through the same request ID without consuming the fallback donor or raising bond twice', async ({ page }) => {
  const username = await register(page), { original, recipientId, donorA, donorB } = fixture(username)
  await load(page, username, original)
  const sent = requests(page), dialog = await open(page, recipientId, donorB)
  await page.route('**/api/command', async route => {
    const committed = await route.fetch()
    expect(committed.status()).toBe(200)
    await route.abort('failed')
  }, { times: 1 })
  await dialog.getByRole('button', { name: 'Condense permanently', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(`(${donorB})`)
  await expect(dialog).not.toContainText(`(${donorA})`)
  await expect(dialog.getByRole('button', { name: 'Condense permanently', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Close confirmation', exact: true })).toBeEnabled()
  expectExactCondensation(await state(page), original, recipientId, donorB)
  await dialog.getByRole('button', { name: 'Close confirmation', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry action', exact: true })).toBeVisible()
  const retrying = response(page)
  await page.getByRole('button', { name: 'Retry action', exact: true }).click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  expect(sent[0].command).toEqual({ type: 'condenseBud', budId: recipientId, donorId: donorB, confirm: true })
  expectExactCondensation((await reply.json()).state as PlayerView, original, recipientId, donorB)
  await expect(page.getByRole('article', { name: `Pebbleback ${donorB}`, exact: true })).toHaveCount(0)
  await expect(page.getByRole('article', { name: `Pebbleback ${donorA}`, exact: true })).toBeVisible()
  expectExactCondensation(await state(page), original, recipientId, donorB)
  await noOverflow(page)
})
