import { AppError } from '@easybook/contracts'

export type BookingStatus =
  | 'requested'
  | 'awaiting_payment'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'declined'
  | 'expired'
  | 'cancelled'
  | 'no_show'

export type BookingAction =
  'approve' | 'decline' | 'confirm' | 'expire' | 'cancel' | 'check_in' | 'check_out' | 'no_show'

const NEXT: Record<BookingStatus, Partial<Record<BookingAction, BookingStatus>>> = {
  requested: {
    approve: 'awaiting_payment',
    decline: 'declined',
    expire: 'expired',
    cancel: 'cancelled',
  },
  awaiting_payment: { confirm: 'confirmed', expire: 'expired', cancel: 'cancelled' },
  expired: { confirm: 'confirmed' }, // only after its room has been won back
  confirmed: { check_in: 'checked_in', cancel: 'cancelled', no_show: 'no_show' },
  checked_in: { check_out: 'checked_out' },
  checked_out: {},
  declined: {},
  cancelled: {},
  no_show: {},
}

export function nextStatus(from: BookingStatus, action: BookingAction): BookingStatus {
  const to = NEXT[from][action]
  if (!to) {
    const words = (value: string) => value.replaceAll('_', ' ')
    throw new AppError(
      'INVALID_TRANSITION',
      `A booking that is ${words(from)} cannot be changed with "${words(action)}"`,
      { status: from },
    )
  }
  return to
}

export function occupiesRoom(status: BookingStatus): boolean {
  return ['awaiting_payment', 'confirmed', 'checked_in', 'checked_out'].includes(status)
}
