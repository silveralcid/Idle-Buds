import { mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  applyRetention, assertNoInterruptedRestore, autoBackup, wantsAutoBackup, clusterRunning, createBackup, listBackups, pidAlive, regularIds, restoreBackup, verifyBackup,
  type Paths,
} from '../../tools/backup-lib.ts'

let dir: string
let paths: Paths
let migrationsDir: string
const T0 = new Date('2026-12-01T10:00:00Z')
const later = (hours: number) => new Date(T0.getTime() + hours * 3_600_000)

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'backup-test-'))
  paths = { cluster: join(dir, 'postgres'), backups: join(dir, 'backups') }
  migrationsDir = join(dir, 'migrations')
  await mkdir(join(paths.cluster, 'data', 'base'), { recursive: true })
  await mkdir(migrationsDir)
  await writeFile(join(paths.cluster, 'data', 'PG_VERSION'), '17\n')
  await writeFile(join(paths.cluster, 'data', 'base', 'rel1'), 'world-state-one')
  await writeFile(join(paths.cluster, 'local-password'), 'secret')
  await writeFile(join(migrationsDir, '001_a.cjs'), '')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const opts = (now: Date) => ({ now, migrationsDir, packageFile: join(dir, 'none.json') })

describe('pid liveness', () => {
  it('treats ESRCH as dead and EPERM as alive', () => {
    const fail = (code: string) => () => { throw Object.assign(new Error(code), { code }) }
    expect(pidAlive(123, fail('ESRCH'))).toBe(false)
    expect(pidAlive(123, fail('EPERM'))).toBe(true)
    expect(pidAlive(123, () => true)).toBe(true)
    expect(pidAlive(0)).toBe(false)
    expect(pidAlive(process.pid)).toBe(true)
  })
  it('reads postmaster.pid and ignores stale or garbled files', async () => {
    const file = join(paths.cluster, 'data', 'postmaster.pid')
    expect(await clusterRunning(paths.cluster)).toEqual({ running: false })
    await writeFile(file, '4242\n/data\n')
    expect(await clusterRunning(paths.cluster, (pid) => pid === 4242)).toEqual({ running: true, pid: 4242 })
    expect(await clusterRunning(paths.cluster, () => false)).toEqual({ running: false })
    await writeFile(file, 'garbage')
    expect(await clusterRunning(paths.cluster, () => true)).toEqual({ running: false })
  })
})

describe('manifest and verification', () => {
  it('records sizes, hashes and context, and verifies cleanly', async () => {
    const made = await createBackup(paths, opts(T0))
    expect(made.id).toBe('20261201T100000Z')
    expect(made.migrations).toEqual(['001_a.cjs'])
    expect(made.pgVersion).toBe('17')
    const rel = made.files.find((file) => file.path === 'data/base/rel1')
    expect(rel).toMatchObject({ size: 15, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(made.files.map((file) => file.path)).toContain('local-password')
    expect((await verifyBackup(paths.backups, made.id)).verified).toBe(true)
    expect(JSON.parse(await readFile(join(paths.backups, made.id, 'manifest.json'), 'utf8')).id).toBe(made.id)
  })
  it('detects modified, missing and extra files', async () => {
    const made = await createBackup(paths, opts(T0))
    const file = join(paths.backups, made.id, 'postgres', 'data', 'base', 'rel1')
    await writeFile(file, 'world-state-ONE')
    expect((await verifyBackup(paths.backups, made.id)).problems).toEqual(['checksum mismatch: data/base/rel1'])
    await rm(file)
    expect((await verifyBackup(paths.backups, made.id)).problems).toEqual(['missing: data/base/rel1'])
    await writeFile(join(paths.backups, made.id, 'postgres', 'extra'), 'x')
    expect((await verifyBackup(paths.backups, made.id)).problems).toContain('unexpected file: extra')
    await rm(join(paths.backups, made.id, 'manifest.json'))
    expect((await verifyBackup(paths.backups, made.id)).verified).toBe(false)
  })
  it('gives same-second backups distinct ids', async () => {
    const a = await createBackup(paths, opts(T0))
    const b = await createBackup(paths, opts(T0))
    expect([a.id, b.id]).toEqual(['20261201T100000Z', '20261201T100000Z-1'])
    expect(await regularIds(paths.backups)).toEqual([b.id, a.id])
  })
})

describe('refusal', () => {
  it('refuses backup and restore while the cluster runs, changing nothing', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.cluster, 'data', 'postmaster.pid'), '77\n')
    const alive = () => true
    await expect(createBackup(paths, { ...opts(later(1)), alive })).rejects.toThrow(/running/)
    await expect(restoreBackup(paths, made.id, { alive })).rejects.toThrow(/running/)
    expect(await regularIds(paths.backups)).toEqual([made.id])
    expect(await readdir(paths.backups)).toEqual([made.id])
  })
  it('refuses a missing cluster', async () => {
    await expect(createBackup({ ...paths, cluster: join(dir, 'nope') }, opts(T0))).rejects.toThrow(/Nothing to back up/)
  })
})

