import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Pool } from 'pg'
import { allFeedback, renderFeedbackMarkdown } from '../server/feedback.ts'

/** Writes every report to `<outDir>/<timestamp>.md` and `.json`. Returns the base path without extension. */
export async function exportFeedback(pool: Pool, outDir: string, now = new Date()) {
  const rows = await allFeedback(pool)
  const stamp = now.toISOString()
  const base = join(outDir, stamp.replace(/[:.]/g, '-'))
  await mkdir(outDir, { recursive: true })
  await writeFile(`${base}.json`, JSON.stringify({ generatedAt: stamp, reports: rows }, null, 2) + '\n')
  await writeFile(`${base}.md`, renderFeedbackMarkdown(rows, stamp))
  return { base, count: rows.length }
}
