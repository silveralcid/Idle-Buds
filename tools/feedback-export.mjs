import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Pool } from 'pg'
import { allFeedback, renderFeedbackMarkdown } from '../server/feedback.ts'
import { localDatabase } from './db-local.mjs'

// Owner-only export. Reads DATABASE_URL like the moderation tool; with none set it opens the local
// development database like `npm run dev:server`. Output goes to ignored artifacts/ and holds private player text.
const local = process.env.DATABASE_URL ? null : await localDatabase()
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? local.url, connectionTimeoutMillis: 5_000 })
try {
  const rows = await allFeedback(pool)
  const stamp = new Date().toISOString()
  const base = resolve('artifacts', 'feedback', stamp.replace(/[:.]/g, '-'))
  await mkdir(resolve('artifacts', 'feedback'), { recursive: true })
  await writeFile(`${base}.json`, JSON.stringify({ generatedAt: stamp, reports: rows }, null, 2) + '\n')
  await writeFile(`${base}.md`, renderFeedbackMarkdown(rows, stamp))
  console.log(`Exported ${rows.length} report(s) to ${base}.md and ${base}.json`)
} catch (error) {
  console.error(`Feedback export failed: ${error.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
  await local?.stop()
}
