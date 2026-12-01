import { resolve } from 'node:path'
import { createBackup, listBackups, restoreBackup, type Paths } from './backup-lib.ts'

// npm run backup | backup:list | restore -- <id>. Cold copies of .repo-local/postgres only.
const root = resolve('.repo-local')
const paths: Paths = { cluster: resolve(root, 'postgres'), backups: resolve(root, 'backups') }
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`
const [command, id] = process.argv.slice(2)

try {
  if (command === 'create') {
    const made = await createBackup(paths)
    console.log(`Backup ${made.id}: ${made.files.length} files, ${mb(made.totalSize)} in ${resolve(paths.backups, made.id)}`)
  } else if (command === 'list') {
    const all = await listBackups(paths.backups)
    if (!all.length) console.log('No backups yet. Run "npm run backup" with the server stopped.')
    for (const { id: name, manifest, verified, problems } of all) {
      console.log(`${name}  ${manifest?.createdAt ?? 'unknown time'}  ${manifest ? mb(manifest.totalSize) : '-'}  ${verified ? 'verified' : `CORRUPT (${problems[0]})`}`)
    }
  } else if (command === 'restore') {
    if (!id) throw new Error('Usage: npm run restore -- <backup id>   (see npm run backup:list)')
    const done = await restoreBackup(paths, id)
    console.log(`Restored ${done.id}.${done.preRestore ? ` The previous data was kept in ${done.preRestore}.` : ''}`)
  } else throw new Error('Usage: node tools/backup.ts create|list|restore <id>')
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
