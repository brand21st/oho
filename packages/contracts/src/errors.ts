const STATUS_BY_CODE = {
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
} as const satisfies Record<string, number>

export type ErrorCode = keyof typeof STATUS_BY_CODE

export class AppError extends Error {
  override readonly name = 'AppError'
  readonly code: ErrorCode
  readonly status: number
  readonly details?: unknown

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message)
    this.code = code
    this.status = STATUS_BY_CODE[code]
    this.details = details
  }
}
