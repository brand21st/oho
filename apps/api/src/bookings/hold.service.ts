import { AppError } from '@easybook/contracts'
import type { CreateHold } from '@easybook/contracts/schemas'
import { type Db, lockProperty, schema, withTenant } from '@easybook/db'
import {
  assertBookableStay,
  type BookingStatus,
  indiaToday,
  type Quote,
  quoteStay,
  stayNights,
} from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { and, eq, sql } from 'drizzle-orm'
import { AvailabilityService, publishedProperty } from '../availability/availability.service.js'
import { InventoryRepo, roomUnavailable } from '../availability/inventory.repo.js'
import { PricingRepo } from '../availability/pricing.repo.js'
import { CLOCK, type Clock } from '../common/clock.js'
import type { ApiConfig } from '../common/config.js'
import { DB } from '../common/database.js'
import { CONFIG } from '../common/tokens.js'
import { recordChange } from '../events/record.js'
import { notFound } from '../identity/actor.js'
import {
  accessToken,
  type BookingRow,
  currentStatus,
  insertBooking,
  sha256,
} from './booking.store.js'

const { bookings, listings, properties } = schema

export interface Hold {
  bookingId: string
  reference: string
  accessToken: string
  status: BookingStatus
  expiresAt: string | null
  quote: Quote
}

/** Bookings that guests make on the website. */
@Injectable()
export class HoldService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(InventoryRepo) private readonly inventory: InventoryRepo,
    @Inject(PricingRepo) private readonly pricing: PricingRepo,
  ) {}

  /**
   * Holds a room while the guest pays, or sends the owner a request. Asking again with the same key
   * returns the first booking, so a lost connection never makes two.
   */
  create(slug: string, input: CreateHold, key: string): Promise<Hold> {
    const idempotencyKey = `guest/${key}`
    const requestHash = hashOf(input)
    return this.availability.published(slug, async (tx, { id: propertyId }) => {
      await lockProperty(tx, propertyId)
      const property = await publishedProperty(tx, propertyId) // it may have changed while waiting
      const now = this.clock.now()
      const today = indiaToday(now)
      const [earlier] = await tx
        .select()
        .from(bookings)
        .where(
          and(eq(bookings.propertyId, propertyId), eq(bookings.idempotencyKey, idempotencyKey)),
        )
      if (earlier) {
        if (earlier.requestHash === requestHash) return this.toHold(earlier)
        throw new AppError('IDEMPOTENCY_MISMATCH', 'This key was used for another booking')
      }

      assertBookableStay(input.checkIn, input.checkOut, today)
      if (!(await this.pricing.isActive(tx, propertyId, input.listingId))) throw notFound()
      await this.inventory.expireDue(tx, propertyId, now, today)
      const range = { from: input.checkIn, to: input.checkOut }
      const snapshot = await this.inventory.load(tx, propertyId, range, { now, today })
      const nights = stayNights(input.checkIn, input.checkOut)
      const allocation = this.inventory.find(snapshot, input.listingId, nights, input.quantity)
      if (!allocation) throw roomUnavailable()
      const quote = quoteStay(
        await this.pricing.plan(tx, input.listingId, range),
        input,
        await this.pricing.tax(tx, property.gstRegistered),
      )

      const asks = property.bookingMode === 'request'
      const minutes = asks ? property.requestHours * 60 : property.holdMinutes
      const expiresAt = new Date(now.getTime() + minutes * 60_000)
      const booking = await insertBooking(tx, {
        property,
        listingId: input.listingId,
        stay: input,
        guest: input.guest,
        source: 'website',
        status: asks ? 'requested' : 'awaiting_payment',
        expiresAt,
        quote,
        idempotencyKey,
        requestHash,
        tokenSecret: this.config.bookingTokenSecret,
      })
      // A request waits for the owner without taking a room.
      const changed = asks ? {} : await this.inventory.apply(tx, booking.id, allocation, { today })
      await recordChange(tx, {
        tenantId: property.tenantId,
        propertyId,
        actorUserId: null,
        action: 'booking.create',
        entityType: 'booking',
        entityId: booking.id,
        data: { status: booking.status, totalPaise: quote.totalPaise },
        event: {
          type: 'booking.created',
          bookingId: booking.id,
          ...changed,
          expiresAt: expiresAt.toISOString(),
        },
      })
      return this.toHold(booking)
    })
  }

  /** A guest's own booking, for the holder of its private link. */
  async byToken(token: string) {
    const { tenantId, bookingId } = await this.resolveToken(token)
    return withTenant(this.db, tenantId, async (tx) => {
      const [row] = await tx
        .select({ booking: bookings, property: properties, listingName: listings.name })
        .from(bookings)
        .innerJoin(properties, eq(properties.id, bookings.propertyId))
        .innerJoin(listings, eq(listings.id, bookings.listingId))
        .where(eq(bookings.id, bookingId))
      if (!row) throw notFound()
      const { booking, property, listingName } = row
      const { reference, guestName, checkIn, checkOut, quantity, adults, children } = booking
      return {
        reference,
        status: currentStatus(booking, this.clock.now()),
        expiresAt: booking.expiresAt,
        guestName,
        property: { slug: property.slug, name: property.name },
        listingName,
        checkIn,
        checkOut,
        quantity,
        adults,
        children,
        quote: booking.quote as Quote,
        totalPaise: booking.totalPaise,
        cancellationPolicy: booking.cancellationPolicy,
      }
    })
  }

  async resolveToken(token: string): Promise<{ tenantId: string; bookingId: string }> {
    const [found] = await this.db.execute<{ tenant_id: string; booking_id: string }>(
      sql`select * from resolve_booking_token(${sha256(token)})`,
    )
    if (!found) throw notFound()
    return { tenantId: found.tenant_id, bookingId: found.booking_id }
  }

  private toHold(booking: BookingRow): Hold {
    return {
      bookingId: booking.id,
      reference: booking.reference,
      accessToken: accessToken(this.config.bookingTokenSecret, booking.id),
      status: currentStatus(booking, this.clock.now()),
      expiresAt: booking.expiresAt?.toISOString() ?? null,
      quote: booking.quote as Quote,
    }
  }
}

/** The details that make two requests the same, in a fixed order. */
function hashOf({ guest, ...stay }: CreateHold): string {
  const { listingId, checkIn, checkOut, quantity, adults, children } = stay
  const details = [
    listingId,
    checkIn,
    checkOut,
    quantity,
    adults,
    children,
    guest.name,
    guest.phone,
  ]
  return sha256(JSON.stringify(details))
}
