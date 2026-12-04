import { Pool } from 'pg'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { applyCommand } from '../../src/game/index.ts'
import type { FormationPreset, GameCommand, GameState, PlayerView, ProductionPlan, ProductionSetup } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { progressedFixture } from '../../tools/fixtures.ts'

test.use({ actionTimeout: 15_000 })
type Kind = 'plan' | 'setup' | 'preset'
const kinds: Kind[] = ['plan', 'setup', 'preset']
const scrap = { kind: 'gather', nodeId: 'earth-scrap', count: 2 } as const
const fiber = { kind: 'gather', nodeId: 'earth-fiber', count: 5 } as const
const type = (kind: Kind) => kind === 'plan' ? 'clearProductionPlan' : kind === 'setup' ? 'clearProductionSetup' : 'clearPreset'
const field = (kind: Kind) => kind === 'plan' ? 'productionPlans' : kind === 'setup' ? 'productionSetups' : 'presets'
const run = (value: GameState, command: GameCommand, at = value.lastAt) => applyCommand(value, command, at).state
const slot = (page: Page, kind: Kind) => page.getByRole('article', { name: kind === 'preset' ? 'Preset 1' : `Production ${kind} 1`, exact: true })
const title = (kind: Exclude<Kind, 'preset'>) => `Delete production ${kind}`
const action = (kind: Kind) => kind === 'plan' ? 'Delete plan' : kind === 'setup' ? 'Confirm setup deletion' : 'Clear'
const response = (page: Page) => page.waitForResponse(reply => reply.request().method() === 'POST' && new URL(reply.url()).pathname === '/api/command')

