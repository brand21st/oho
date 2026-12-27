import { z } from 'zod'
import { isStaySlug, PROPERTY_KINDS } from './stays.js'

// What the API accepts. Kept apart from the package's main entry, because pages that only need
// names and types should not download the validation library.

/** Any UUID. */
export const idSchema = z.guid()

/** Postgres cannot store the NUL character. */
const longText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'), 'Contains an unusable character')
const text = (max: number) => longText(max).min(1)
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be a time like 14:00')
/** Up to one crore rupees, in whole paise. */
const paise = z.int().min(0).max(1_000_000_000)
const price = paise.min(1, 'Must be more than zero')
const localDate = z.iso.date()
const notEmpty = [
  (value: object) => Object.keys(value).length > 0,
  { message: 'Nothing to change' },
] as const

export const createTenantSchema = z.strictObject({ name: text(120) })

const propertyFields = {
  name: text(120),
  kind: z.enum(PROPERTY_KINDS),
  description: longText(5000),
  city: longText(60),
  state: longText(60),
  bookingMode: z.enum(['instant', 'request']),
  paymentMode: z.enum(['full', 'deposit', 'at_property']),
  depositPercent: z.int().min(1).max(99).nullable(),
  cancellationPolicy: z.enum(['free_1_day', 'free_7_days', 'non_refundable']),
  gstRegistered: z.boolean(),
  holdMinutes: z.int().min(5).max(1440),
  requestHours: z.int().min(1).max(72),
  approvalPaymentMinutes: z.int().min(5).max(2880),
  checkInTime: clockTime,
  checkOutTime: clockTime,
}
export const updatePropertySchema = z
  .strictObject(propertyFields)
  .partial()
  .refine(...notEmpty)
export const createPropertySchema = z
  .strictObject({
    ...propertyFields,
    slug: z.string().refine(isStaySlug, 'Use small letters, numbers and hyphens'),
  })
  .partial()
  .required({ name: true, kind: true })

export const createUnitSchema = z.strictObject({ name: text(60) })
export const updateUnitSchema = z
  .strictObject({ name: text(60), active: z.boolean() })
  .partial()
  .refine(...notEmpty)
export const housekeepingSchema = z.strictObject({ status: z.enum(['clean', 'dirty', 'repair']) })

const unitIds = z
  .array(idSchema)
  .min(1)
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, 'Each room can be listed once')
export const createListingSchema = z.strictObject({
  name: text(120),
  description: longText(5000).default(''),
  /** `all` books every room together, as for a whole home. */
  allocationMode: z.enum(['any', 'all']).default('any'),
  unitIds,
})
export const updateListingSchema = z
  .strictObject({
    name: text(120),
    description: longText(5000),
    allocationMode: z.enum(['any', 'all']),
    unitIds,
    active: z.boolean(),
  })
  .partial()
  .refine(...notEmpty)

export const ratesSchema = z
  .strictObject({
    basePaise: price,
    weekendPaise: price.nullable(),
    /** 0 = Sunday. */
    weekendDays: z.array(z.int().min(0).max(6)).max(7).default([5, 6]),
    includedAdults: z.int().min(1).max(50),
    maxAdults: z.int().min(1).max(50),
    maxChildren: z.int().min(0).max(50),
    extraAdultPaise: paise.default(0),
    extraChildPaise: paise.default(0),
    minNights: z.int().min(1).max(90).default(1),
  })
  .refine((rates) => rates.maxAdults >= rates.includedAdults, {
    path: ['maxAdults'],
    message: 'Must be at least the number of included adults',
  })

/** A null price goes back to the normal price for that night. */
export const rateOverridesSchema = z.strictObject({
  overrides: z
    .array(z.strictObject({ night: localDate, amountPaise: price.nullable() }))
    .min(1)
    .max(550)
    .refine(
      (list) => new Set(list.map((item) => item.night)).size === list.length,
      'Each night can be listed once',
    ),
})

/** Indian numbers may be typed without the country code. Always leaves as +919876543210. */
const phone = z
  .string()
  .max(25)
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .transform((value) => (/^0?[6-9]\d{9}$/.test(value) ? `+91${value.slice(-10)}` : value))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Must be a phone number with country code'))

const guest = z.strictObject({ name: text(120), phone })
const stay = {
  listingId: idSchema,
  // Checked against today's date and the booking limits in the service.
  checkIn: localDate,
  checkOut: localDate,
  quantity: z.int().min(1).max(100).default(1),
  adults: z.int().min(1).max(500),
  children: z.int().min(0).max(500).default(0),
}
export const createHoldSchema = z.strictObject({ ...stay, guest })
export const idempotencyKeySchema = z
  .string('Send an Idempotency-Key header')
  .regex(/^[\w-]{16,100}$/, 'Must be 16 to 100 letters, numbers, hyphens or underscores')

const count = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,3}$/, 'Must be a whole number')
    .transform(Number)
    .pipe(z.number().min(min).max(max))
export const availabilitySchema = z.strictObject({
  checkIn: localDate,
  checkOut: localDate,
  adults: count(1, 500),
  children: count(0, 500).default(0),
  quantity: count(1, 100).default(1),
})

export const createStaffBookingSchema = z.strictObject({
  ...stay,
  guest,
  source: z.enum(['walk_in', 'phone']),
  /** Confirms at once. Otherwise the room is held while the guest pays. */
  confirmNow: z.boolean(),
  unitIds: unitIds.optional(),
  nightlyOverridePaise: paise.optional(),
  ignoreMinNights: z.boolean().default(false),
  whatsappConsent: z.boolean().default(false),
})
export const previewChangeSchema = z.strictObject({
  checkIn: localDate,
  checkOut: localDate,
  unitIds,
})
export const changeBookingSchema = previewChangeSchema.extend({
  expectedTotalPaise: z.int().min(0), // a total can be far above the highest price of one night
})
export const createBlockSchema = z.strictObject({
  unitId: idSchema,
  startsOn: localDate,
  /** The first day the room is free again. */
  endsOn: localDate,
  reason: text(200),
})
export const calendarSchema = z.strictObject({ from: localDate, to: localDate })

export type CreateProperty = z.output<typeof createPropertySchema>
export type UpdateProperty = z.output<typeof updatePropertySchema>
export type UpdateUnit = z.output<typeof updateUnitSchema>
export type HousekeepingStatus = z.output<typeof housekeepingSchema>['status']
export type CreateListing = z.output<typeof createListingSchema>
export type UpdateListing = z.output<typeof updateListingSchema>
export type Rates = z.output<typeof ratesSchema>
export type RateOverrides = z.output<typeof rateOverridesSchema>['overrides']
export type CreateHold = z.output<typeof createHoldSchema>
export type AvailabilityQuery = z.output<typeof availabilitySchema>
export type CreateStaffBooking = z.output<typeof createStaffBookingSchema>
export type PreviewChange = z.output<typeof previewChangeSchema>
export type ChangeBooking = z.output<typeof changeBookingSchema>
export type CreateBlock = z.output<typeof createBlockSchema>
