import { defineConfig } from '@playwright/test'

// tools/test.mjs runs the desktop and narrow projects concurrently, each against its own
// server and database (PORT, output directory); the default stays the single 4173 server.
const origin = `http://127.0.0.1:${process.env.PORT ?? '4173'}`

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? '.repo-local/playwright-results',
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 240_000,
  use: {
    baseURL: origin,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {},
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'narrow', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'node server/index.ts',
    url: `${origin}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
})
