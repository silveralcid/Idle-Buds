import { spawn, spawnSync } from 'node:child_process'
import { localDatabase, migrate, assertTestDatabase, databaseVersion } from './db-local.mjs'

// Each default invocation owns an isolated disposable real PostgreSQL cluster.
const local = process.env.DATABASE_URL ? null : await localDatabase({ temporary: true })
const url = process.env.DATABASE_URL ?? local.url
assertTestDatabase(url)
const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'test', PORT: '4173',
  HOST: '127.0.0.1', ALLOWED_ORIGIN: 'http://127.0.0.1:4173', IDLE_BUDS_TEST_DATABASE: '1' }
let active
const children = new Set()
process.once('SIGINT', () => { active?.kill('SIGINT'); for (const child of children) child.kill('SIGINT') })
process.once('SIGTERM', () => { active?.kill('SIGTERM'); for (const child of children) child.kill('SIGTERM') })
async function run(args, environment = {}) {
  const code = await new Promise((accept, reject) => {
    active = spawn(process.execPath, args, { env: { ...env, ...environment }, stdio: 'inherit' })
    active.once('error', reject); active.once('exit', (code) => accept(code ?? 1))
  })
  if (code !== 0) throw new Error(`Verification failed: ${args.join(' ')} (${code})`)
}
// The viewport projects share no state when each has its own server and database, so they run
// concurrently. Each project stays serial (workers: 1) because specs share ranked/market tables.
async function runConcurrently(jobs) {
  const results = await Promise.all(jobs.map(({ name, args, environment }) => new Promise((accept, reject) => {
    const child = spawn(process.execPath, args, { env: { ...env, ...environment }, stdio: ['ignore', 'pipe', 'pipe'] })
    children.add(child)
    let output = ''
    child.stdout.on('data', (data) => { output += data }); child.stderr.on('data', (data) => { output += data })
    child.once('error', reject)
    child.once('exit', (code) => { children.delete(child); accept({ name, code: code ?? 1, output }) })
  })))
  for (const { name, output } of results) console.log(`
=== browser project: ${name} ===
${output}`)
  const failed = results.filter(({ code }) => code !== 0).map(({ name }) => name)
  if (failed.length) throw new Error(`Verification failed: browser project(s) ${failed.join(', ')}`)
}
try {
  await migrate(url)
  console.log(`Real PostgreSQL ${await databaseVersion(url)}; isolated test database.`)
  const browser = process.env.PLAYWRIGHT_EXECUTABLE_PATH
  const browserVersion = browser && spawnSync(browser, ['--version'], { encoding: 'utf8' }).stdout?.trim()
  console.log(`Node ${process.version} ${process.platform}-${process.arch}; browser ${browser ? `${browser} (${browserVersion || 'version unavailable'})` : 'Playwright-managed revision'}.`)
  if (process.env.IDLE_BUDS_LAN_BROWSER_BLOCKED) console.log(`LAN browser verification BLOCKED: ${process.env.IDLE_BUDS_LAN_BROWSER_BLOCKED}`)
  const only = process.argv[2]
  const filters = process.argv.slice(3)
  if (only !== 'browser') await run(['node_modules/vitest/vitest.mjs', 'run', ...(only === 'integration' ? (filters.length ? filters.map((name) => `tests/integration/${name}`) : ['tests/integration']) : filters)])
  if (!only || only === 'browser') {
    await run(['node_modules/typescript/bin/tsc', '-b'])
    // The flagged bundle goes to dist-test/ so a normal dist/ never contains the test hook.
    await run(['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-test', '--emptyOutDir'], { NODE_ENV: 'production', VITE_IDLE_BUDS_TEST_HOOKS: '1' })
    // Every spec signs in from 127.0.0.1; the production 10/minute credential limit is covered by integration tests.
    const browserEnvironment = { IDLE_BUDS_TEST_BUNDLE: '1', IDLE_BUDS_TEST_CREDENTIAL_LIMIT: '600' }
    const second = await localDatabase({ temporary: true })
    try {
      assertTestDatabase(second.url)
      await migrate(second.url)
      await runConcurrently([
        { name: 'desktop', args: ['tests/e2e/playwright.mjs', 'test', '--project=desktop', ...filters],
          environment: { ...browserEnvironment, PLAYWRIGHT_OUTPUT_DIR: '.repo-local/playwright-results/desktop' } },
        { name: 'narrow', args: ['tests/e2e/playwright.mjs', 'test', '--project=narrow', ...filters],
          environment: { ...browserEnvironment, DATABASE_URL: second.url, PORT: '4174', ALLOWED_ORIGIN: 'http://127.0.0.1:4174',
            PLAYWRIGHT_OUTPUT_DIR: '.repo-local/playwright-results/narrow' } },
      ])
    } finally { await second.stop() }
  }
} catch (error) { console.error(error.message); process.exitCode = 1 }
finally { await local?.stop() }
