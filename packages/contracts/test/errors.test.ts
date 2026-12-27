import { expect, test } from 'vitest'
import { AppError, type ErrorCode } from '../src/index.js'

const expectedStatus: Record<ErrorCode, number> = {
  ROOM_UNAVAILABLE: 409,
  ROOM_GONE: 409,
  INVALID_TRANSITION: 409,
  UNIT_IN_USE: 409,
  IDEMPOTENCY_MISMATCH: 409,
  PRICE_CHANGED: 409,
  PHOTOS_CHANGED: 409,
  PHOTO_LIMIT: 409,
  LAST_PHOTO: 409,
  INVALID_STAY: 422,
  TOO_MANY_GUESTS: 422,
  TAX_NOT_CONFIGURED: 422,
  VALIDATION_FAILED: 422,
  NOT_FOUND: 404,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  RATE_LIMITED: 429,
  INTERNAL: 500,
}

test.each(Object.entries(expectedStatus) as [ErrorCode, number][])(
  '%s has status %i',
  (code, status) => {
    expect(new AppError(code, 'message').status).toBe(status)
  },
)

test('an error carries its code, message and details', () => {
  const error = new AppError('UNIT_IN_USE', 'Room 101 has bookings', { bookingIds: ['b1'] })
  expect(error).toBeInstanceOf(Error)
  expect(error).toMatchObject({
    name: 'AppError',
    code: 'UNIT_IN_USE',
    message: 'Room 101 has bookings',
    details: { bookingIds: ['b1'] },
  })
})
