import { AppError } from '@easybook/contracts'
import { schema, type Tx } from '@easybook/db'
import {
  type Allocation,
  allocate,
  type LocalDate,
  type MovableStay,
  nextStatus,
} from '@easybook/domain'
import { Injectable } from '@nestjs/common'
import { and, eq, gt, gte, inArray, isNull, lt, lte, ne, not, or, sql } from 'drizzle-orm'
import { pgError } from '../common/pg-error.js'
import { recordChange } from '../events/record.js'

const { bookings, bookingUnits, listings, listingUnits, units, unitNights } = schema

interface ListingRooms {
  mode: 'any' | 'all'
  /** Empty when it cannot be booked, as when one room of a whole home is switched off. */
  unitIds: string[]
}

export interface InventorySnapshot {
  listings: Map<string, ListingRooms>
  taken: Array<{ unitId: string; night: LocalDate; bookingId: string | null }>
  /** Stays that may change room to make space for another. */
  movable: MovableStay[]
}

export interface NightRange {
  from: LocalDate
  to: LocalDate
}

/** Everything that reads or changes `unit_nights`. Callers that change it hold the property lock. */
@Injectable()
export class InventoryRepo {
  /**
   * The rooms and stays that matter for these nights. Holds that ran out are left out, so the
   * answer is the same before and after they are cleaned up.
   */
  async load(
    tx: Tx,
    propertyId: string,
    range: NightRange,
    options: { now: Date; today: LocalDate; exceptBookingId?: string },
  ): Promise<InventorySnapshot> {
    const { now, today, exceptBookingId } = options
    const lapsed = and(eq(bookings.status, 'awaiting_payment'), lte(bookings.expiresAt, now))
    const couldMove = and(
      eq(bookings.propertyId, propertyId),
      inArray(bookings.status, ['awaiting_payment', 'confirmed']),
      gt(bookings.checkIn, today),
      or(isNull(bookings.expiresAt), gt(bookings.expiresAt, now)),
      exceptBookingId ? ne(bookings.id, exceptBookingId) : undefined,
    )
    // A stay can move only when all of its nights are known, so look as far as the stays that
    // overlap these nights reach. Stays that go further than that are left where they are.
    const [reach] = await tx
      .select({
        from: sql<LocalDate | null>`min(${bookings.checkIn})::text`,
        to: sql<LocalDate | null>`max(${bookings.checkOut})::text`,
      })
      .from(bookings)
      .where(and(couldMove, lt(bookings.checkIn, range.to), gt(bookings.checkOut, range.from)))
    const from = reach?.from && reach.from < range.from ? reach.from : range.from
    const to = reach?.to && reach.to > range.to ? reach.to : range.to

    const links = await tx
      .select({
        listingId: listings.id,
        mode: listings.allocationMode,
        unitId: listingUnits.unitId,
        active: units.active,
      })
      .from(listings)
      .innerJoin(listingUnits, eq(listingUnits.listingId, listings.id))
      .innerJoin(units, eq(units.id, listingUnits.unitId))
      .where(eq(listings.propertyId, propertyId))
    const byListing = new Map<string, ListingRooms>()
    for (const [listingId, rows] of Map.groupBy(links, (row) => row.listingId)) {
      const mode = rows[0]?.mode ?? 'any'
      const usable = rows.filter((row) => row.active)
      const isWhole = mode === 'any' || usable.length === rows.length
      byListing.set(listingId, { mode, unitIds: isWhole ? usable.map((row) => row.unitId) : [] })
    }

    const taken = await tx
      .select({
        unitId: unitNights.unitId,
        night: unitNights.night,
        bookingId: unitNights.bookingId,
      })
      .from(unitNights)
      .leftJoin(bookings, eq(bookings.id, unitNights.bookingId))
      .where(
        and(
          eq(unitNights.propertyId, propertyId),
          gte(unitNights.night, from),
          lt(unitNights.night, to),
          or(isNull(unitNights.bookingId), not(sql`coalesce(${lapsed}, false)`)),
          exceptBookingId
            ? sql`${unitNights.bookingId} is distinct from ${exceptBookingId}`
            : undefined,
        ),
      )

    const candidates = await tx
      .select({ id: bookings.id, listingId: bookings.listingId })
      .from(bookings)
      .innerJoin(listings, eq(listings.id, bookings.listingId))
      .where(
        and(
          couldMove,
          gte(bookings.checkIn, from),
          lte(bookings.checkOut, to),
          eq(listings.allocationMode, 'any'),
          sql`not exists (select from ${bookingUnits} where booking_id = ${bookings.id} and pinned)`,
        ),
      )
    const held = Map.groupBy(taken, (row) => row.bookingId)
    const movable = candidates.flatMap(({ id, listingId }) => {
      const rows = held.get(id) ?? []
      const unitIds = [...new Set(rows.map((row) => row.unitId))]
      const candidateUnitIds = byListing.get(listingId)?.unitIds ?? []
      // A room no longer in its listing was staff's decision, so the stay keeps it.
      if (rows.length === 0 || !unitIds.every((unit) => candidateUnitIds.includes(unit))) return []
      const nights = [...new Set(rows.map((row) => row.night))]
      return [{ bookingId: id, nights, candidateUnitIds, unitIds }]
    })
    return { listings: byListing, taken, movable }
  }

