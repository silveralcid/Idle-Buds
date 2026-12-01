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
