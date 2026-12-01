import { RULES_VERSION, SAVE_VERSION } from '../game/limits.ts'
import { FEEDBACK_LIMITS, stripControl, toWellFormed } from '../../server/feedback-types.ts'
import type { CommandResult, FeedbackContext } from '../../server/feedback-types.ts'

// Module-level recorder: errors can happen before or outside React, and the crash screen must still read them.
// Nothing here is sent anywhere. The report form shows it and the player chooses to send it.
let commands: { type: string; result: CommandResult }[] = []
let errors: string[] = []
let gameTime = 0
let installed = false

// Typed locally so this module also compiles in the server/test project, which has no DOM library.
// Replaced at build time from package.json by vite.config.ts; absent in unit tests.
declare const __BUILD_VERSION__: string | undefined
interface BrowserWindow {
  location: { hash: string }
  innerWidth: number
  innerHeight: number
  addEventListener(type: string, listener: (event: { error?: unknown; message?: string; reason?: unknown }) => void): void
}
const browser = () => (globalThis as unknown as { window: BrowserWindow }).window

export function resetCapture() {
  commands = []
  errors = []
  gameTime = 0
}

/** Only the command type is kept. Payload values (names, chat text, prices) are never recorded. */
export function recordCommand(type: string, result: CommandResult) {
  commands = [...commands, { type: type.replace(/[^A-Za-z0-9_.]/g, '').slice(0, 40) || 'unknown', result }].slice(-FEEDBACK_LIMITS.commands)
}

export function noteGameTime(lastAt: number) {
  if (Number.isSafeInteger(lastAt) && lastAt >= 0) gameTime = lastAt
}

function describe(value: unknown): string {
  const text = value instanceof Error ? `${value.name}: ${value.message}` : typeof value === 'string' ? value : 'Non-error value thrown'
  return toWellFormed(stripControl(text).replace(/\s+/g, ' ').trim().slice(0, FEEDBACK_LIMITS.errorLength))
}

/** Duplicates are ignored; only the most recent few distinct errors are kept. */
export function recordError(value: unknown) {
  const text = describe(value)
  if (!text || errors.includes(text)) return
  errors = [...errors, text].slice(-FEEDBACK_LIMITS.errors)
}

export function installErrorCapture() {
  if (installed) return
  installed = true
  browser().addEventListener('error', (event) => recordError(event.error ?? event.message))
  browser().addEventListener('unhandledrejection', (event) => recordError(event.reason))
}

export function currentScreen() {
  return browser().location.hash.replace(/[^\w#/.\-?=&:]/g, '').slice(0, 60)
}

// The server accepts 0 to 20,000; a huge or zoomed-out window must never block a report.
const clampSize = (value: number) => Math.min(20_000, Math.max(0, Math.round(value) || 0))

export function feedbackContext(includeActivity: boolean): FeedbackContext {
  return {
    build: typeof __BUILD_VERSION__ === 'string' ? __BUILD_VERSION__ : 'unknown',
    rulesVersion: RULES_VERSION,
    saveVersion: SAVE_VERSION,
    screen: currentScreen(),
    viewport: { width: clampSize(browser().innerWidth), height: clampSize(browser().innerHeight) },
    gameTime,
    includesActivity: includeActivity,
    commands: includeActivity ? commands : [],
    errors: includeActivity ? errors : [],
  }
}
