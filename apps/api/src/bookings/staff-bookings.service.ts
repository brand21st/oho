import { AppError, can } from '@easybook/contracts'
import type {
  ChangeBooking,
  CreateBlock,
  CreateStaffBooking,
  PreviewChange,
} from '@easybook/contracts/schemas'
import { type Db, lockProperty, schema, type Tx, withTenant } from '@easybook/db'
import {
  addDays,
  assertBookableStay,
  daysBetween,
  earlierDate,
  indiaTime,
  indiaToday,
  type LocalDate,
  laterDate,
  MAX_DAYS_AHEAD,
  MAX_NIGHTS,
  type NightPrice,
  type Quote,
  quoteStay,
  stayNights,
} from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, gt, gte, inArray, lt, or, sql } from 'drizzle-orm'
import type { Property } from '../availability/availability.service.js'
import {
  InventoryRepo,
  type NightRange,
  roomTaken,
  roomUnavailable,
} from '../availability/inventory.repo.js'
import { PricingRepo } from '../availability/pricing.repo.js'
import { CLOCK, type Clock } from '../common/clock.js'
import type { ApiConfig } from '../common/config.js'
import { DB } from '../common/database.js'
import { CONFIG } from '../common/tokens.js'
import { recordChange } from '../events/record.js'
import { type Actor, assertCan, assertPropertyAccess, notFound } from '../identity/actor.js'
import {
  type Booking,
  type BookingRow,
  bookingView,
  currentStatus,
  earlierBooking,
  insertBooking,
  sha256,
} from './booking.store.js'
import { LifecycleService, type Moment } from './lifecycle.service.js'

const { bookings, bookingUnits, guests, properties, unitBlocks, unitNights, units } = schema

const MAX_CALENDAR_DAYS = 62

