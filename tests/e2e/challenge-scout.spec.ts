import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { PlayerView } from '../../src/game/types.ts'

test.use({ actionTimeout: 15_000 })

async function navigate(page: Page, label: string) {
  const toggle = page.getByRole('button', { name: 'Toggle navigation' })
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  const link = page.getByRole('navigation', { name: 'Outpost navigation' }).getByRole('link', { name: label, exact: true })
  await link.focus()
  await page.keyboard.press('Enter')
}

async function savedState(page: Page): Promise<PlayerView> { return (await (await page.request.get('/api/state')).json()).state }

test('scouts locked challenge waves and current effects, then navigates without a gameplay command', async ({ page }, info) => {
  const username = `scout_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('Challenge scouting acceptance 2026!')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your outpost', level: 1 })).toBeVisible()
  const before = await savedState(page)
  const posts: string[] = []
  const errors: string[] = []
  page.on('request', request => { if (request.method() === 'POST') posts.push(request.url()) })
  page.on('pageerror', error => errors.push(error.message))
  await navigate(page, 'Combat')
  const prism = page.getByRole('article', { name: 'Prism Swarm challenge', exact: true })
  await expect(prism.getByRole('button', { name: 'Attempt Prism Swarm', exact: true })).toBeDisabled()
  await expect(prism).toContainText('Glassreach access')
  await prism.locator('summary').filter({ hasText: /^Inspect challenge opponents$/ }).click()
  const swarm = prism.getByRole('region', { name: 'Prism Swarm opponent scouting', exact: true })
  await expect(swarm).toContainText('Challenge foes have no assigned level.')
  await expect(swarm).toContainText('fixed values before combat effects')
  const first = swarm.getByRole('region', { name: 'Wave 1 opponents', exact: true })
  const second = swarm.getByRole('region', { name: 'Wave 2 opponents', exact: true })
  await expect(first.locator('a[href^="#encyclopedia/species/"]')).toHaveText(['Sparkshrew', 'Sparkshrew', 'Beaconorb'])
  await expect(second.locator('a[href^="#encyclopedia/species/"]')).toHaveText(['Sparkshrew', 'Latticelark', 'Beaconorb'])
  await expect(first.getByRole('article', { name: 'Position 1: Sparkshrew', exact: true })).toContainText('Attack 3 · Health 12 · Surge · Technique: Strike')
  await expect(first.getByRole('article', { name: 'Position 1: Sparkshrew', exact: true })).toContainText('same affinity gains +2 attack.')
  await expect(second.getByRole('article', { name: 'Position 2: Latticelark', exact: true })).toContainText('Attack 2 · Health 15 · Bloom · Technique: Mend')
  await expect(second.getByRole('article', { name: 'Position 3: Beaconorb', exact: true })).toContainText('Commander')
  await swarm.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('challenge-scout-waves.png') })

  const bramble = page.getByRole('article', { name: 'Bramble Warden challenge', exact: true })
  await bramble.locator('summary').filter({ hasText: /^Inspect challenge opponents$/ }).click()
  const pebbleback = bramble.getByRole('article', { name: 'Position 1: Pebbleback', exact: true })
  await expect(pebbleback).toContainText('Attack 5 · Health 24 · Core · Technique: Guard')
  await expect(pebbleback).toContainText('it gains 4 Guard.')
  await pebbleback.getByRole('link', { name: 'Bulwark', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Encyclopedia detail', exact: true })).toContainText('it gains 4 Guard.')
  await navigate(page, 'Combat')
  await prism.locator('summary').filter({ hasText: /^Inspect challenge opponents$/ }).click()
  await swarm.getByRole('link', { name: 'Review formation', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Formation', level: 1 })).toBeVisible()
  const after = await savedState(page)
  for (const field of ['buds', 'inventory', 'xp', 'activities', 'pendingRewards', 'equipment', 'loadout', 'formation', 'discoveries', 'upgrades', 'presets', 'productionPlans', 'challenges'] as const) expect(after[field]).toEqual(before[field])
  expect(posts).toEqual([])
  expect(errors).toEqual([])
})
