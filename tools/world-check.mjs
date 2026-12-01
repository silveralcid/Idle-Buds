import { Pool } from 'pg'
import { localDatabase } from './db-local.mjs'
import { renderWorldCheck, worldCheck } from './world-check-core.ts'

// Owner-only, read-only save-integrity check. Reads DATABASE_URL like world:status; with none set it opens the
// local development database (starting and stopping it). `--json` prints the machine-readable form.
// Exits 1 when any save fails to load or the check itself cannot run.
const json = process.argv.includes('--json')
const local = process.env.DATABASE_URL ? null : await localDatabase()
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? local.url, connectionTimeoutMillis: 5_000 })
try {
  const check = await worldCheck(pool)
  console.log(json ? JSON.stringify(check, null, 2) : renderWorldCheck(check))
  if (check.failures.length) process.exitCode = 1
} catch (error) {
  console.error(`World check failed: ${error.message}` + (error.code === '42P01' ? ' (the database has no tables yet; start the game once or run npm run db:migrate)' : ''))
  process.exitCode = 1
} finally {
  await pool.end()
  await local?.stop()
}