/** What the front desk does: the calendar, walk-ins, changes to a stay, and closed rooms. */
@Injectable()
export class StaffBookingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(InventoryRepo) private readonly inventory: InventoryRepo,
    @Inject(PricingRepo) private readonly pricing: PricingRepo,
    @Inject(LifecycleService) private readonly lifecycle: LifecycleService,
  ) {}

  calendar(actor: Actor, propertyId: string, { from, to }: NightRange) {
    const days = daysBetween(from, to)
    if (days < 1 || days > MAX_CALENDAR_DAYS) {
      throw new AppError('VALIDATION_FAILED', `Choose 1 to ${MAX_CALENDAR_DAYS} days`)
    }
    return this.atProperty(actor, propertyId, async (tx) => {
      const now = this.clock.now()
      const nights = await tx
        .select({
          bookingId: unitNights.bookingId,
          unitId: unitNights.unitId,
          night: unitNights.night,
        })
        .from(unitNights)
        .where(
          and(
            eq(unitNights.propertyId, propertyId),
            gte(unitNights.night, from),
            lt(unitNights.night, to),
          ),
        )
        .orderBy(asc(unitNights.night), asc(unitNights.unitId))
      const rows = await tx
        .select({ booking: bookings, guestPhone: guests.phoneE164 })
        .from(bookings)
        .innerJoin(guests, eq(guests.id, bookings.guestId))
        .where(
          and(
            eq(bookings.propertyId, propertyId),
            lt(bookings.checkIn, to),
            gt(bookings.checkOut, from),
            inArray(bookings.status, [
              'requested',
              'awaiting_payment',
              'confirmed',
              'checked_in',
              'checked_out',
              'no_show',
            ]),
          ),
        )
        .orderBy(asc(bookings.checkIn), asc(bookings.createdAt), asc(bookings.id))
      const blocks = await tx
        .select({
          id: unitBlocks.id,
          unitId: unitBlocks.unitId,
          startsOn: unitBlocks.startsOn,
          endsOn: unitBlocks.endsOn,
          reason: unitBlocks.reason,
        })
        .from(unitBlocks)
        .where(
          and(
            eq(unitBlocks.propertyId, propertyId),
            lt(unitBlocks.startsOn, to),
            gt(unitBlocks.endsOn, from),
          ),
        )
        .orderBy(asc(unitBlocks.startsOn), asc(unitBlocks.id))
      // A room that was switched off still shows while it has something on these days.
      const used = [...new Set([...nights, ...blocks].map((row) => row.unitId))]
      const rooms = await tx
        .select({
          id: units.id,
          name: units.name,
          active: units.active,
          housekeepingStatus: units.housekeepingStatus,
        })
        .from(units)
        .where(
          and(
            eq(units.propertyId, propertyId),
            or(eq(units.active, true), used.length > 0 ? inArray(units.id, used) : undefined),
          ),
        )
        .orderBy(asc(units.name))

      const byBooking = Map.groupBy(nights, (row) => row.bookingId)
      return {
        units: rooms,
        bookings: rows.flatMap(({ booking, guestPhone }) => {
          if (currentStatus(booking, now) === 'expired') return []
          const own = Map.groupBy(byBooking.get(booking.id) ?? [], (row) => row.unitId)
          // Only a request has no room. Any other stay without one is over, such as after leaving early.
          if (own.size === 0 && booking.status !== 'requested') return []
          const { id, reference, status, source, guestName, listingId, expiresAt } = booking
          const { checkIn, checkOut, quantity, adults, children, totalPaise } = booking
          return [
            {
              id,
              reference,
              status,
              source,
              guestName,
              guestPhone,
              listingId,
              checkIn,
              checkOut,
              quantity,
              adults,
              children,
              totalPaise,
              expiresAt,
              rooms: [...own].map(([unitId, held]) => ({
                unitId,
                nights: held.map((row) => row.night),
              })),
            },
          ]
        }),
        blocks,
      }
    })
  }

  /** A walk-in or a phone booking. Sending it again with the same key returns the first. */
  create(
    actor: Actor,
    propertyId: string,
    input: CreateStaffBooking,
    key: string,
  ): Promise<Booking> {
    const { nightlyOverridePaise, ignoreMinNights } = input
    if (nightlyOverridePaise !== undefined || ignoreMinNights) assertCan(actor, 'booking.override')
    const idempotencyKey = `staff/${key}`
    const requestHash = sha256(JSON.stringify(input)) // checked input, so always in the same order
    return this.atProperty(actor, propertyId, async (tx) => {
      await lockProperty(tx, propertyId)
      const property = await propertyRow(tx, propertyId) // it may have changed while waiting
      const now = this.clock.now()
      const today = indiaToday(now)
      const earlier = await earlierBooking(tx, propertyId, idempotencyKey, requestHash)
      if (earlier) return { ...bookingView(earlier), status: currentStatus(earlier, now) }

      const { listingId, checkIn, checkOut, quantity } = input
      // Until check-out time, a guest who walks in after midnight can still have last night's room.
      const isStillNight = indiaTime(now) < property.checkOutTime.slice(0, 5)
      assertBookableStay(checkIn, checkOut, isStillNight ? addDays(today, -1) : today)
      if (!(await this.pricing.isActive(tx, propertyId, listingId))) throw notFound()
      await this.inventory.expireDue(tx, propertyId, now)
      const range = { from: checkIn, to: checkOut }
      const snapshot = await this.inventory.load(tx, propertyId, range, { now, today })
      const nights = stayNights(checkIn, checkOut)
      const allocation = input.unitIds
        ? this.inventory.choose(snapshot, { listingId, nights, quantity }, input.unitIds)
        : this.inventory.find(snapshot, listingId, nights, quantity)
      if (!allocation) throw roomUnavailable()

      const plan = await this.pricing.plan(tx, listingId, range)
      const tax = await this.pricing.tax(tx, property.gstRegistered)
      const quote = quoteStay(plan, input, tax, { nightlyOverridePaise, ignoreMinNights })
      const listPrice = quoteStay(plan, input, tax, { ignoreMinNights })
      const expiresAt = input.confirmNow
        ? null
        : new Date(now.getTime() + property.holdMinutes * 60_000)
      const booking = await insertBooking(tx, {
        property,
        listingId,
        stay: input,
        guest: input.guest,
        consentAt: input.whatsappConsent ? now : undefined,
        source: input.source,
        status: input.confirmNow ? 'confirmed' : 'awaiting_payment',
        expiresAt,
        quote,
        idempotencyKey,
        requestHash,
        createdBy: actor.userId,
        tokenSecret: this.config.bookingTokenSecret,
      })
      const changed = await this.inventory.apply(tx, booking.id, allocation, {
        today: earlierDate(checkIn, today),
        pinned: input.unitIds !== undefined,
      })
      await recordChange(tx, {
        tenantId: actor.tenantId,
        propertyId,
        actorUserId: actor.userId,
        action: 'booking.create',
        entityType: 'booking',
        entityId: booking.id,
        data: {
          status: booking.status,
          totalPaise: quote.totalPaise,
          listTotalPaise: listPrice.totalPaise,
          ...(ignoreMinNights && { ignoreMinNights }),
        },
        event: {
          type: 'booking.created',
          bookingId: booking.id,
          ...changed,
          ...(expiresAt && { expiresAt: expiresAt.toISOString() }),
        },
      })
      return bookingView(booking)
    })
  }

  /** What a change would cost. Fails for the same reasons as the change itself. */
  previewChange(actor: Actor, bookingId: string, wanted: PreviewChange) {
    return this.lifecycle.asStaff(actor, bookingId, async (tx, booking, moment) => {
      const { newQuote } = await this.planChange(tx, actor, booking, wanted, moment)
      const oldQuote = booking.quote as Quote
      return { oldQuote, newQuote, differencePaise: newQuote.totalPaise - booking.totalPaise }
    })
  }

  /** Changes dates or rooms. The person must have seen the price it leads to. */
  change(actor: Actor, bookingId: string, wanted: ChangeBooking): Promise<Booking> {
    return this.lifecycle.asStaff(actor, bookingId, async (tx, booking, moment) => {
      const { now, today } = moment
      const { propertyId } = booking
      const plan = await this.planChange(tx, actor, booking, wanted, moment)
      const { newQuote, allocation, current } = plan
      if (newQuote.totalPaise !== wanted.expectedTotalPaise) {
        throw new AppError('PRICE_CHANGED', 'The price is different now', { newQuote })
      }
      await this.inventory.expireDue(tx, propertyId, now)
      const { checkIn, checkOut } = wanted
      // Nights of the old dates that have passed no longer belong to this stay.
      if (checkIn !== booking.checkIn) {
        await this.inventory.release(tx, booking.id, booking.checkIn)
      }
      const [row] = await tx
        .update(bookings)
        .set({
          checkIn,
          checkOut,
          quote: newQuote,
          totalPaise: newQuote.totalPaise,
          updatedAt: now,
        })
        .where(eq(bookings.id, booking.id))
        .returning()
      const left = current.filter((room) => !allocation.unitIds.includes(room.unitId))
      await this.inventory.apply(tx, booking.id, allocation, {
        today,
        // Rooms that staff picked stay picked. New dates alone do not fix a stay to its room.
        pinned: left.length > 0 || current.some((room) => room.pinned),
      })
      if (booking.status === 'checked_in' && left.length > 0) {
        const leftIds = left.map((room) => room.unitId)
        await tx
          .update(units)
          .set({ housekeepingStatus: 'dirty', updatedAt: now })
          .where(inArray(units.id, leftIds))
      }
      await recordChange(tx, {
        tenantId: booking.tenantId,
        propertyId,
        actorUserId: actor.userId,
        action: 'booking.change',
        entityType: 'booking',
        entityId: booking.id,
        data: {
          before: {
            checkIn: booking.checkIn,
            checkOut: booking.checkOut,
            unitIds: current.map((room) => room.unitId),
            totalPaise: booking.totalPaise,
          },
          after: {
            checkIn,
            checkOut,
            unitIds: allocation.unitIds,
            totalPaise: newQuote.totalPaise,
          },
        },
        event: {
          type: 'booking.changed',
          bookingId: booking.id,
          from: earlierDate(checkIn, booking.checkIn),
          to: laterDate(checkOut, booking.checkOut),
        },
      })
      return bookingView(row as BookingRow)
    })
  }

  /** Closes a room, for repairs or for the owner's own use. */
  block(actor: Actor, propertyId: string, input: CreateBlock) {
    const { unitId, startsOn, endsOn, reason } = input
    return this.atProperty(actor, propertyId, async (tx) => {
      const [unit] = await tx
        .select({ id: units.id })
        .from(units)
        .where(and(eq(units.id, unitId), eq(units.propertyId, propertyId)))
      if (!unit) throw notFound()
      await lockProperty(tx, propertyId)
      const now = this.clock.now()
      const today = indiaToday(now)
      if (startsOn < today)
        throw new AppError('INVALID_STAY', 'A room cannot be closed in the past')
      if (endsOn <= startsOn) {
        throw new AppError('INVALID_STAY', 'The last day must be after the first')
      }
      if (daysBetween(today, endsOn) > MAX_DAYS_AHEAD + MAX_NIGHTS) {
        throw new AppError('INVALID_STAY', 'These dates are too far ahead')
      }
      await this.inventory.expireDue(tx, propertyId, now)
      const { tenantId } = actor
      const [made] = await tx
        .insert(unitBlocks)
        .values({ tenantId, propertyId, unitId, startsOn, endsOn, reason })
        .returning({ id: unitBlocks.id })
      const blockId = made?.id as string
      await roomTaken(
        tx.execute(sql`
          insert into ${unitNights} (tenant_id, property_id, unit_id, night, block_id)
          select ${tenantId}, ${propertyId}, ${unitId}, d::date, ${blockId}
          from generate_series(${startsOn}::date, ${endsOn}::date - 1, '1 day') d`),
      )
      const block = { id: blockId, unitId, startsOn, endsOn, reason }
      await this.recordBlock(tx, actor, propertyId, 'block.create', block)
      return block
    })
  }

  unblock(actor: Actor, blockId: string) {
    return withTenant(this.db, actor.tenantId, async (tx) => {
      const [found] = await tx
        .select({ propertyId: unitBlocks.propertyId })
        .from(unitBlocks)
        .where(eq(unitBlocks.id, blockId))
      if (!found) throw notFound()
      assertPropertyAccess(actor, found.propertyId)
      await lockProperty(tx, found.propertyId)
      const [block] = await tx.delete(unitBlocks).where(eq(unitBlocks.id, blockId)).returning()
      if (!block) throw notFound()
      await this.recordBlock(tx, actor, found.propertyId, 'block.delete', block)
      return { id: blockId }
    })
  }

  private recordBlock(
    tx: Tx,
    actor: Actor,
    propertyId: string,
    action: 'block.create' | 'block.delete',
    block: { id: string; unitId: string; startsOn: LocalDate; endsOn: LocalDate; reason: string },
  ) {
    const { id, unitId, startsOn, endsOn, reason } = block
    return recordChange(tx, {
      tenantId: actor.tenantId,
      propertyId,
      actorUserId: actor.userId,
      action,
      entityType: 'unit_block',
      entityId: id,
      data: { unitId, startsOn, endsOn, reason },
      event: { type: 'inventory.changed', from: startsOn, to: endsOn },
    })
  }

  /** The rooms and the price a change leads to, without changing anything. */
  private async planChange(
    tx: Tx,
    actor: Actor,
    booking: BookingRow,
    wanted: PreviewChange,
    { now, today }: Moment,
  ) {
    const { propertyId, listingId, quantity } = booking
    const { checkIn, checkOut } = wanted
    if (!['awaiting_payment', 'confirmed', 'checked_in'].includes(booking.status)) {
      throw new AppError('INVALID_TRANSITION', 'This booking cannot be changed', {
        status: booking.status,
      })
    }
    if (checkIn === booking.checkIn) {
      assertBookableStay(checkIn, checkOut, checkIn) // it may have started already
      if (checkOut <= today) throw new AppError('INVALID_STAY', 'Check-out must be after today')
    } else {
      if (booking.status === 'checked_in') {
        throw new AppError('INVALID_STAY', 'The guest has already arrived')
      }
      assertBookableStay(checkIn, checkOut, today)
    }

    const current = await tx
      .select({ unitId: bookingUnits.unitId, pinned: bookingUnits.pinned })
      .from(bookingUnits)
      .where(eq(bookingUnits.bookingId, booking.id))
    const range = { from: laterDate(checkIn, today), to: checkOut }
    const snapshot = await this.inventory.load(tx, propertyId, range, {
      now,
      today,
      exceptBookingId: booking.id,
    })
    const nights = stayNights(range.from, range.to)
    const allocation = this.inventory.choose(
      snapshot,
      { listingId, nights, quantity },
      wanted.unitIds,
      current.map((room) => room.unitId),
    )
    return { current, allocation, newQuote: await this.requote(tx, actor, booking, wanted) }
  }

  /** Nights already agreed keep their price. Added nights cost what they cost today. */
  private async requote(
    tx: Tx,
    actor: Actor,
    booking: BookingRow,
    { checkIn, checkOut }: PreviewChange,
  ): Promise<Quote> {
    const agreed = new Map((booking.quote as Quote).nights.map((night) => [night.night, night]))
    const dates = stayNights(checkIn, checkOut)
    const range = { from: checkIn, to: checkOut }
    const plan = await this.pricing.plan(tx, booking.listingId, range)
    const isTooShort = dates.length < plan.minNights && dates.length < agreed.size
    if (isTooShort && !can(actor.role, 'booking.override')) {
      throw new AppError('INVALID_STAY', `The shortest stay here is ${plan.minNights} nights`)
    }
    let nights: NightPrice[]
    if (dates.every((date) => agreed.has(date))) {
      nights = dates.map((date) => agreed.get(date) as NightPrice)
    } else {
      const property = await propertyRow(tx, booking.propertyId)
      const tax = await this.pricing.tax(tx, property.gstRegistered)
      const { quantity, adults, children } = booking
      const stay = { checkIn, checkOut, quantity, adults, children }
      const today = quoteStay(plan, stay, tax, { ignoreMinNights: true })
      nights = today.nights.map((night) => agreed.get(night.night) ?? night)
    }
    const subtotalPaise = nights.reduce((sum, night) => sum + night.amountPaise, 0)
    const taxPaise = nights.reduce((sum, night) => sum + night.taxPaise, 0)
    return { nights, subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise }
  }

  /** Runs `work` for a property of this person's business that they may see. */
  private atProperty<T>(
    actor: Actor,
    propertyId: string,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    assertPropertyAccess(actor, propertyId)
    return withTenant(this.db, actor.tenantId, async (tx) => {
      await propertyRow(tx, propertyId)
      return work(tx)
    })
  }
}

async function propertyRow(tx: Tx, propertyId: string): Promise<Property> {
  const [property] = await tx.select().from(properties).where(eq(properties.id, propertyId))
  if (!property) throw notFound()
  return property
}
