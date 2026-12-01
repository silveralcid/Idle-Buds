import { resolve } from 'node:path'
import { Pool } from 'pg'
import { localDatabase } from './db-local.mjs'
import { renderWorldStatus, worldStatus } from './world-status-core.ts'

// Owner-only, read-only status of the world. Reads DATABASE_URL like feedback:export; with none set it opens
// the local development database (starting and stopping it). `--json` prints the machine-readable form.
const json = process.argv.includes('--json')
const local = process.env.DATABASE_URL ? null : await localDatabase()
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? local.url, connectionTimeoutMillis: 5_000 })
try {
  const status = await worldStatus(pool, { dataDir: resolve('.repo-local', 'postgres'), backupsDir: resolve('.repo-local', 'backups') })
  console.log(json ? JSON.stringify(status, null, 2) : renderWorldStatus(status))
} catch (error) {
  console.error(`World status failed: ${error.message}` + (error.code === '42P01' ? " (the database has no tables yet; start the game once or run npm run db:migrate)" : ""))
  process.exitCode = 1
} finally {
  await pool.end()
  await local?.stop()
}