async function register(page: Page) {
  const username = `delete_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Saved deletion browser 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  return username
}
function fixture(username: string) {
  let value = progressedFixture(username, Date.now() - 1_000)
  value.equipment = [
    { id: 'owned-blade', definitionId: 'scrap-blade', slot: 'weapon', bonus: 2, technique: 'Strike' },
    { id: 'owned-vest', definitionId: 'fiber-vest', slot: 'armor', bonus: 3 },
  ]
  value.loadout = { weapon: 'owned-blade', armor: 'owned-vest' }
  value.productionPlans = [{ name: 'Reviewed plan', orders: [scrap] }, { name: 'Keep plan', orders: [fiber] }]
  value.productionSetups = [{ name: 'Reviewed setup', workers: [{ workerId: 'tender', orders: [scrap] }] },
    { name: 'Keep setup', workers: [{ workerId: value.buds[0].id, orders: [scrap] }] }]
  value.presets = [{ name: 'Reviewed preset', budIds: [value.buds[4].id, value.buds[0].id], weapon: 'owned-blade', armor: 'owned-vest' },
    { name: 'Keep preset', budIds: [], weapon: null, armor: null }]
  value = run(value, { type: 'startActivity', workerId: 'tender', order: { ...scrap, count: 6 } })
  value = run(value, { type: 'queueActivity', workerId: 'tender', order: fiber })
  return run(value, { type: 'pauseActivity', workerId: 'tender' }, value.lastAt + 500)
}
async function load(page: Page, username: string, value: GameState, kind: Kind) {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the disposable browser database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  try { await pool.query('UPDATE players SET state=$1, foreground_at=$2 WHERE account_id=(SELECT id FROM accounts WHERE username=$3)', [value, value.lastAt, username]) }
  finally { await pool.end() }
  await page.reload()
  await page.evaluate(hash => { window.location.hash = hash }, kind === 'preset' ? '#formation' : '#crafting')
  await expect(page.getByRole('heading', { name: kind === 'preset' ? 'Formation' : 'Crafting', level: 1 })).toBeVisible()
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
function replacement(kind: Kind, value: PlayerView | GameState): ProductionPlan | ProductionSetup | FormationPreset {
  if (kind === 'plan') return { name: 'Replacement plan', orders: [fiber] }
  if (kind === 'setup') return { name: 'Replacement setup', workers: [{ workerId: value.buds[0].id, orders: [scrap] }, { workerId: 'tender', orders: [fiber] }] }
  return { name: 'Replacement preset', budIds: [value.buds[0].id, value.buds[4].id], weapon: null, armor: 'owned-vest' }
}
function author(kind: Kind, value: PlayerView | GameState, source: unknown): GameCommand {
  const expected = JSON.stringify(source ?? null), next = replacement(kind, value)
  if (kind === 'plan') return { type: 'authorProductionPlan', slot: 0, plan: next as ProductionPlan, expected }
  if (kind === 'setup') return { type: 'authorProductionSetup', slot: 0, setup: next as ProductionSetup, expected }
  return { type: 'authorPreset', slot: 0, preset: next as FormationPreset, expected }
}
function requests(page: Page) {
  const sent: { id: string; command: GameCommand }[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/command') sent.push(request.postDataJSON())
  })
  return sent
}
async function open(page: Page, kind: Kind): Promise<Locator> {
  if (kind === 'preset') return slot(page, kind)
  await slot(page, kind).getByRole('button', { name: kind === 'plan' ? 'Delete' : 'Delete setup', exact: true }).click()
  return page.getByRole('dialog', { name: title(kind), exact: true })
}
function onlyClock(actual: PlayerView, before: PlayerView) {
  expect({ ...actual, lastAt: before.lastAt }).toEqual(before)
}
function onlyDeletion(actual: PlayerView, before: PlayerView, kind: Kind) {
  const key = field(kind)
  expect(actual[key]).toEqual([null, before[key]![1]])
  onlyClock({ ...actual, [key]: before[key] }, before)
}
function expectPayload(command: GameCommand, kind: Kind, source: unknown) {
  expect(command).toMatchObject({ type: type(kind), slot: 0 })
  expect(Object.keys(command).sort()).toEqual(['expected', 'slot', 'type'])
  expect(JSON.parse((command as { expected: string }).expected)).toEqual({ type: type(kind), slot: 0, source })
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

for (const kind of ['plan', 'setup'] as const) test(`${kind} deletion retains the reviewed source through polling and requires explicit refresh`, async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, kind)
  const sent = requests(page), dialog = await open(page, kind)
  await expect(dialog).toContainText(`Reviewed ${kind}`)
  const edited = await post(page, author(kind, original, original[field(kind)]![0]))
  await expect(dialog.getByRole('alert')).toContainText(`This saved ${kind} changed`)
  await expect(dialog).toContainText(`Reviewed ${kind}`)
  await expect(dialog).not.toContainText(`Replacement ${kind}`)
  await expect(dialog.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
  expect(sent).toEqual([])
  await noOverflow(page)
  await dialog.screenshot({ path: info.outputPath(`${kind}-captured-deletion.png`) })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  onlyClock(await state(page), edited)
  const fresh = await open(page, kind)
  await post(page, kind === 'plan' ? { type: 'renameProductionPlan', slot: 0, name: 'Final reviewed plan' } : { type: 'renameProductionSetup', slot: 0, name: 'Final reviewed setup' })
  await expect(fresh.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
  await fresh.getByRole('button', { name: 'Refresh review', exact: true }).click()
  await expect(fresh).toContainText(`Final reviewed ${kind}`)
  const before = await state(page), clearing = response(page)
  await fresh.getByRole('button', { name: action(kind), exact: true }).click()
  const reply = await clearing
  expect(reply.status()).toBe(200)
  onlyDeletion((await reply.json()).state, before, kind)
  expect(sent).toHaveLength(1)
  expectPayload(sent[0].command, kind, before[field(kind)]![0])
  await expect(fresh).toHaveCount(0)
})

for (const kind of kinds) test(`${kind} stale deletion refuses an authoritative source replacement after the click`, async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, kind)
  const before = await state(page), sent = requests(page), target = await open(page, kind)
  let edited: PlayerView | undefined
  await page.route('**/api/command', async route => {
    edited = await post(page, author(kind, before, before[field(kind)]![0]))
    await route.continue()
  }, { times: 1 })
  const clearing = response(page)
  await target.getByRole('button', { name: action(kind), exact: true }).click()
  const reply = await clearing
  expect(reply.status()).toBe(409)
  const rejected = await reply.json()
  expect(rejected.message).toContain('changed')
  onlyClock(rejected.state, edited!)
  expect(rejected.state[field(kind)][0]).toEqual(replacement(kind, before))
  expectPayload(sent[0].command, kind, before[field(kind)]![0])
  if (kind !== 'preset') {
    await expect(target.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
    await target.getByRole('button', { name: 'Cancel', exact: true }).click()
  }
  await expect(slot(page, kind).getByRole('heading', { name: `Replacement ${kind}`, exact: true })).toBeVisible()
  await noOverflow(page)
  await slot(page, kind).screenshot({ path: info.outputPath(`${kind}-replacement-preserved.png`) })
  await page.reload()
  onlyClock(await state(page), edited!)
})

for (const kind of kinds) test(`${kind} committed deletion retries the original receipt and preserves a later replacement`, async ({ page }, info) => {
  const username = await register(page), original = fixture(username)
  await load(page, username, original, kind)
  const before = await state(page), sent = requests(page), target = await open(page, kind)
  let committed: PlayerView | undefined, newer: PlayerView | undefined
  await page.route('**/api/command', async route => {
    const reply = await route.fetch()
    expect(reply.status()).toBe(200)
    committed = (await reply.json()).state
    onlyDeletion(committed!, before, kind)
    newer = await post(page, author(kind, before, null))
    await route.abort('failed')
  }, { times: 1 })
  await target.getByRole('button', { name: action(kind), exact: true }).click()
  if (kind !== 'preset') {
    await expect(target.getByRole('alert')).toContainText('If the connection failed')
    await expect(target.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
    await target.getByRole('button', { name: 'Cancel', exact: true }).click()
  }
  const retry = page.getByRole('button', { name: 'Retry action', exact: true })
  await expect(retry).toBeVisible()
  expectPayload(sent[0].command, kind, before[field(kind)]![0])
  await retry.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath(`${kind}-original-deletion-retry.png`) })
  const retrying = response(page)
  await retry.click()
  const reply = await retrying
  expect(reply.status()).toBe(200)
  expect((await reply.json()).state).toEqual(committed)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await expect(slot(page, kind).getByRole('heading', { name: `Replacement ${kind}`, exact: true })).toBeVisible()
  onlyClock(await state(page), newer!)
  await page.reload()
  onlyClock(await state(page), newer!)
  await noOverflow(page)
})

test('deletes an exactly reviewed retired setup without changing other saved intent or live work', async ({ page }) => {
  const username = await register(page), original = fixture(username)
  original.productionSetups![0] = { name: 'Retired setup', workers: [{ workerId: 'tender', orders: [{ kind: 'craft', recipeId: 'retired-recipe', count: 2 }] }] }
  await load(page, username, original, 'setup')
  const before = await state(page), sent = requests(page), dialog = await open(page, 'setup')
  await expect(dialog).toContainText('Retired setup')
  const clearing = response(page)
  await dialog.getByRole('button', { name: action('setup'), exact: true }).click()
  const reply = await clearing
  expect(reply.status()).toBe(200)
  onlyDeletion((await reply.json()).state, before, 'setup')
  expectPayload(sent[0].command, 'setup', before.productionSetups![0])
})

for (const kind of kinds) test(`${kind} oversized legacy intent keeps the UI usable and recovers through explicit capture replacement`, async ({ page }) => {
  const username = await register(page), original = fixture(username)
  const oversized = { ...original[field(kind)]![0], retiredNote: 'x'.repeat(kind === 'preset' ? 2_048 : 8_192) }
  Object.assign(original[field(kind)]![0]!, oversized)
  await load(page, username, original, kind)
  const before = await state(page), sent = requests(page), target = await open(page, kind)
  await expect(target).toContainText('too large to review for deletion')
  await expect(target.getByRole('button', { name: action(kind), exact: true })).toBeDisabled()
  expect(sent).toEqual([])
  if (kind !== 'preset') await target.getByRole('button', { name: 'Cancel', exact: true }).click()
  if (kind === 'preset') {
    const saving = response(page)
    await slot(page, kind).getByRole('button', { name: 'Save current', exact: true }).click()
    expect((await saving).status()).toBe(200)
  } else {
    if (kind === 'setup') {
      const section = page.getByRole('region', { name: 'Production setups', exact: true })
      await section.getByText('Choose workers to save (0/4)', { exact: true }).click()
      await section.getByRole('checkbox', { name: /^Tender/ }).check()
    }
    await slot(page, kind).getByRole('button', { name: `Replace saved ${kind}`, exact: true }).click()
    const capture = page.getByRole('dialog', { name: `Save production ${kind}`, exact: true })
    const saving = response(page)
    await capture.getByRole('button', { name: kind === 'plan' ? 'Save plan' : 'Save setup', exact: true }).click()
    expect((await saving).status()).toBe(200)
  }
  const captured = await state(page)
  expect(Object.hasOwn(captured[field(kind)]![0]!, 'retiredNote')).toBe(false)
  onlyClock({ ...captured, [field(kind)]: before[field(kind)] }, before)
  const review = await open(page, kind), clearing = response(page)
  await review.getByRole('button', { name: action(kind), exact: true }).click()
  const reply = await clearing
  expect(reply.status()).toBe(200)
  onlyDeletion((await reply.json()).state, captured, kind)
  expect(sent).toHaveLength(2)
  expectPayload(sent[1].command, kind, captured[field(kind)]![0])
  await noOverflow(page)
})
