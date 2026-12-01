import { resolve } from 'node:path'
import { Pool } from 'pg'
import { localDatabase } from './db-local.mjs'
import { exportFeedback } from './feedback-export-core.ts'

// Owner-only export. Reads DATABASE_URL like the moderation tool; with none set it opens the local
// development database like `npm run dev:server`. Output goes to ignored artifacts/ and holds private player text.
const local = process.env.DATABASE_URL ? null : await localDatabase()
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? local.url, connectionTimeoutMillis: 5_000 })
try {
  const { base, count } = await exportFeedback(pool, resolve('artifacts', 'feedback'))
  console.log(`Exported ${count} report(s) to ${base}.md and ${base}.json`)
} catch (error) {
  console.error(`Feedback export failed: ${error.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
  await local?.stop()
}