describe('retention', () => {
  it('keeps exactly the newest 10 regular backups and never touches pre-restore sets', async () => {
    await mkdir(join(paths.backups, 'pre-restore-20260101T000000Z'), { recursive: true })
    for (let i = 0; i < 13; i++) await createBackup(paths, opts(later(i)))
    const ids = await regularIds(paths.backups)
    expect(ids).toHaveLength(10)
    expect(ids[0]).toBe('20261201T220000Z')
    expect(ids[9]).toBe('20261201T130000Z')
    expect(await readdir(paths.backups)).toContain('pre-restore-20260101T000000Z')
    expect(await applyRetention(paths.backups, 10)).toEqual([])
  })
})

describe('restore', () => {
  it('verifies first, moves current data aside, and restores the backup', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.cluster, 'data', 'base', 'rel1'), 'changed-after')
    const done = await restoreBackup(paths, made.id, { now: later(2) })
    expect(await readFile(join(paths.cluster, 'data', 'base', 'rel1'), 'utf8')).toBe('world-state-one')
    expect(done.preRestore).toBe(join(paths.backups, 'pre-restore-20261201T120000Z'))
    expect(await readFile(join(done.preRestore!, 'postgres', 'data', 'base', 'rel1'), 'utf8')).toBe('changed-after')
  })
  it('fails before moving anything when the backup is corrupt', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.backups, made.id, 'postgres', 'data', 'base', 'rel1'), 'tampered-data!')
    await writeFile(join(paths.cluster, 'data', 'base', 'rel1'), 'live-data')
    await expect(restoreBackup(paths, made.id, { now: later(2) })).rejects.toThrow(/failed verification/)
    expect(await readFile(join(paths.cluster, 'data', 'base', 'rel1'), 'utf8')).toBe('live-data')
    expect((await readdir(paths.backups)).filter((name) => name.startsWith('pre-restore'))).toEqual([])
    await expect(restoreBackup(paths, 'missing', { now: later(2) })).rejects.toThrow(/Invalid backup id/)
    await expect(restoreBackup(paths, '20200101T000000Z', { now: later(2) })).rejects.toThrow(/failed verification/)
  })
  it('lists corruption in backup:list data', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.backups, made.id, 'postgres', 'local-password'), 'x')
    expect((await listBackups(paths.backups)).map((info) => info.verified)).toEqual([false])
  })
})

describe('automatic backup', () => {
  const log = () => {}
  it('does nothing without a data directory', async () => {
    expect(await autoBackup({ ...paths, cluster: join(dir, 'nope') }, { ...opts(T0), log })).toBe('no-data')
  })
  it('backs up when none exists, skips when fresh, triggers on staleness and pending migrations', async () => {
    expect(await autoBackup(paths, { ...opts(T0), log })).toBe('created')
    expect(await autoBackup(paths, { ...opts(later(23)), log })).toBe('fresh')
    expect(await autoBackup(paths, { ...opts(later(25)), log })).toBe('created')
    await writeFile(join(migrationsDir, '002_b.cjs'), '')
    expect(await autoBackup(paths, { ...opts(later(26)), log })).toBe('created')
    expect(await autoBackup(paths, { ...opts(later(27)), log })).toBe('fresh')
    expect(await regularIds(paths.backups)).toHaveLength(3)
  })
  it('warns instead of throwing when the cluster is running or the backup fails', async () => {
    const messages: string[] = []
    await writeFile(join(paths.cluster, 'data', 'postmaster.pid'), '77\n')
    expect(await autoBackup(paths, { ...opts(T0), alive: () => true, log: (m) => messages.push(m) })).toBe('running')
    await rm(join(paths.cluster, 'data', 'postmaster.pid'))
    await writeFile(paths.backups, 'a file where the directory should be')
    expect(await autoBackup(paths, { ...opts(T0), log: (m) => messages.push(m) })).toBe('failed')
    expect(messages.join('\n')).toMatch(/skipped[\s\S]*WARNING/)
  })
})

