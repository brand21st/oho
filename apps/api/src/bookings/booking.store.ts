import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto'
import { AppError } from '@easybook/contracts'
import { schema, type Tx } from '@easybook/db'
import type { BookingStatus, Quote } from '@easybook/domain'
import { and, eq, sql } from 'drizzle-orm'
import type { Property } from '../availability/availability.service.js'

const { bookings, guests } = schema
export type BookingRow = typeof bookings.$inferSelect

/** A booking as staff see it. */
export type Booking = ReturnType<typeof bookingView>

export function bookingView(row: BookingRow) {
  const { tenantId, idempotencyKey, requestHash, accessTokenHash, createdBy, ...booking } = row
  return { ...booking, quote: row.quote as Quote }
}

/** A hold or request whose time is up has ended, even before it is cleaned up. */
export function currentStatus(row: BookingRow, now: Date): BookingStatus {
  const waits = row.status === 'awaiting_payment' || row.status === 'requested'
  return waits && row.expiresAt && row.expiresAt <= now ? 'expired' : row.status
}

/** The private part of a guest's booking link. A retry can make it again; only its hash is kept. */
export const accessToken = (secret: string, bookingId: string) =>
  createHmac('sha256', secret).update(`booking/${bookingId}`).digest('base64url')
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export interface NewBooking {
  property: Property
  listingId: string
  stay: { checkIn: string; checkOut: string; quantity: number; adults: number; children: number }
  guest: { name: string; phone: string }
  /** When the guest agreed to WhatsApp messages. */
  consentAt?: Date
  source: BookingRow['source']
  status: BookingStatus
  expiresAt: Date | null
  quote: Quote
  idempotencyKey: string
  requestHash: string
  createdBy?: string
  tokenSecret: string
}

export async function insertBooking(tx: Tx, input: NewBooking): Promise<BookingRow> {
  const { property, listingId, stay, guest, consentAt, quote, tokenSecret, ...rest } = input
  const { tenantId } = property
  // The guest record keeps its first name: anyone can type any phone number.
  const [person] = await tx
    .insert(guests)
    .values({ tenantId, name: guest.name, phoneE164: guest.phone, whatsappConsentAt: consentAt })
    .onConflictDoUpdate({
      target: [guests.tenantId, guests.phoneE164],
      set: {
        whatsappConsentAt: sql`coalesce(${guests.whatsappConsentAt}, excluded.whatsapp_consent_at)`,
      },
    })
    .returning({ id: guests.id })
  const { checkIn, checkOut, quantity, adults, children } = stay
  const id = randomUUID()
  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await tx
      .insert(bookings)
      .values({
        ...rest,
        id,
        tenantId,
        propertyId: property.id,
        listingId,
        guestId: person?.id as string,
        guestName: guest.name,
        reference: newReference(),
        checkIn,
        checkOut,
        quantity,
        adults,
        children,
        quote,
        totalPaise: quote.totalPaise,
        cancellationPolicy: property.cancellationPolicy,
        accessTokenHash: sha256(accessToken(tokenSecret, id)),
      })
      .onConflictDoNothing({ target: bookings.reference })
      .returning()
    if (row) return row
  }
  throw new Error('No free booking reference found')
}

/** Without 0, O, 1 and I, which are easily mixed up when read out. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newReference = () =>
  `EB-${Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`

/** The booking already made with this key, if any. A key belongs to one set of details. */
export async function earlierBooking(
  tx: Tx,
  propertyId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<BookingRow | undefined> {
  const [earlier] = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.propertyId, propertyId), eq(bookings.idempotencyKey, idempotencyKey)))
  if (earlier && earlier.requestHash !== requestHash) {
    throw new AppError('IDEMPOTENCY_MISMATCH', 'This key was used for another booking')
  }
  return earlier
}

export async function lockedBooking(tx: Tx, bookingId: string): Promise<BookingRow | undefined> {
  const [row] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update')
  return row
}
