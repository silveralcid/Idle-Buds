import { afterEach, describe, expect, it, vi } from 'vitest'
import { decodeFeedback, renderFeedbackMarkdown } from '../../server/feedback.ts'
import type { FeedbackRow } from '../../server/feedback.ts'
import { FEEDBACK_LIMITS } from '../../server/feedback-types.ts'
import { feedbackContext, recordCommand, recordError, resetCapture } from '../../src/ui/feedback-capture.ts'

afterEach(() => { resetCapture(); vi.unstubAllGlobals() })

function browser(hash = '#market?focus=x') {
  vi.stubGlobal('window', { location: { hash }, innerWidth: 390.4, innerHeight: 844 })
}

describe('feedback capture', () => {
  it('keeps the last 10 command types, each with only a type and a result', () => {
    browser()
    for (let index = 0; index < 12; index += 1) recordCommand(`type${index}`, index % 2 ? 'rejected' : 'accepted')
    const { commands } = feedbackContext(true)
    expect(commands).toHaveLength(FEEDBACK_LIMITS.commands)
    expect(commands[0].type).toBe('type2')
    expect(commands.at(-1)).toEqual({ type: 'type11', result: 'rejected' })
  })

  it('dedupes, truncates and caps errors at five', () => {
    browser()
    recordError(new Error('same'))
    recordError(new Error('same'))
    for (let index = 0; index < 6; index += 1) recordError(`failure ${index}`)
    recordError('y'.repeat(900))
    const { errors } = feedbackContext(true)
    expect(errors).toHaveLength(FEEDBACK_LIMITS.errors)
    expect(errors.every((entry) => entry.length <= FEEDBACK_LIMITS.errorLength)).toBe(true)
    expect(new Set(errors).size).toBe(errors.length)
  })

  it('attaches no activity when switched off and produces a context the server accepts', () => {
    browser('#inventory?focus=a b<script>')
    recordCommand('startActivity', 'accepted')
    recordError('boom')
    const off = feedbackContext(false)
    expect(off).toMatchObject({ includesActivity: false, commands: [], errors: [], viewport: { width: 390, height: 844 } })
    expect(off.screen).toBe('#inventory?focus=abscript')
    const input = decodeFeedback({ kind: 'bug', category: 'other', message: 'x', context: feedbackContext(true) })
    expect(input.context.commands).toEqual([{ type: 'startActivity', result: 'accepted' }])
  })
})

describe('decodeFeedback', () => {
  const base = () => {
    browser()
    return { kind: 'feedback', category: 'idea', message: 'More buds', context: feedbackContext(false) }
  }
  it('accepts a minimal report', () => { expect(decodeFeedback(base()).message).toBe('More buds') })
  it('rejects a non-object and unknown kinds', () => {
    expect(() => decodeFeedback('x')).toThrow()
    expect(() => decodeFeedback({ ...base(), kind: 'other' })).toThrow()
  })
})

describe('renderFeedbackMarkdown', () => {
  it('fences player text so it cannot break the document', () => {
    browser()
    const row: FeedbackRow = { id: 'id1', username: 'tester', kind: 'bug', category: 'other', message: 'before\n```\n# Heading\n```', context: feedbackContext(true), created_at: '2026-12-01T00:00:00Z' }
    const markdown = renderFeedbackMarkdown([row], '2026-12-01T00:00:00Z')
    expect(markdown).toContain('````text\nbefore')
    expect(markdown).toContain('1 report(s)')
  })
})
