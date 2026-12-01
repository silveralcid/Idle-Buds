import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { Pool } from 'pg'
import { localDatabase, migrate } from './db-local.mjs'
import { seedPlaytest } from './fixtures.ts'
import { createBackup, restoreBackup, verifyBackup } from './backup-lib.ts'

// The shipped cold backup/restore (npm run backup / restore), exercised on a newly
// created disposable cluster. Never touches .repo-local/postgres.
const local = await localDatabase({ temporary: true })
const backups = await mkdtemp(resolve('.repo-local', 'backups-test-'))
const paths = { cluster: local.directory, backups }
let pool = new Pool({ connectionString: local.url })
try {
  await migrate(local.url)
  await seedPlaytest(pool, local.url)
  const query = `SELECT a.username, p.state FROM accounts a JOIN players p ON p.account_id=a.id ORDER BY a.username`
  const before = (await pool.query(query)).rows
  assert.equal(before.length, 3)
  await pool.end()

  // Refuses while the cluster is running.
  await assert.rejects(createBackup(paths), /database is running/)
  assert.deepEqual(await readdir(backups), [])

  await local.shutdown()
  const made = await createBackup(paths)
  assert.ok(made.migrations.length > 0 && made.files.length > 0)

  // Change the world, then stop again.
  await local.restart()
  pool = new Pool({ connectionString: local.url })
  await pool.query(`DELETE FROM accounts WHERE username = (SELECT min(username) FROM accounts)`)
  assert.notDeepEqual((await pool.query(query)).rows, before)
  await pool.end()
  await assert.rejects(restoreBackup(paths, made.id), /database is running/)
  await local.shutdown()

  // A corrupted backup is detected and nothing moves.
  const victim = join(backups, made.id, 'postgres', 'local-password')
  const original = await readFile(victim)
  await writeFile(victim, 'tampered')
  assert.equal((await verifyBackup(backups, made.id)).verified, false)
  await assert.rejects(restoreBackup(paths, made.id), /failed verification/)
  assert.deepEqual((await readdir(backups)).filter((name) => name.startsWith('pre-restore')), [])
  await writeFile(victim, original)

  // Restore: current data is moved aside, never deleted.
  const done = await restoreBackup(paths, made.id)
  assert.ok(done.preRestore && (await readdir(done.preRestore)).includes('postgres'))
  await local.restart()
  pool = new Pool({ connectionString: local.url })
  assert.deepEqual((await pool.query(query)).rows, before)
  await migrate(local.url)
  const { rows } = await pool.query('SELECT count(*)::integer AS count FROM pgmigrations')
  assert.ok(rows[0].count > 0)
  console.log('PASS: backup refused while running; corruption detected; restore (with pre-restore copy kept) returned identical rows for three accounts, full player states and migration history.')
} finally {
  if (!pool.ended) await pool.end()
  await local.stop()
  await rm(backups, { recursive: true, force: true })
}
