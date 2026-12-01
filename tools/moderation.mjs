import { userInfo } from 'node:os'
import { Pool } from 'pg'
import { localDatabase } from './db-local.mjs'
import { hideMessage, listReports, renderReport, renderReports, resolveReport, restoreMessage, showReport } from './moderation-core.ts'

// Owner-only moderation. Reads DATABASE_URL like feedback:export and world:status; with none set it opens the
// local development database (starting and stopping it). Hides and restores reuse server/moderation.ts and are logged.
const USAGE = `Usage: npm run moderation -- <command>
  list [--status pending|resolved|all] [--json]
  show <reportId> [--json]
  hide <messageId> --note "why"
  restore <messageId> --note "why"
  resolve <reportId> --note "why"`
const rest = process.argv.slice(2)
const take = (name) => {
  const i = rest.indexOf(name)
  if (i < 0) return undefined
  const value = rest[i + 1] ?? ''
  rest.splice(i, 2)
  return value
}
const jsonAt = rest.indexOf('--json')
const json = jsonAt >= 0
if (json) rest.splice(jsonAt, 1)
const status = take('--status')
const note = take('--note')
const [command, target, ...extra] = rest
const writes = ['hide', 'restore', 'resolve'].includes(command)
const valid = !extra.length && !rest.some((a) => a.startsWith('--')) && (command === 'list' ? !target && note === undefined
  : (writes || command === 'show') && Boolean(target) && status === undefined && (writes || note === undefined) && (!json || command === 'show'))
if (!valid) {
  console.error(USAGE)
  process.exit(1)
}
const local = process.env.DATABASE_URL ? null : await localDatabase()
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? local.url, connectionTimeoutMillis: 5_000 })
try {
  if (command === 'list') {
    const reports = await listReports(pool, { status })
    console.log(json ? JSON.stringify(reports, null, 2) : renderReports(reports))
  } else if (command === 'show') {
    const report = await showReport(pool, target)
    if (!report) {
      console.error('No report matched that id.')
      process.exitCode = 1
    } else console.log(json ? JSON.stringify(report, null, 2) : renderReport(report))
  } else {
    const run = command === 'hide' ? hideMessage : command === 'restore' ? restoreMessage : resolveReport
    if (await run(pool, target, note ?? '', { actor: userInfo().username })) console.log(`Done: ${command} ${target}.`)
    else {
      console.error('No record matched the specified identifier.')
      process.exitCode = 1
    }
  }
} catch (error) {
  console.error(`Moderation failed: ${error.message}` + (error.code === '42P01' || error.code === '42703' ? ' (the database is not migrated; run npm run db:migrate)' : ''))
  process.exitCode = 1
} finally {
  await pool.end()
  await local?.stop()
}
