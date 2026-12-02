import { useState } from 'react'
import { PRODUCTION_SKILLS } from '../data/index.ts'
import type { Destination } from './view-model.ts'
import { noMuting, parseMuted, type JournalMuted } from './journal-notify.ts'
import { parsePins } from './pins-model.ts'
import { parseEquipmentWishes, parseMarketWatches } from './acquisition-model.ts'

export const navigationGroups = ['account', 'community', 'activities'] as const
export type NavigationGroup = typeof navigationGroups[number]
export const groupLabels = { account: 'Account', community: 'Community', activities: 'Activities' }
export const defaultEntries: Record<NavigationGroup, Destination[]> = {
  account: ['overview', 'inventory', 'buds', 'formation', 'nursery', 'journal', 'statistics', 'encyclopedia'],
  community: ['market', 'community', 'ranked'],
  activities: ['combat', ...PRODUCTION_SKILLS],
}
export interface Preferences {
  collapsed: boolean
  activityIcons: boolean
  groups: NavigationGroup[]
  entries: Record<NavigationGroup, Destination[]>
  reducedMotion: boolean
  guide: boolean
  /** Highest journal entry number already shown; null until first read, then adopted from the save. */
  journalSeen: number | null
  /** Journal kinds whose toasts are muted; the Journal still records them. Kept across an interface reset. */
  journalMuted: JournalMuted
  /** Selected existing goals and milestone IDs; presentation only, scoped to this account/browser. */
  pins: string[]
  /** Desired gear definitions and market definitions; never owned-instance or gameplay state. */
  equipmentWishes: string[]
  marketWatches: string[]
}

export function defaultPreferences(): Preferences {
  return { collapsed: false, activityIcons: false, groups: [...navigationGroups], entries: structuredClone(defaultEntries), reducedMotion: false, guide: true, journalSeen: null, journalMuted: noMuting(), pins: [], equipmentWishes: [], marketWatches: [] }
}

function order<T extends string>(value: unknown, defaults: readonly T[]): T[] {
  const known = Array.isArray(value) ? value.filter((item): item is T => defaults.includes(item)) : []
  return [...new Set([...known, ...defaults])]
}

/** Builds preferences from stored JSON; missing or malformed fields (including older saves) fall back to defaults. */
export function parsePreferences(raw: string | null): Preferences {
  const defaults = defaultPreferences()
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<Preferences> | null
    if (!saved || typeof saved !== 'object') return defaults
    return {
      collapsed: saved.collapsed === true, activityIcons: saved.activityIcons === true,
      reducedMotion: saved.reducedMotion === true, guide: saved.guide !== false,
      journalSeen: Number.isSafeInteger(saved.journalSeen) && saved.journalSeen! >= 0 ? saved.journalSeen! : null,
      journalMuted: parseMuted(saved.journalMuted),
      pins: parsePins(saved.pins),
      equipmentWishes: parseEquipmentWishes(saved.equipmentWishes),
      marketWatches: parseMarketWatches(saved.marketWatches),
      groups: order(saved.groups, navigationGroups),
      entries: Object.fromEntries(navigationGroups.map((group) => [group, order(saved.entries?.[group], defaultEntries[group])])) as Preferences['entries'],
    }
  } catch { return defaults }
}

// Browser preferences contain presentation only. Accounts/progression are always server saved.
export function usePreferences(username: string) {
  const key = `idle-buds:ui:v1:${username.toLowerCase()}`
  const [preferences, setPreferences] = useState(() => { try { return parsePreferences(localStorage.getItem(key)) } catch { return defaultPreferences() } })
  const [stored, setStored] = useState(true)
  function update(change: Partial<Preferences>) {
    setPreferences((current) => {
      if ((Object.keys(change) as (keyof Preferences)[]).every((name) => Object.is(current[name], change[name]))) return current
      const next = { ...current, ...change }
      try { localStorage.setItem(key, JSON.stringify(next)); setStored(true) }
      catch { setStored(false) }
      return next
    })
  }
  return { preferences, update, stored }
}

export function move<T>(items: readonly T[], index: number, direction: number): T[] {
  const next = [...items]
  const target = index + direction
  if (target >= 0 && target < next.length) [next[index], next[target]] = [next[target], next[index]]
  return next
}
