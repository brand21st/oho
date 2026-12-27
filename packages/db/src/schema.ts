import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

// Column types for queries. Keys, checks and row-level security live in migrations/*.sql.

const id = () => uuid('id').primaryKey().defaultRandom()
const tenantId = () => uuid('tenant_id').notNull()
const paise = (name: string) => bigint(name, { mode: 'number' })
const instant = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => instant('created_at').notNull().defaultNow()
const updatedAt = () => instant('updated_at').notNull().defaultNow()

export const tenants = pgTable('tenants', {
  id: id(),
  name: text('name').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const members = pgTable('members', {
  id: id(),
  tenantId: tenantId(),
  userId: uuid('user_id').notNull(),
  role: text('role', { enum: ['owner', 'manager', 'front_desk', 'housekeeping'] }).notNull(),
  allProperties: boolean('all_properties').notNull().default(false),
  name: text('name'),
  email: text('email'),
  phoneE164: text('phone_e164'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const memberProperties = pgTable('member_properties', {
  id: id(),
  tenantId: tenantId(),
  memberId: uuid('member_id').notNull(),
  propertyId: uuid('property_id').notNull(),
  createdAt: createdAt(),
})

export const properties = pgTable('properties', {
  id: id(),
  tenantId: tenantId(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['hotel', 'resort', 'homestay'] }).notNull(),
  status: text('status', {
    enum: ['draft', 'in_review', 'changes_requested', 'approved', 'published', 'suspended'],
  })
    .notNull()
    .default('draft'),
  bookingMode: text('booking_mode', { enum: ['instant', 'request'] })
    .notNull()
    .default('instant'),
  paymentMode: text('payment_mode', { enum: ['full', 'deposit', 'at_property'] })
    .notNull()
    .default('full'),
  depositPercent: integer('deposit_percent'),
  cancellationPolicy: text('cancellation_policy', {
    enum: ['free_1_day', 'free_7_days', 'non_refundable'],
  })
    .notNull()
    .default('free_1_day'),
  gstRegistered: boolean('gst_registered').notNull().default(false),
  holdMinutes: integer('hold_minutes').notNull().default(30),
  requestHours: integer('request_hours').notNull().default(12),
  approvalPaymentMinutes: integer('approval_payment_minutes').notNull().default(120),
  checkInTime: time('check_in_time').notNull().default('14:00'),
  checkOutTime: time('check_out_time').notNull().default('11:00'),
  description: text('description').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  address: text('address'),
  pinCode: text('pin_code'),
  phoneE164: text('phone_e164'),
  amenities: text('amenities').array().notNull().default([]),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const propertyPhotos = pgTable('property_photos', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  path: text('path'),
  alt: text('alt').notNull(),
  width: integer('width'),
  height: integer('height'),
  position: integer('position').notNull(),
  spaceId: uuid('space_id'),
  status: text('status', { enum: ['uploading', 'processing', 'ready', 'failed'] })
    .notNull()
    .default('ready'),
  /** 0 to 4 for the photos shown first. */
  mainPosition: integer('main_position'),
  /** Where the original waits in storage until it has been prepared. */
  uploadKey: text('upload_key'),
  failure: text('failure', { enum: ['unreadable', 'too_large'] }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const photoSpaces = pgTable('photo_spaces', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  name: text('name').notNull(),
  details: text('details').notNull().default(''),
  position: integer('position').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const units = pgTable('units', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  name: text('name').notNull(),
  housekeepingStatus: text('housekeeping_status', { enum: ['clean', 'dirty', 'repair'] })
    .notNull()
    .default('clean'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const listings = pgTable('listings', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  allocationMode: text('allocation_mode', { enum: ['any', 'all'] })
    .notNull()
    .default('any'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const listingUnits = pgTable('listing_units', {
  id: id(),
  tenantId: tenantId(),
  listingId: uuid('listing_id').notNull(),
  unitId: uuid('unit_id').notNull(),
  createdAt: createdAt(),
})

export const ratePlans = pgTable('rate_plans', {
  id: id(),
  tenantId: tenantId(),
  listingId: uuid('listing_id').notNull(),
  basePaise: paise('base_paise').notNull(),
  weekendPaise: paise('weekend_paise'),
  weekendDays: integer('weekend_days').array().notNull().default([5, 6]),
  includedAdults: integer('included_adults').notNull(),
  maxAdults: integer('max_adults').notNull(),
  maxChildren: integer('max_children').notNull().default(0),
  extraAdultPaise: paise('extra_adult_paise').notNull().default(0),
  extraChildPaise: paise('extra_child_paise').notNull().default(0),
  minNights: integer('min_nights').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const rateOverrides = pgTable('rate_overrides', {
  id: id(),
  tenantId: tenantId(),
  listingId: uuid('listing_id').notNull(),
  night: date('night').notNull(),
  amountPaise: paise('amount_paise').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const guests = pgTable('guests', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  phoneE164: text('phone_e164').notNull(),
  whatsappConsentAt: instant('whatsapp_consent_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const bookings = pgTable('bookings', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  listingId: uuid('listing_id').notNull(),
  guestId: uuid('guest_id').notNull(),
  guestName: text('guest_name').notNull(),
  reference: text('reference').notNull(),
  source: text('source', { enum: ['website', 'walk_in', 'phone'] }).notNull(),
  status: text('status', {
    enum: [
      'requested',
      'awaiting_payment',
      'confirmed',
      'checked_in',
      'checked_out',
      'declined',
      'expired',
      'cancelled',
      'no_show',
    ],
  }).notNull(),
  checkIn: date('check_in').notNull(),
  checkOut: date('check_out').notNull(),
  quantity: integer('quantity').notNull(),
  adults: integer('adults').notNull(),
  children: integer('children').notNull(),
  quote: jsonb('quote').notNull(),
  totalPaise: paise('total_paise').notNull(),
  cancellationPolicy: text('cancellation_policy', {
    enum: ['free_1_day', 'free_7_days', 'non_refundable'],
  }).notNull(),
  expiresAt: instant('expires_at'),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  accessTokenHash: text('access_token_hash').notNull(),
  createdBy: uuid('created_by'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const bookingUnits = pgTable('booking_units', {
  id: id(),
  tenantId: tenantId(),
  bookingId: uuid('booking_id').notNull(),
  unitId: uuid('unit_id').notNull(),
  pinned: boolean('pinned').notNull().default(false),
  createdAt: createdAt(),
})

export const unitBlocks = pgTable('unit_blocks', {
  id: id(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  unitId: uuid('unit_id').notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  reason: text('reason').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const unitNights = pgTable(
  'unit_nights',
  {
    tenantId: tenantId(),
    propertyId: uuid('property_id').notNull(),
    unitId: uuid('unit_id').notNull(),
    night: date('night').notNull(),
    bookingId: uuid('booking_id'),
    blockId: uuid('block_id'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.unitId, t.night] })],
)

export const outbox = pgTable('outbox', {
  id: id(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  tenantId: tenantId(),
  propertyId: uuid('property_id').notNull(),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull(),
  publishedAt: instant('published_at'),
  createdAt: createdAt(),
})

export const auditLog = pgTable('audit_log', {
  id: id(),
  tenantId: tenantId(),
  actorUserId: uuid('actor_user_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  data: jsonb('data').notNull(),
  createdAt: createdAt(),
})

export const taxSlabs = pgTable('tax_slabs', {
  id: id(),
  fromPaise: paise('from_paise').notNull(),
  toPaise: paise('to_paise'),
  rateBps: integer('rate_bps').notNull(),
  effectiveFrom: date('effective_from').notNull(),
  createdAt: createdAt(),
})
