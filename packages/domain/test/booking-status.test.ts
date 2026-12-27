import { expect, test } from 'vitest'
import { type BookingAction, type BookingStatus, nextStatus, occupiesRoom } from '../src/index.js'

const STATUSES: BookingStatus[] = [
  'requested',
  'awaiting_payment',
  'confirmed',
  'checked_in',
  'checked_out',
  'declined',
  'expired',
  'cancelled',
  'no_show',
]
const ACTIONS: BookingAction[] = [
  'approve',
  'decline',
  'confirm',
  'expire',
  'cancel',
  'check_in',
  'check_out',
  'no_show',
]
const ALLOWED: Record<string, BookingStatus> = {
  'requested approve': 'awaiting_payment',
  'requested decline': 'declined',
  'requested expire': 'expired',
  'requested cancel': 'cancelled',
  'awaiting_payment confirm': 'confirmed',
  'awaiting_payment expire': 'expired',
  'awaiting_payment cancel': 'cancelled',
  'expired confirm': 'confirmed',
  'confirmed check_in': 'checked_in',
  'confirmed cancel': 'cancelled',
  'confirmed no_show': 'no_show',
  'checked_in check_out': 'checked_out',
}

test.each(STATUSES.flatMap((from) => ACTIONS.map((action) => [from, action] as const)))(
  'from %s: %s',
  (from, action) => {
    const to = ALLOWED[`${from} ${action}`]
    if (to) expect(nextStatus(from, action)).toBe(to)
    else {
      expect(() => nextStatus(from, action)).toThrow(
        expect.objectContaining({ code: 'INVALID_TRANSITION' }),
      )
    }
  },
)

test('statuses that hold a room', () => {
  expect(STATUSES.filter(occupiesRoom)).toEqual([
    'awaiting_payment',
    'confirmed',
    'checked_in',
    'checked_out',
  ])
})
