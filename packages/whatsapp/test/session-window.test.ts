import { describe, expect, it } from 'vitest'
import { isReplyWindowOpen, replyWindowEndsAt } from '../src/index.js'

const last = new Date('2027-01-10T10:00:00Z')

describe('reply window', () => {
  it('ends 24 hours after the last message from the guest', () => {
    expect(replyWindowEndsAt(last)).toEqual(new Date('2027-01-11T10:00:00Z'))
    expect(isReplyWindowOpen(last, new Date('2027-01-11T09:59:59Z'))).toBe(true)
    expect(isReplyWindowOpen(last, new Date('2027-01-11T10:00:00Z'))).toBe(false)
  })

  it('is closed when the guest has never written', () => {
    expect(isReplyWindowOpen(null, last)).toBe(false)
  })
})
