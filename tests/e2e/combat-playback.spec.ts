import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'
import { expect, test } from '@playwright/test'
import { advance, applyCommand } from '../../src/game/index.ts'
import type { PlayerView } from '../../src/game/types.ts'
import { assertTestDatabase } from '../../tools/database-guard.ts'
import { FIXTURE_PASSWORD, progressedFixture } from '../../tools/fixtures.ts'

async function replayFixture() {
  const url = process.env.DATABASE_URL
  if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
  assertTestDatabase(url)
  const pool = new Pool({ connectionString: url })
  const id = randomUUID()
  const username = `replay_${id.slice(0, 8)}`
  const now = Date.now()
  const startAt = now - 12_500
  const initial = progressedFixture(username, startAt)
  const state = advance(applyCommand(initial, { type: 'startActivity', order: { kind: 'battle', zoneId: 'earth' } }, startAt).state, now).state
  try {
    await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
    await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, state, now])
  } finally { await pool.end() }
  return { username, state }
}

test('visual battle controls follow the recorded turns while the server patrol continues', async ({ page }, testInfo) => {
  const { username, state } = await replayFixture()
  const errors: string[] = []
  const commands: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/command') commands.push(request.postData() ?? '')
  })
  await page.goto('/#combat')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
  await page.getByRole('button', { name: 'Sign in to outpost' }).click()
  const replay = page.getByRole('region', { name: 'Battle playback' })
  await expect(replay).toBeVisible()
  await expect(replay.locator('.battle-frontline .fighter')).toHaveCount(2)
  await replay.getByRole('button', { name: 'Pause playback' }).click()
  const recordingId = await replay.getAttribute('data-battle-id')
  const beforeStep = await replay.locator('.battle-heading > small').innerText()
  const step = Number(beforeStep.match(/(\d+)\//)?.[1])
  await replay.getByRole('button', { name: 'Step', exact: true }).click()
  await expect(replay.locator('.battle-heading > small')).toContainText(`Paused · ${step + 1}/`)
  // Guard (incl. Bulwark) can absorb a hit and a defeated frontliner is replaced at once (rules v2),
  // so step until the recorded events leave a damaged unit on the frontline.
  const damaged = () => replay.locator('.battle-frontline meter').evaluateAll((meters) => meters.some((meter) => (meter as HTMLMeterElement).value < (meter as HTMLMeterElement).max))
  for (let i = 0; i < 30 && !(await damaged()); i += 1) {
    await replay.getByRole('button', { name: 'Step', exact: true }).click()
  }
  expect(await damaged()).toBe(true)
  await expect(replay.locator('.battle-caption')).not.toHaveText('')
  await page.screenshot({ path: testInfo.outputPath('combat-playback.png'), fullPage: true })
  await replay.getByRole('combobox', { name: 'Playback speed' }).selectOption('4')
  await replay.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(replay.locator('.battle-heading > small')).toContainText('Complete')
  await replay.getByRole('button', { name: 'Replay', exact: true }).click()
  await replay.getByRole('button', { name: 'Pause playback' }).click()

  // Read from the real authority until a later encounter completes. Pausing the viewer must not pause this.
  await expect.poll(async () => {
    const reply = await page.request.get('/api/state')
    expect(reply.ok()).toBe(true)
    return ((await reply.json()) as { state: PlayerView }).state.stats.battles
  }, { timeout: 20_000, intervals: [500, 1000] }).toBeGreaterThan(state.stats.battles)
  await expect(replay).toHaveAttribute('data-battle-id', recordingId!)
  await expect(replay.getByRole('button', { name: 'Watch latest battle' })).toBeVisible({ timeout: 5_000 })
  await replay.getByRole('button', { name: 'Watch latest battle' }).click()
  await expect(replay).not.toHaveAttribute('data-battle-id', recordingId!)
  expect(commands).toEqual([])
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(widths[0]).toBeLessThanOrEqual(widths[1])
  expect(errors).toEqual([])
})

for (const [label, size] of [['desktop', { width: 1280, height: 900 }], ['narrow', { width: 390, height: 800 }]] as const) {
  test(`saves and switches formation presets, then explains a patrol battle in key moments (${label})`, async ({ page }) => {
    const id = randomUUID()
    const username = `preset_${id.slice(0, 8)}`
    const url = process.env.DATABASE_URL
    if (!url || process.env.IDLE_BUDS_TEST_DATABASE !== '1') throw new Error('Use the isolated browser test database.')
    assertTestDatabase(url)
    const pool = new Pool({ connectionString: url })
    const now = Date.now()
    try {
      await pool.query('INSERT INTO accounts(id, username, password_hash) VALUES ($1,$2,$3)', [id, username, await hash(FIXTURE_PASSWORD, 12)])
      await pool.query('INSERT INTO players(account_id, state, foreground_at) VALUES ($1,$2,$3)', [id, progressedFixture(username, now), now])
    } finally { await pool.end() }
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize(size)
    await page.goto('/#formation')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password').fill(FIXTURE_PASSWORD)
    await page.getByRole('button', { name: 'Sign in to outpost' }).click()

    const lineup = page.getByRole('region', { name: 'Lineup' })
    const presets = page.getByRole('region', { name: 'Presets' })
    await expect(lineup.getByText('2/5 Buds')).toBeVisible()
    await presets.getByRole('article', { name: 'Preset 1' }).getByRole('button', { name: 'Save current' }).click()
    await expect(presets.getByRole('article', { name: 'Preset 1' }).getByRole('button', { name: 'Apply' })).toBeVisible()
    await lineup.getByRole('button', { name: /^Remove .* from formation$/ }).first().click()
    await expect(lineup.getByText('1/5 Buds')).toBeVisible()
    await presets.getByRole('article', { name: 'Preset 2' }).getByRole('button', { name: 'Save current' }).click()
    await expect(presets.getByRole('article', { name: 'Preset 2' }).getByRole('button', { name: 'Apply' })).toBeVisible()

    await presets.getByRole('article', { name: 'Preset 1' }).getByRole('button', { name: 'Apply' }).click()
    await expect(lineup.getByText('2/5 Buds')).toBeVisible()
    await presets.getByRole('article', { name: 'Preset 2' }).getByRole('button', { name: 'Apply' }).click()
    await expect(lineup.getByText('1/5 Buds')).toBeVisible()

    await page.goto('/#combat')
    await page.getByRole('button', { name: /^Patrol /, disabled: false }).first().click()
    const replay = page.getByRole('region', { name: 'Battle playback' })
    await expect(replay).toBeVisible({ timeout: 30_000 })
    const moments = replay.getByRole('region', { name: 'Key moments' })
    await expect(moments).toBeVisible()
    await expect(moments.getByRole('listitem').first()).toHaveText(/.+ → .+: .+ \(HP \d+\)/)

    // While the patrol runs the saved presets cannot be applied.
    await page.goto('/#formation')
    await expect(presets.getByRole('article', { name: 'Preset 1' }).getByRole('button', { name: 'Apply' })).toBeDisabled()
    await expect(presets.getByText('Cannot apply: Stop the patrol first').first()).toBeVisible()
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(widths[0]).toBeLessThanOrEqual(widths[1])
    expect(errors).toEqual([])
  })
}
