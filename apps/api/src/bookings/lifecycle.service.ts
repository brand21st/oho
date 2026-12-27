import { AppError } from '@easybook/contracts'
import { type Db, lockProperty, schema, type Tx, withTenant } from '@easybook/db'
import {
  type BookingAction,
  indiaTime,
  indiaToday,
  type LocalDate,
  laterDate,
  nextStatus,
  type Quote,
  refundDue,
  stayNights,
} from '@easybook/domain'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { InventoryRepo, type NightRange } from '../availability/inventory.repo.js'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { describeError } from '../common/describe-error.js'
import { recordChange } from '../events/record.js'
import { type Actor, assertPropertyAccess, notFound } from '../identity/actor.js'
import {
  type Booking,
  type BookingRow,
  bookingView,
  currentStatus,
  lockedBooking,
} from './booking.store.js'
import { HoldService } from './hold.service.js'

const { bookings, bookingUnits, properties, units, unitNights } = schema

export interface Moment {
  now: Date
  today: LocalDate
}
export interface Cancelled {
  booking: Booking
  refundPaise: number
}

/** Every step after a booking is made. Each one waits for its property's turn first. */
@Injectable()
export class LifecycleService {
  private readonly logger = new Logger('Bookings')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(InventoryRepo) private readonly inventory: InventoryRepo,
    @Inject(HoldService) private readonly holds: HoldService,
  ) {}

  /** Gives a request its room, for as long as the owner gives the guest to pay. */
  approve(actor: Actor, bookingId: string): Promise<Booking> {
    return this.asStaff(actor, bookingId, async (tx, booking, { now, today }) => {
      nextStatus(booking.status, 'approve')
      if (booking.checkIn < today) {
        throw new AppError('INVALID_STAY', 'The check-in date has passed')
      }
      const range = await this.takeRoom(tx, booking, { now, today })
      const [property] = await tx
        .select({ minutes: properties.approvalPaymentMinutes })
        .from(properties)
        .where(eq(properties.id, booking.propertyId))
      const expiresAt = new Date(now.getTime() + (property?.minutes ?? 0) * 60_000)
      return this.move(tx, actor, booking, 'approve', { range, expiresAt })
    })
  }

  decline(actor: Actor, bookingId: string): Promise<Booking> {
    return this.asStaff(actor, bookingId, (tx, booking) => this.move(tx, actor, booking, 'decline'))
  }

  cancelByStaff(actor: Actor, bookingId: string, paidPaise: number): Promise<Cancelled> {
    return this.asStaff(actor, bookingId, (tx, booking, moment) =>
      this.cancel(tx, actor, booking, moment, 'owner', paidPaise),
    )
  }

  async cancelByGuest(token: string, paidPaise: number): Promise<Cancelled> {
    const { tenantId, bookingId } = await this.holds.resolveToken(token)
    return this.locked(tenantId, bookingId, async (tx, booking, moment) => {
      nextStatus(booking.status, 'cancel')
      if (moment.today > booking.checkIn) {
        refuse('The check-in date has passed. Please ask the property to cancel')
      }
      return this.cancel(tx, null, booking, moment, 'guest', paidPaise)
    })
  }

  checkIn(actor: Actor, bookingId: string): Promise<Booking> {
    return this.asStaff(actor, bookingId, async (tx, booking, { now, today }) => {
      nextStatus(booking.status, 'check_in')
      if (today < booking.checkIn) refuse('Check-in starts on the check-in date')
      if (today >= booking.checkOut) {
        // A guest due yesterday may arrive after midnight, and still has the room for the night.
        const isLateArrival =
          today === booking.checkOut && indiaTime(now) < (await checkOutTimeOf(tx, booking))
        if (!isLateArrival) refuse('This stay is already over')
      }
      await tx
        .update(bookingUnits)
        .set({ pinned: true })
        .where(eq(bookingUnits.bookingId, booking.id))
      return this.move(tx, actor, booking, 'check_in')
    })
  }

  /** Leaving early gives the remaining nights back. The price stays as agreed. */
  checkOut(actor: Actor, bookingId: string): Promise<Booking> {
    return this.asStaff(actor, bookingId, async (tx, booking, { now, today }) => {
      nextStatus(booking.status, 'check_out')
      const rooms = tx
        .select({ id: bookingUnits.unitId })
        .from(bookingUnits)
        .where(eq(bookingUnits.bookingId, booking.id))
      await tx
        .update(units)
        .set({ housekeepingStatus: 'dirty', updatedAt: now })
        .where(inArray(units.id, rooms))
      const range = await this.freeFrom(tx, booking, today)
      return this.move(tx, actor, booking, 'check_out', { range })
    })
  }

  noShow(actor: Actor, bookingId: string): Promise<Booking> {
    return this.asStaff(actor, bookingId, async (tx, booking, { today }) => {
      nextStatus(booking.status, 'no_show')
      if (today < booking.checkIn) refuse('The guest is not due yet')
      const second = stayNights(booking.checkIn, booking.checkOut)[1]
      const range = second && (await this.freeFrom(tx, booking, second))
      return this.move(tx, actor, booking, 'no_show', { range: range || undefined })
    })
  }

  /**
   * For payments, never for a public address. Asking twice is the same as once. After the time limit
   * it takes the room back if nobody else has it, and says ROOM_GONE otherwise.
   */
  confirm(tenantId: string, bookingId: string): Promise<Booking> {
    return this.locked(tenantId, bookingId, async (tx, row, moment) => {
      // A hold that ran out has lost its room, even before it is cleaned up.
      const booking = { ...row, status: currentStatus(row, moment.now) }
      if (['confirmed', 'checked_in', 'checked_out'].includes(booking.status)) {
        return bookingView(row)
      }
      nextStatus(row.status, 'confirm') // a request nobody approved is refused here
      let range: NightRange | undefined
      if (booking.status === 'expired') {
        if (booking.checkOut <= moment.today) throw roomGone()
        range = await this.takeRoom(tx, booking, moment)
      }
      return this.move(tx, null, booking, 'confirm', { range })
    })
  }

  /** Ends holds and requests that ran out, in every business. Returns how many. */
  async expireDue(limit: number): Promise<number> {
    const now = this.clock.now()
    const due = await this.db.execute<{ tenant_id: string; property_id: string }>(
      sql`select distinct tenant_id, property_id from due_expiries(${now.toISOString()}, ${limit})`,
    )
    let total = 0
    for (const { tenant_id: tenantId, property_id: propertyId } of due) {
      try {
        total += await this.expireProperty(tenantId, propertyId)
      } catch (error) {
        // One property's trouble must not keep rooms of the others blocked.
        this.logger.error(`Could not end the holds of ${propertyId}: ${describeError(error)}`)
      }
    }
    return total
  }

  /** Ends this property's holds and requests that ran out. Returns how many. */
  expireProperty(tenantId: string, propertyId: string): Promise<number> {
    return withTenant(this.db, tenantId, async (tx) => {
      await lockProperty(tx, propertyId)
      const now = this.clock.now()
      return (await this.inventory.expireDue(tx, propertyId, now)).length
    })
  }

  /** Runs `work` on a booking this person may act on, once it is the property's turn. */
  asStaff<T>(
    actor: Actor,
    bookingId: string,
    work: (tx: Tx, booking: BookingRow, moment: Moment) => Promise<T>,
  ): Promise<T> {
    return this.locked(actor.tenantId, bookingId, work, actor)
  }

  private locked<T>(
    tenantId: string,
    bookingId: string,
    work: (tx: Tx, booking: BookingRow, moment: Moment) => Promise<T>,
    actor?: Actor,
  ): Promise<T> {
    return withTenant(this.db, tenantId, async (tx) => {
      const propertyId = await propertyOf(tx, bookingId)
      if (actor) assertPropertyAccess(actor, propertyId)
      await lockProperty(tx, propertyId)
      const booking = await lockedBooking(tx, bookingId)
      if (!booking) throw notFound()
      const now = this.clock.now()
      // A payment may still arrive for a hold that ran out. Staff cannot act on one.
      if (actor && booking.expiresAt && booking.expiresAt <= now) {
        throw new AppError('INVALID_TRANSITION', 'The time limit of this booking has passed')
      }
      return work(tx, booking, { now, today: indiaToday(now) })
    })
  }

  private async cancel(
    tx: Tx,
    actor: Actor | null,
    booking: BookingRow,
    { today }: Moment,
    by: 'guest' | 'owner',
    paidPaise: number,
  ): Promise<Cancelled> {
    nextStatus(booking.status, 'cancel')
    const [first] = (booking.quote as Quote).nights
    const refundPaise = refundDue({
      policy: booking.cancellationPolicy,
      by,
      today,
      checkIn: booking.checkIn,
      paidPaise,
      firstNightWithTaxPaise: first ? first.amountPaise + first.taxPaise : 0,
    })
    const range = await this.freeFrom(tx, booking, today)
    const data = { by, paidPaise, refundPaise }
    return { booking: await this.move(tx, actor, booking, 'cancel', { range, data }), refundPaise }
  }

  private async takeRoom(tx: Tx, booking: BookingRow, moment: Moment): Promise<NightRange> {
    const { propertyId, listingId, checkIn, checkOut, quantity } = booking
    const { now, today } = moment
    await this.inventory.expireDue(tx, propertyId, now)
    const range = { from: laterDate(checkIn, today), to: checkOut }
    const snapshot = await this.inventory.load(tx, propertyId, range, {
      now,
      today,
      exceptBookingId: booking.id,
    })
    const nights = stayNights(range.from, range.to)
    const allocation = this.inventory.find(snapshot, listingId, nights, quantity)
    if (!allocation) throw roomGone()
    return this.inventory.apply(tx, booking.id, allocation, { today })
  }

  /** Frees the nights from this date on. Returns them, or nothing if there were none. */
  private async freeFrom(
    tx: Tx,
    booking: BookingRow,
    date: LocalDate,
  ): Promise<NightRange | undefined> {
    const held = await tx
      .select({ last: sql<LocalDate | null>`max(${unitNights.night})::text` })
      .from(unitNights)
      .where(eq(unitNights.bookingId, booking.id))
    await this.inventory.release(tx, booking.id, date)
    const last = held[0]?.last
    if (!last || last < date) return undefined
    return { from: laterDate(booking.checkIn, date), to: booking.checkOut }
  }

  private async move(
    tx: Tx,
    actor: Actor | null,
    booking: BookingRow,
    action: BookingAction,
    options: { range?: NightRange; expiresAt?: Date; data?: Record<string, unknown> } = {},
  ): Promise<Booking> {
    const { range, expiresAt, data } = options
    const status = nextStatus(booking.status, action)
    const [row] = await tx
      .update(bookings)
      .set({ status, expiresAt: expiresAt ?? null, updatedAt: this.clock.now() })
      .where(and(eq(bookings.id, booking.id)))
      .returning()
    await recordChange(tx, {
      tenantId: booking.tenantId,
      propertyId: booking.propertyId,
      actorUserId: actor?.userId ?? null,
      action: `booking.${action}`,
      entityType: 'booking',
      entityId: booking.id,
      data: { from: booking.status, to: status, ...data },
      event: {
        type: 'booking.changed',
        bookingId: booking.id,
        ...range,
        ...(expiresAt && { expiresAt: expiresAt.toISOString() }),
      },
    })
    return bookingView(row as BookingRow)
  }
}

export async function propertyOf(tx: Tx, bookingId: string): Promise<string> {
  const [row] = await tx
    .select({ propertyId: bookings.propertyId })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
  if (!row) throw notFound()
  return row.propertyId
}

async function checkOutTimeOf(tx: Tx, { propertyId }: BookingRow): Promise<string> {
  const [row] = await tx
    .select({ time: properties.checkOutTime })
    .from(properties)
    .where(eq(properties.id, propertyId))
  if (!row) throw notFound()
  return row.time.slice(0, 5)
}

function refuse(message: string): never {
  throw new AppError('INVALID_TRANSITION', message)
}

const roomGone = () => new AppError('ROOM_GONE', 'The room is no longer free for these dates')
