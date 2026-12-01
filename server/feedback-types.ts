// Shared by the server route and the browser forms. Pure data: no Node or DOM imports.
export const FEEDBACK_KINDS = ['bug', 'feedback', 'error'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

export const FEEDBACK_CATEGORIES: Record<FeedbackKind, readonly string[]> = {
  bug: ['gameplay', 'interface', 'performance', 'other'],
  feedback: ['idea', 'balance', 'content', 'other'],
  error: ['crash'],
}

export const FEEDBACK_LIMITS = {
  message: 2000,
  commands: 10,
  errors: 5,
  errorLength: 300,
  perHour: 10,
  errorsPerTenMinutes: 3,
} as const

export type CommandResult = 'accepted' | 'rejected' | 'unconfirmed'

export interface FeedbackContext {
  build: string
  rulesVersion: number
  saveVersion: number
  /** Location hash only, never the full URL. */
  screen: string
  viewport: { width: number; height: number }
  /** The save's `lastAt` timestamp, in milliseconds. */
  gameTime: number
  /** Whether recent activity was attached. When false both lists are empty. */
  includesActivity: boolean
  /** Command types only; payload values can hold free text and are never recorded. */
  commands: { type: string; result: CommandResult }[]
  errors: string[]
}

export interface FeedbackInput {
  kind: FeedbackKind
  category: string
  message: string
  context: FeedbackContext
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Lone surrogates cannot be stored as PostgreSQL text or jsonb. */
export const isWellFormed = (text: string) => toWellFormed(text) === text
export const toWellFormed = (text: string) => text.replace(LONE_SURROGATE, '�')

// Every control character except tab, newline and carriage return: NUL, C0, DEL and C1.
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g

export const hasControl = (text: string) => text.search(CONTROL_CHARACTERS) !== -1
export const stripControl = (text: string) => text.replace(CONTROL_CHARACTERS, '')
/** Visible escapes, so stored text can never act on a terminal or viewer. */
export const escapeControl = (text: string) => text.replace(CONTROL_CHARACTERS, (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