  /** Rooms of a listing for these nights, moving other stays if that is what it takes. */
  find(
    snapshot: InventorySnapshot,
    listingId: string,
    nights: LocalDate[],
    quantity: number,
  ): Allocation | null {
    const listing = snapshot.listings.get(listingId)
    if (!listing) return null
    const movable = new Set(snapshot.movable.map((stay) => stay.bookingId))
    return allocate({
      request: { nights, candidateUnitIds: listing.unitIds, mode: listing.mode, quantity },
      fixed: snapshot.taken.filter((row) => row.bookingId === null || !movable.has(row.bookingId)),
      movable: snapshot.movable,
    })
  }

  /**
   * The rooms staff chose, if they suit the booking and nobody has them. `current` rooms are always
   * allowed, even when they have left the listing since. No other stay is moved for this.
   */
  choose(
    snapshot: InventorySnapshot,
    booking: { listingId: string; nights: LocalDate[]; quantity: number },
    unitIds: string[],
    current: string[] = [],
  ): Allocation {
    const listing = snapshot.listings.get(booking.listingId)
    const allowed = new Set([...(listing?.unitIds ?? []), ...current])
    const needed = listing?.mode === 'all' ? listing.unitIds.length : booking.quantity
    const isWholeTwice = listing?.mode === 'all' && booking.quantity !== 1
    if (isWholeTwice || unitIds.length !== needed || !unitIds.every((id) => allowed.has(id))) {
      throw new AppError('VALIDATION_FAILED', 'Choose the right number of rooms of this type')
    }
    const nights = new Set(booking.nights)
    if (snapshot.taken.some((row) => unitIds.includes(row.unitId) && nights.has(row.night))) {
      throw roomUnavailable()
    }
    return { unitIds, moves: [] }
  }

  /**
   * Gives a booking its rooms from today on, and moves the stays that make space for it. Nights
   * before `today` stay as they were. Returns the nights on which something changed.
   */
  async apply(
    tx: Tx,
    bookingId: string,
    allocation: Allocation,
    options: { today: LocalDate; pinned?: boolean },
  ): Promise<NightRange> {
    const { today, pinned = false } = options
    const ids = [bookingId, ...allocation.moves.map((move) => move.bookingId)]
    const rows = await tx
      .select({
        id: bookings.id,
        tenantId: bookings.tenantId,
        from: bookings.checkIn,
        to: bookings.checkOut,
      })
      .from(bookings)
      .where(inArray(bookings.id, ids))
    const tenantId = rows[0]?.tenantId as string
    await tx
      .delete(unitNights)
      .where(and(inArray(unitNights.bookingId, ids), gte(unitNights.night, today)))
    await tx.delete(bookingUnits).where(inArray(bookingUnits.bookingId, ids))
    await tx
      .insert(bookingUnits)
      .values([
        ...allocation.unitIds.map((unitId) => ({ tenantId, bookingId, unitId, pinned })),
        ...allocation.moves.flatMap((move) =>
          move.unitIds.map((unitId) => ({ tenantId, bookingId: move.bookingId, unitId })),
        ),
      ])
    await roomTaken(
      tx.execute(sql`
        insert into ${unitNights} (tenant_id, property_id, unit_id, night, booking_id)
        select b.tenant_id, b.property_id, bu.unit_id, d::date, b.id
        from ${bookings} b
        join ${bookingUnits} bu on bu.booking_id = b.id
        cross join generate_series(greatest(b.check_in, ${today}::date), b.check_out - 1, '1 day') d
        where b.id in ${ids}`),
    )
    const starts = rows.map((row) => row.from).sort()
    const ends = rows.map((row) => row.to).sort()
    return { from: starts[0] as string, to: ends.at(-1) as string }
  }

  /** Frees a booking's nights from this date on. Its rooms are forgotten once it has none left. */
  async release(tx: Tx, bookingId: string, fromNight: LocalDate): Promise<void> {
    await tx
      .delete(unitNights)
      .where(and(eq(unitNights.bookingId, bookingId), gte(unitNights.night, fromNight)))
    await tx.execute(sql`delete from ${bookingUnits} where booking_id = ${bookingId}
      and not exists (select from ${unitNights} where booking_id = ${bookingId})`)
  }

  /** Ends holds and requests of this property whose time is up. */
  async expireDue(tx: Tx, propertyId: string, now: Date): Promise<string[]> {
    const due = await tx
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.propertyId, propertyId),
          inArray(bookings.status, ['requested', 'awaiting_payment']),
          lte(bookings.expiresAt, now),
        ),
      )
      .for('update')
    for (const booking of due) {
      await tx
        .update(bookings)
        .set({ status: nextStatus(booking.status, 'expire'), updatedAt: now })
        .where(eq(bookings.id, booking.id))
      const hadRoom = booking.status === 'awaiting_payment'
      if (hadRoom) await this.release(tx, booking.id, booking.checkIn) // nobody stayed
      await recordChange(tx, {
        tenantId: booking.tenantId,
        propertyId,
        actorUserId: null,
        action: 'booking.expire',
        entityType: 'booking',
        entityId: booking.id,
        event: {
          type: 'booking.changed',
          bookingId: booking.id,
          ...(hadRoom && { from: booking.checkIn, to: booking.checkOut }),
        },
      })
    }
    return due.map((booking) => booking.id)
  }
}

/** The database itself refuses a second stay for one room and night. */
export async function roomTaken<T>(insert: Promise<T>): Promise<T> {
  try {
    return await insert
  } catch (error) {
    if (pgError(error).code === '23505') throw roomUnavailable()
    throw error
  }
}

export const roomUnavailable = () =>
  new AppError('ROOM_UNAVAILABLE', 'No room is free for these dates')
