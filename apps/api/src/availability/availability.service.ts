import { AppError, type ErrorCode, isStaySlug } from '@easybook/contracts'
import type { AvailabilityQuery } from '@easybook/contracts/schemas'
import { type Db, schema, type Tx, withTenant } from '@easybook/db'
import { assertBookableStay, indiaToday, type Quote, quoteStay, stayNights } from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { notFound } from '../identity/actor.js'
import { InventoryRepo } from './inventory.repo.js'
import { PricingRepo } from './pricing.repo.js'

const { properties, listings, ratePlans } = schema
export type Property = typeof properties.$inferSelect

export interface AvailableListing {
  listingId: string
  name: string
  available: boolean
  quote: Quote | null
  reason?: ErrorCode
}

@Injectable()
export class AvailabilityService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(InventoryRepo) private readonly inventory: InventoryRepo,
    @Inject(PricingRepo) private readonly pricing: PricingRepo,
  ) {}

  /** What a guest can book. It gives the same answer as trying to book, without changing anything. */
  search(slug: string, stay: AvailabilityQuery): Promise<AvailableListing[]> {
    return this.published(slug, async (tx, property) => {
      const now = this.clock.now()
      const today = indiaToday(now)
      assertBookableStay(stay.checkIn, stay.checkOut, today)
      const range = { from: stay.checkIn, to: stay.checkOut }
      const rows = await tx
        .select({ id: listings.id, name: listings.name })
        .from(listings)
        .innerJoin(ratePlans, eq(ratePlans.listingId, listings.id))
        .where(and(eq(listings.propertyId, property.id), eq(listings.active, true)))
        .orderBy(asc(listings.name))
      const plans = await this.pricing.plans(
        tx,
        rows.map((row) => row.id),
        range,
      )
      const tax = await this.pricing.tax(tx, property.gstRegistered)
      const snapshot = await this.inventory.load(tx, property.id, range, { now, today })
      const nights = stayNights(stay.checkIn, stay.checkOut)

      return rows.flatMap(({ id, name }): AvailableListing[] => {
        const plan = plans.get(id)
        if (!plan) return []
        let quote: Quote
        try {
          quote = quoteStay(plan, stay, tax)
        } catch (error) {
          if (!(error instanceof AppError)) throw error
          return [{ listingId: id, name, available: false, quote: null, reason: error.code }]
        }
        if (this.inventory.find(snapshot, id, nights, stay.quantity)) {
          return [{ listingId: id, name, available: true, quote }]
        }
        return [{ listingId: id, name, available: false, quote, reason: 'ROOM_UNAVAILABLE' }]
      })
    })
  }

  property(slug: string) {
    return this.published(slug, async (tx, property) => {
      const rows = await tx
        .select({
          id: listings.id,
          name: listings.name,
          description: listings.description,
          maxAdults: ratePlans.maxAdults,
          maxChildren: ratePlans.maxChildren,
          minNights: ratePlans.minNights,
        })
        .from(listings)
        .innerJoin(ratePlans, eq(ratePlans.listingId, listings.id))
        .where(and(eq(listings.propertyId, property.id), eq(listings.active, true)))
        .orderBy(asc(listings.name))
      const { name, kind, description, city, state } = property
      const { bookingMode, paymentMode, depositPercent, cancellationPolicy } = property
      return {
        slug: property.slug,
        name,
        kind,
        description,
        city,
        state,
        bookingMode,
        paymentMode,
        depositPercent,
        cancellationPolicy,
        checkInTime: property.checkInTime.slice(0, 5),
        checkOutTime: property.checkOutTime.slice(0, 5),
        listings: rows,
      }
    })
  }

  /** Runs `work` for a published property. Any other is "not found". */
  async published<T>(slug: string, work: (tx: Tx, property: Property) => Promise<T>): Promise<T> {
    if (!isStaySlug(slug)) throw notFound()
    const [found] = await this.db.execute<{ tenant_id: string; property_id: string }>(
      sql`select * from resolve_published_property(${slug})`,
    )
    if (!found) throw notFound()
    return withTenant(this.db, found.tenant_id, async (tx) =>
      work(tx, await publishedProperty(tx, found.property_id)),
    )
  }
}

export async function publishedProperty(tx: Tx, propertyId: string): Promise<Property> {
  const [property] = await tx.select().from(properties).where(eq(properties.id, propertyId))
  if (property?.status !== 'published') throw notFound()
  return property
}
