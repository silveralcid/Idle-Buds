import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, preparedFixture } from '../../tools/fixtures.ts'
import type { PlayerView } from '../../src/game/types.ts'

test('collection and challenge milestones follow durable records across release and reload', async ({ page }) => {
  const id = randomUUID()
  const username = `objectives_${id.slice(0, 8)}`
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  const now = Date.now()
  try {
    const state = preparedFixture(username, now, ['breakwater', 'mirrorgill', 'latticelark', 'shardram', 'kelpkeeper'], 60)
    // Four Earth discoveries remain in the log although these five currently owned Buds are other species.
    state.eggs = [{ id: 'objective-whispermoth-egg', speciesId: 'whispermoth', readyAt: now - 1_000, source: 'wild' }]
    state.eggGenetics = { 'objective-whispermoth-egg': { ivs: { attack: 10, health: 10, gather: 10, craft: 10 }, trait: 'Stalwart', sex: 'Female' } }
    await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
    await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, state, now])
  } finally { await pool.end() }
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/#statistics')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()

  const milestones = page.getByRole('region', { name: 'Milestones', exact: true })
  const earth = milestones.getByRole('article', { name: 'Earth field collection', exact: true })
  await expect(earth.getByText('Progress: 4 / 5', { exact: true })).toBeVisible()
  await expect(earth.getByRole('link', { name: 'Whispermoth', exact: true })).toBeVisible()
  await expect(milestones.getByRole('article', { name: 'First species discovered', exact: true }).getByText('Complete', { exact: true })).toBeVisible()
  await earth.getByRole('link', { name: 'Whispermoth', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Combat', level: 1 })).toBeVisible()

  await page.goto('/#nursery')
  await page.getByRole('button', { name: 'Hatch egg', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hatch egg', exact: true })).toHaveCount(0)
  await page.goto('/#statistics')
  await expect(earth.getByText('Progress: 5 / 5', { exact: true })).toBeVisible()
  await expect(earth.getByText('Complete', { exact: true })).toBeVisible()
  await expect(earth.getByRole('link', { name: 'Whispermoth', exact: true })).toHaveCount(0)

  await page.goto('/#buds')
  const whispermoth = page.getByRole('article', { name: /^Whispermoth / })
  await whispermoth.getByText('Inspect Whispermoth', { exact: true }).click()
  await whispermoth.getByRole('button', { name: 'Release Bud', exact: true }).click()
  await page.getByRole('dialog', { name: 'Release Whispermoth?' }).getByRole('button', { name: 'Release permanently', exact: true }).click()
  await expect(whispermoth).toHaveCount(0)
  await page.goto('/#statistics')
  await page.reload()
  await expect(earth.getByText('Complete', { exact: true })).toBeVisible()

  const firstClear = milestones.getByRole('article', { name: 'First clear: Bramble Warden', exact: true })
  await expect(firstClear.getByText('Progress: 0 / 1', { exact: true })).toBeVisible()
  await firstClear.getByRole('link', { name: 'Review challenge and preparation', exact: true }).click()
  await page.getByRole('button', { name: 'Attempt Bramble Warden', exact: true }).click()
  await expect(page.getByText('Cleared · Warden Breaker', { exact: true })).toBeVisible()
  await page.goto('/#statistics')
  await expect(firstClear.getByText('Complete', { exact: true })).toBeVisible()
  await expect(milestones.getByRole('article', { name: 'Challenge ladder completed', exact: true }).getByText('Progress: 1 / 3', { exact: true })).toBeVisible()

  const before = (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
  await page.reload()
  await expect(firstClear.getByText('Complete', { exact: true })).toBeVisible()
  await expect(earth.getByText('Complete', { exact: true })).toBeVisible()
  const after = (await (await page.request.get('/api/state')).json() as { state: PlayerView }).state
  expect(after.speciesLog.whispermoth).toMatchObject({ hatched: 1 })
  expect(after.buds.some(bud => bud.speciesId === 'whispermoth')).toBe(false)
  expect(after.speciesLog).toEqual(before.speciesLog)
  expect(after.challenges).toEqual(before.challenges)
  expect(after.inventory).toEqual(before.inventory)
  expect(after.equipment).toEqual(before.equipment)
  expect(after.journal).toEqual(before.journal)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  expect(errors).toEqual([])
})
