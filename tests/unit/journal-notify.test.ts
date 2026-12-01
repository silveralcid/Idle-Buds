import { describe, expect, it } from 'vitest'
import { isMuted, JOURNAL_KINDS, notifiable, noMuting, parseMuted, seenPastMuted } from '../../src/ui/journal-notify.ts'
import { defaultPreferences, parsePreferences } from '../../src/ui/preferences.ts'
import type { JournalEntry } from '../../src/game/types.ts'

const skill = (n: number): JournalEntry => ({ n, at: 0, kind: 'skill', skill: 'Mining', level: n })
const hatch = (n: number): JournalEntry => ({ n, at: 0, kind: 'hatch', speciesId: 'x' })
const entries = [skill(1), hatch(2), skill(3), hatch(4)]

describe('journal notification filter', () => {
  it('notifies for everything newer than the marker by default', () => {
    expect(notifiable(entries, 1, noMuting()).map((e) => e.n)).toEqual([2, 3, 4])
  })
  it('skips a muted kind and everything when all is muted', () => {
    expect(notifiable(entries, 0, { all: false, kinds: ['skill'] }).map((e) => e.n)).toEqual([2, 4])
    expect(notifiable(entries, 0, { all: true, kinds: [] })).toEqual([])
    expect(isMuted({ all: true, kinds: [] }, 'zone')).toBe(true)
  })
  it('counts muted entries as seen only up to the first unmuted one waiting', () => {
    const muted = { all: false, kinds: ['skill' as const] }
    expect(seenPastMuted(entries, 0, muted)).toBe(1)
    expect(seenPastMuted(entries, 1, muted)).toBeNull()
    expect(seenPastMuted([skill(5), skill(6)], 4, muted)).toBe(6)
    expect(seenPastMuted(entries, 0, noMuting())).toBeNull()
  })
  it('has a name for every kind and ignores unknown stored kinds', () => {
    expect(parseMuted({ all: true, kinds: ['hatch', 'bogus', 7] })).toEqual({ all: true, kinds: ['hatch'] })
    expect(parseMuted('x')).toEqual(noMuting())
    expect(JOURNAL_KINDS).toHaveLength(7)
  })
})

describe('preferences loading', () => {
  it('loads older stored preferences without the muting field', () => {
    const old = JSON.stringify({ collapsed: true, journalSeen: 12 })
    const loaded = parsePreferences(old)
    expect(loaded.journalMuted).toEqual(noMuting())
    expect(loaded.collapsed).toBe(true)
    expect(loaded.journalSeen).toBe(12)
  })
  it('round-trips muting and falls back to defaults on bad data', () => {
    const saved = { ...defaultPreferences(), journalMuted: { all: false, kinds: ['skill'] } }
    expect(parsePreferences(JSON.stringify(saved)).journalMuted).toEqual({ all: false, kinds: ['skill'] })
    expect(parsePreferences('{not json')).toEqual(defaultPreferences())
    expect(parsePreferences(null)).toEqual(defaultPreferences())
  })
})