describe('failure handling', () => {
  it('puts the original back when post-copy verification fails', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.cluster, 'data', 'base', 'rel1'), 'live-data')
    await expect(restoreBackup(paths, made.id, { now: later(2), verify: async () => ['forced'] })).rejects.toThrow(/original data was put back: Restored files/)
    expect(await readFile(join(paths.cluster, 'data', 'base', 'rel1'), 'utf8')).toBe('live-data')
    expect(await readFile(join(paths.cluster, 'local-password'), 'utf8')).toBe('secret')
  })
  it('names the pre-restore folder when the rollback rename fails, and play then refuses', async () => {
    const made = await createBackup(paths, opts(T0))
    await writeFile(join(paths.cluster, 'data', 'base', 'rel1'), 'live-data')
    let calls = 0
    const flaky = (async (from: string, to: string) => { if (++calls > 1) throw new Error('EBUSY'); return rename(from, to) }) as typeof rename
    const aside = join(paths.backups, 'pre-restore-20261201T120000Z')
    await expect(restoreBackup(paths, made.id, { now: later(2), verify: async () => ['forced'], rename: flaky }))
      .rejects.toThrow(new RegExp(`safe in .*pre-restore-20261201T120000Z.*Do NOT run`))
    expect(await readFile(join(aside, 'postgres', 'data', 'base', 'rel1'), 'utf8')).toBe('live-data')
    await expect(assertNoInterruptedRestore(paths)).rejects.toThrow(/moved aside by a restore/)
  })
  it('does not flag a normal missing world or an older pre-restore folder', async () => {
    await rm(paths.cluster, { recursive: true })
    await expect(assertNoInterruptedRestore(paths)).resolves.toBeUndefined()
    await mkdir(join(paths.backups, 'pre-restore-20260101T000000Z', 'postgres'), { recursive: true })
    await mkdir(join(paths.backups, '20261201T100000Z'), { recursive: true })
    await expect(assertNoInterruptedRestore(paths)).resolves.toBeUndefined()
  })
  it('never prunes the backup just created, even with a skewed clock', async () => {
    for (let i = 1; i <= 10; i++) await createBackup(paths, opts(later(i)))
    const made = await createBackup(paths, opts(new Date('2020-01-01T00:00:00Z')))
    expect(await regularIds(paths.backups)).toContain(made.id)
  })
  it('treats a future newest backup as stale', async () => {
    await createBackup(paths, opts(later(48)))
    expect(await autoBackup(paths, { ...opts(T0), log: () => {} })).toBe('created')
  })
  it('removes stale partial folders and refuses when the cluster starts mid-copy', async () => {
    await mkdir(join(paths.backups, '20200101T000000Z.partial'), { recursive: true })
    await createBackup(paths, opts(T0))
    expect((await readdir(paths.backups)).filter((name) => name.endsWith('.partial'))).toEqual([])
    let calls = 0
    const alive = () => ++calls > 1
    await writeFile(join(paths.cluster, 'data', 'postmaster.pid'), '77\n')
    await expect(createBackup(paths, { ...opts(later(1)), alive })).rejects.toThrow(/finish the backup/)
    expect(await regularIds(paths.backups)).toHaveLength(1)
    expect((await readdir(paths.backups)).filter((name) => name.endsWith('.partial'))).toEqual([])
  })
  it('refuses a symlinked cluster', async () => {
    const link = join(dir, 'link')
    await symlink(paths.cluster, link, 'junction')
    await expect(createBackup({ ...paths, cluster: link }, opts(T0))).rejects.toThrow(/symbolic link or junction/)
  })
  it('applies automatic backup only to the owned world', () => {
    expect(wantsAutoBackup({ fixtures: false })).toBe(true)
    expect(wantsAutoBackup({ fixtures: true })).toBe(false)
    expect(wantsAutoBackup({ fixtures: false, databaseUrl: 'postgresql://x' })).toBe(false)
  })
})
