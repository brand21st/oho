import { describe, expect, it } from 'vitest'
import { canApplyStatus, type MessageStatus } from '../src/index.js'

describe('canApplyStatus', () => {
  it('moves forward and may skip steps', () => {
    expect(canApplyStatus('queued', 'sending')).toBe(true)
    expect(canApplyStatus('sending', 'sent')).toBe(true)
    expect(canApplyStatus('sent', 'read')).toBe(true)
    expect(canApplyStatus('delivered', 'read')).toBe(true)
  })

  it('never goes back or repeats', () => {
    expect(canApplyStatus('read', 'delivered')).toBe(false)
    expect(canApplyStatus('read', 'sent')).toBe(false)
    expect(canApplyStatus('delivered', 'delivered')).toBe(false)
  })

  it('accepts a failure only before delivery, and nothing after it', () => {
    for (const status of ['queued', 'sending', 'sent'] as const) {
      expect(canApplyStatus(status, 'failed')).toBe(true)
    }
    expect(canApplyStatus('delivered', 'failed')).toBe(false)
    expect(canApplyStatus('read', 'failed')).toBe(false)
    expect(canApplyStatus('failed', 'read')).toBe(false)
    expect(canApplyStatus('failed', 'failed')).toBe(false)
  })

  it('accepts any known status when there is none yet, and no unknown one', () => {
    expect(canApplyStatus(null, 'delivered')).toBe(true)
    expect(canApplyStatus(null, 'failed')).toBe(true)
    expect(canApplyStatus(null, 'deleted')).toBe(false)
    expect(canApplyStatus('sent', 'toString')).toBe(false)
  })

  it('ends as read whatever order Meta sends', () => {
    for (const order of [
      ['delivered', 'read', 'sent'],
      ['read', 'sent', 'delivered'],
      ['sent', 'delivered', 'read'],
    ]) {
      let status: MessageStatus = 'sending'
      for (const next of order) if (canApplyStatus(status, next)) status = next as MessageStatus
      expect(status).toBe('read')
    }
  })
})
