export type WhatsAppErrorCode =
  | 'INVALID_ID'
  | 'INVALID_RECIPIENT'
  | 'INVALID_TEXT'
  | 'INVALID_BUTTON'
  | 'TEMPLATE_VALUES'
  | 'UNSAFE_MEDIA_LINK'
  | 'MEDIA_TOO_LARGE'

// A problem found on our side. Trying again with the same input gives the same result.
export class WhatsAppError extends Error {
  override readonly name = 'WhatsAppError'
  readonly code: WhatsAppErrorCode

  constructor(code: WhatsAppErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

export type MetaErrorReason =
  | 'token'
  | 'permission'
  | 'not_found'
  | 'invalid_request'
  | 'rate_limit'
  | 'temporary'
  | 'account_blocked'
  | 'number_not_registered'
  | 'payment'
  | 'recipient'
  | 'template'
  | 'window_closed'
  | 'unknown'

// https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
const REASONS: [MetaErrorReason, number[]][] = [
  ['token', [0, 190]],
  ['permission', [3, 10, 131005]],
  ['not_found', [33]],
  ['invalid_request', [100, 131008, 131009]],
  ['rate_limit', [4, 17, 32, 613, 80007, 130429, 131048, 131056]],
  ['temporary', [1, 2, 131000, 131016, 131057, 133004]],
  ['account_blocked', [368, 131031]],
  ['number_not_registered', [133010]],
  ['payment', [131042]],
  ['recipient', [131021, 131026, 131030, 131049, 131050]],
  ['window_closed', [131047]],
]
const REASON_BY_CODE = new Map(REASONS.flatMap(([reason, codes]) => codes.map((c) => [c, reason])))

function reasonFor(code: number | undefined, subcode: number | undefined): MetaErrorReason {
  if (code === undefined) return 'unknown'
  if (code === 100 && subcode === 33) return 'not_found'
  if (code >= 200 && code <= 299) return 'permission'
  if (code >= 132000 && code <= 132999) return 'template'
  return REASON_BY_CODE.get(code) ?? 'unknown'
}

export interface MetaErrorFields {
  httpStatus: number
  code?: number | undefined
  subcode?: number | undefined
  traceId?: string | undefined
  retryable?: boolean | undefined
  maybeSent?: boolean | undefined
}

// A failed call to Meta. `httpStatus` is 0 when no answer came. Check `maybeSent` before trying a
// send again: it is true when Meta may have received the message although the call failed.
// The message can contain what Meta said about a guest's number: do not log it.
export class MetaError extends Error {
  override readonly name = 'MetaError'
  readonly httpStatus: number
  readonly code?: number
  readonly subcode?: number
  readonly traceId?: string
  readonly reason: MetaErrorReason
  readonly retryable: boolean
  readonly maybeSent: boolean

  constructor(message: string, fields: MetaErrorFields) {
    super(message)
    this.httpStatus = fields.httpStatus
    if (fields.code !== undefined) this.code = fields.code
    if (fields.subcode !== undefined) this.subcode = fields.subcode
    if (fields.traceId !== undefined) this.traceId = fields.traceId
    this.reason = reasonFor(fields.code, fields.subcode)
    this.maybeSent = fields.maybeSent ?? false
    this.retryable = fields.retryable ?? this.#mayWorkLater()
  }

  // Meta's own code says more than the HTTP status: a paused template can arrive as a 500.
  #mayWorkLater(): boolean {
    if (this.reason === 'rate_limit' || this.reason === 'temporary') return true
    if (this.reason !== 'unknown') return false
    return [0, 408, 429].includes(this.httpStatus) || this.httpStatus >= 500
  }
}
