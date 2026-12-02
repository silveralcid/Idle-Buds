import { describe, expect, it } from 'vitest'
import { playPreflight, type WorldCheck } from '../../tools/world-check-core.ts'

const check = (failures: WorldCheck['failures'], total = 3): WorldCheck => ({
  checkedAt: '2026-12-01T12:00:00.000Z', total, loaded: total - failures.length, saveVersions: { 4: total }, failures,
})

describe('playPreflight', () => {
  it('starts with one line when every save loads', () => {
    expect(playPreflight(check([]))).toEqual({ start: true, lines: ['World check: 3 of 3 saves load.'] })
    expect(playPreflight(check([], 0)).start).toBe(true)
  })

  it('refuses a failing save with the report and the override', () => {
    const verdict = playPreflight(check([{ accountId: 'acct-1', version: '4', error: 'bad save' }]))
    const text = verdict.lines.join('\n')
    expect(verdict.start).toBe(false)
    expect(text).toContain('acct-1 (v4): bad save')
    expect(text).toContain('--skip-world-check')
    expect(text).toContain('.repo-local/backups')
  })

  it('starts when skipped, even with failing saves, and says so', () => {
    const verdict = playPreflight(check([{ accountId: 'acct-1', version: '4', error: 'bad save' }]), { skip: true })
    expect(verdict.start).toBe(true)
    expect(verdict.lines.join('\n')).toContain('skipped')
  })

  it('refuses when the check itself fails', () => {
    const verdict = playPreflight(new Error('connection refused'))
    expect(verdict.start).toBe(false)
    expect(verdict.lines.join('\n')).toContain('connection refused')
    expect(verdict.lines.join('\n')).toContain('--skip-world-check')
  })
})
