import { randomBytes } from 'node:crypto'
import { AppError, can } from '@easybook/contracts'
import type {
  CreateListing,
  CreateProperty,
  HousekeepingStatus,
  RateOverrides,
  Rates,
  UpdateListing,
  UpdateProperty,
  UpdateUnit,
} from '@easybook/contracts/schemas'
import { type Db, lockProperty, schema, type Tx, withTenant } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, gte, inArray, lte, or, type SQL, sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { pgError } from '../common/pg-error.js'
import { type ChangeEvent, recordChange } from '../events/record.js'
import { type Actor, assertPropertyAccess, notFound } from '../identity/actor.js'

const { properties, units, listings, listingUnits, ratePlans, rateOverrides } = schema
const { bookings, bookingUnits, unitNights, unitBlocks, taxSlabs } = schema

type Property = typeof properties.$inferSelect
type Unit = typeof units.$inferSelect
type Listing = typeof listings.$inferSelect
type RatePlanRow = typeof ratePlans.$inferSelect

@Injectable()
export class PropertiesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  list(actor: Actor) {
    return withTenant(this.db, actor.tenantId, async (tx) => {
      const mine =
        actor.propertyIds === 'all' ? undefined : inArray(properties.id, actor.propertyIds)
      const rows = await tx.select().from(properties).where(mine).orderBy(asc(properties.name))
      return rows.map(propertyView)
    })
  }

  create(actor: Actor, input: CreateProperty) {
    if (actor.propertyIds !== 'all') {
      throw new AppError('FORBIDDEN', 'Only someone with access to every property can add one')
    }
    return this.change(actor, async (tx) => {
      if (input.gstRegistered) await this.assertGstRates(tx)
      const { slug, ...rest } = input
      const wanted = slug ?? slugFrom(input.name)
      const attempts = slug ? [slug] : [wanted, ...[1, 2, 3].map(() => `${wanted}-${suffix()}`)]
      for (const attempt of attempts) {
        const [row] = await tx
          .insert(properties)
          .values({ ...rest, slug: attempt, tenantId: actor.tenantId })
          .onConflictDoNothing({ target: properties.slug })
          .returning()
        if (!row) continue
        await this.record(tx, actor, row.id, 'property.create', 'property', row.id, {
          name: row.name,
        })
        return propertyView(row)
      }
      throw invalid('slug', 'This address is already taken')
    })
  }

  detail(actor: Actor, propertyId: string) {
    return withTenant(this.db, actor.tenantId, async (tx) => {
      const property = await this.property(tx, actor, propertyId)
      const rooms = await tx.select().from(units).where(eq(units.propertyId, propertyId))
      const types = await tx
        .select({ id: listings.id })
        .from(listings)
        .where(eq(listings.propertyId, propertyId))
      const views = await this.listingViews(
        tx,
        inArray(
          listings.id,
          types.map((l) => l.id),
        ),
      )
      return {
        ...propertyView(property),
        gstRatesReady: await this.gstRatesReady(tx),
        units: rooms.sort(byRoomName).map(unitView),
        // Housekeeping works with rooms, not with prices.
        listings: can(actor.role, 'calendar.view')
          ? views
          : views.map(({ rates, ...view }) => view),
      }
    })
  }

  update(actor: Actor, propertyId: string, input: UpdateProperty) {
    return this.change(actor, async (tx) => {
      await lockProperty(tx, propertyId)
      const { gstRegistered } = await this.property(tx, actor, propertyId)
      if (input.gstRegistered && !gstRegistered) await this.assertGstRates(tx)
      const [row] = await tx
        .update(properties)
        .set({ ...input, updatedAt: this.clock.now() })
        .where(eq(properties.id, propertyId))
        .returning()
      // Phone numbers stay out of the history.
      const data = input.phoneE164 ? { ...input, phoneE164: 'changed' } : input
      await this.record(tx, actor, propertyId, 'property.update', 'property', propertyId, data)
      return propertyView(row as Property)
    })
  }

  createUnit(actor: Actor, propertyId: string, name: string) {
    return this.change(actor, async (tx) => {
      await this.property(tx, actor, propertyId)
      const [row] = await tx
        .insert(units)
        .values({ tenantId: actor.tenantId, propertyId, name })
        .returning()
      const unit = row as Unit
      await this.record(tx, actor, propertyId, 'unit.create', 'unit', unit.id, { name })
      return unitView(unit)
    })
  }

  updateUnit(actor: Actor, unitId: string, input: UpdateUnit) {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.lockedUnit(tx, actor, unitId)
      if (input.active === false) await this.assertNoFutureStay(tx, eq(unitNights.unitId, unitId))
      const [row] = await tx
        .update(units)
        .set({ ...input, updatedAt: this.clock.now() })
        .where(eq(units.id, unitId))
        .returning()
      await this.record(tx, actor, propertyId, 'unit.update', 'unit', unitId, input)
      return unitView(row as Unit)
    })
  }

  /** A room with past stays is only switched off, so the history of those stays is kept. */
  removeUnit(actor: Actor, unitId: string): Promise<{ deleted: boolean }> {
    return this.change(actor, async (tx) => {
      const { propertyId, name } = await this.lockedUnit(tx, actor, unitId)
      await this.assertNoFutureStay(tx, eq(unitNights.unitId, unitId))
      await tx.delete(unitBlocks).where(eq(unitBlocks.unitId, unitId))
      const used = await tx.execute(sql`
        select 1 from ${bookingUnits} where unit_id = ${unitId}
        union all select 1 from ${unitNights} where unit_id = ${unitId} limit 1`)
      const deleted = used.length === 0
      if (deleted) await tx.delete(units).where(eq(units.id, unitId))
      else {
        await tx
          .update(units)
          .set({ active: false, updatedAt: this.clock.now() })
          .where(eq(units.id, unitId))
        await tx.delete(listingUnits).where(eq(listingUnits.unitId, unitId))
      }
      await this.record(tx, actor, propertyId, 'unit.delete', 'unit', unitId, { name, deleted })
      return { deleted }
    })
  }

  setHousekeeping(actor: Actor, unitId: string, status: HousekeepingStatus) {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.unit(tx, actor, unitId)
      const [row] = await tx
        .update(units)
        .set({ housekeepingStatus: status, updatedAt: this.clock.now() })
        .where(eq(units.id, unitId))
        .returning()
      const event = { type: 'unit.changed' } as const
      const data = { status }
      await this.record(tx, actor, propertyId, 'unit.housekeeping', 'unit', unitId, data, event)
      return unitView(row as Unit)
    })
  }

  createListing(actor: Actor, propertyId: string, input: CreateListing) {
    return this.change(actor, async (tx) => {
      await lockProperty(tx, propertyId)
      await this.property(tx, actor, propertyId)
      const { unitIds, ...fields } = input
      const [row] = await tx
        .insert(listings)
        .values({ ...fields, tenantId: actor.tenantId, propertyId })
        .returning()
      const { id } = row as Listing
      await this.setListingUnits(tx, actor.tenantId, propertyId, id, unitIds)
      await this.record(tx, actor, propertyId, 'listing.create', 'listing', id, input)
      return this.listingView(tx, id)
    })
  }

  updateListing(actor: Actor, listingId: string, input: UpdateListing) {
    return this.change(actor, async (tx) => {
      const listing = await this.lockedListing(tx, actor, listingId)
      const { unitIds, ...fields } = input
      const ofListing = eq(bookings.listingId, listingId)
      if (fields.allocationMode && fields.allocationMode !== listing.allocationMode) {
        await this.assertNoFutureStay(tx, ofListing)
      }
      if (unitIds) {
        const removed = and(
          ofListing,
          sql`${unitNights.unitId} <> all (${sql.param(unitIds)}::uuid[])`,
        )
        await this.assertNoFutureStay(tx, removed)
        await this.setListingUnits(tx, actor.tenantId, listing.propertyId, listingId, unitIds)
      }
      await tx
        .update(listings)
        .set({ ...fields, updatedAt: this.clock.now() })
        .where(eq(listings.id, listingId))
      await this.record(
        tx,
        actor,
        listing.propertyId,
        'listing.update',
        'listing',
        listingId,
        input,
      )
      return this.listingView(tx, listingId)
    })
  }

  setRates(actor: Actor, listingId: string, rates: Rates): Promise<Rates> {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.lockedListing(tx, actor, listingId)
      const [row] = await tx
        .insert(ratePlans)
        .values({ ...rates, tenantId: actor.tenantId, listingId })
        .onConflictDoUpdate({
          target: ratePlans.listingId,
          set: { ...rates, updatedAt: this.clock.now() },
        })
        .returning()
      await this.record(tx, actor, propertyId, 'rates.update', 'listing', listingId, rates)
      return ratesView(row as RatePlanRow)
    })
  }

  setRateOverrides(actor: Actor, listingId: string, overrides: RateOverrides) {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.lockedListing(tx, actor, listingId)
      const nights = overrides.map((item) => item.night)
      const priced = overrides.flatMap(({ night, amountPaise }) =>
        amountPaise === null ? [] : [{ tenantId: actor.tenantId, listingId, night, amountPaise }],
      )
      const these = and(
        eq(rateOverrides.listingId, listingId),
        inArray(rateOverrides.night, nights),
      )
      await tx.delete(rateOverrides).where(these)
      if (priced.length > 0) await tx.insert(rateOverrides).values(priced)
      await this.record(tx, actor, propertyId, 'rates.override', 'listing', listingId, {
        overrides,
      })
      return tx
        .select({ night: rateOverrides.night, amountPaise: rateOverrides.amountPaise })
        .from(rateOverrides)
        .where(these)
        .orderBy(asc(rateOverrides.night))
    })
  }

  private async gstRatesReady(tx: Tx): Promise<boolean> {
    const rows = await tx
      .select({ id: taxSlabs.id })
      .from(taxSlabs)
      .where(lte(taxSlabs.effectiveFrom, indiaToday(this.clock.now())))
      .limit(1)
    return rows.length > 0
  }

  /** Without a rate, the booking engine refuses every booking of a registered hotel. */
  private async assertGstRates(tx: Tx): Promise<void> {
    if (!(await this.gstRatesReady(tx))) {
      throw new AppError('TAX_NOT_CONFIGURED', 'EasyBook is still setting up GST rates')
    }
  }

  private async change<T>(actor: Actor, work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await withTenant(this.db, actor.tenantId, work)
    } catch (error) {
      const { code, constraint } = pgError(error)
      if (code === '23505' && constraint === 'units_property_id_name_key') {
        throw invalid('name', 'Another room already has this name')
      }
      if (code === '23514' && constraint === 'properties_check') {
        throw invalid('depositPercent', 'A deposit needs its percentage')
      }
      throw error
    }
  }

  private record(
    tx: Tx,
    actor: Actor,
    propertyId: string,
    action: string,
    entityType: 'property' | 'unit' | 'listing',
    entityId: string,
    data: Record<string, unknown>,
    event: ChangeEvent = { type: 'property.changed' },
  ) {
    const { tenantId, userId: actorUserId } = actor
    return recordChange(tx, {
      tenantId,
      propertyId,
      actorUserId,
      action,
      entityType,
      entityId,
      data,
      event,
    })
  }

  private async property(tx: Tx, actor: Actor, propertyId: string): Promise<Property> {
    assertPropertyAccess(actor, propertyId)
    const [row] = await tx.select().from(properties).where(eq(properties.id, propertyId))
    if (!row) throw notFound()
    return row
  }

  private async unit(tx: Tx, actor: Actor, unitId: string): Promise<Unit> {
    const [row] = await tx.select().from(units).where(eq(units.id, unitId))
    if (!row) throw notFound()
    assertPropertyAccess(actor, row.propertyId)
    return row
  }

  private async lockedUnit(tx: Tx, actor: Actor, unitId: string): Promise<Unit> {
    const { propertyId } = await this.unit(tx, actor, unitId)
    await lockProperty(tx, propertyId)
    return this.unit(tx, actor, unitId)
  }

  private async lockedListing(tx: Tx, actor: Actor, listingId: string): Promise<Listing> {
    const read = async () => {
      const [row] = await tx.select().from(listings).where(eq(listings.id, listingId))
      if (!row) throw notFound()
      assertPropertyAccess(actor, row.propertyId)
      return row
    }
    await lockProperty(tx, (await read()).propertyId)
    return read()
  }

  /** Refuses when a stay of today or later uses these rooms. Unpaid holds count until they end. */
  private async assertNoFutureStay(tx: Tx, which: SQL | undefined): Promise<void> {
    const now = this.clock.now()
    const rows = await tx
      .selectDistinct({ reference: bookings.reference })
      .from(unitNights)
      .innerJoin(bookings, eq(bookings.id, unitNights.bookingId))
      .where(
        and(
          which,
          gte(unitNights.night, indiaToday(now)),
          or(
            inArray(bookings.status, ['confirmed', 'checked_in']),
            and(
              eq(bookings.status, 'awaiting_payment'),
              sql`${bookings.expiresAt} > ${now.toISOString()}`,
            ),
          ),
        ),
      )
      .orderBy(asc(bookings.reference))
    if (rows.length > 0) {
      const references = rows.map((row) => row.reference)
      throw new AppError('UNIT_IN_USE', 'Bookings still use this room', { references })
    }
  }

  private async setListingUnits(
    tx: Tx,
    tenantId: string,
    propertyId: string,
    listingId: string,
    unitIds: string[],
  ) {
    const own = await tx
      .select({ id: units.id })
      .from(units)
      .where(and(eq(units.propertyId, propertyId), inArray(units.id, unitIds)))
    if (own.length !== unitIds.length) throw invalid('unitIds', 'Choose rooms of this property')
    await tx.delete(listingUnits).where(eq(listingUnits.listingId, listingId))
    await tx.insert(listingUnits).values(unitIds.map((unitId) => ({ tenantId, listingId, unitId })))
  }

  private async listingView(tx: Tx, listingId: string) {
    const [view] = await this.listingViews(tx, eq(listings.id, listingId))
    if (!view) throw notFound()
    return view
  }

  async listingViews(tx: Tx, which: SQL) {
    const rows = await tx
      .select({ listing: listings, rates: ratePlans })
      .from(listings)
      .leftJoin(ratePlans, eq(ratePlans.listingId, listings.id))
      .where(which)
      .orderBy(asc(listings.name))
    const links = await tx
      .select({ listingId: listingUnits.listingId, unitId: listingUnits.unitId })
      .from(listingUnits)
      .where(
        inArray(
          listingUnits.listingId,
          rows.map((row) => row.listing.id),
        ),
      )
    return rows.map(({ listing, rates }) => {
      const unitIds = links.filter((l) => l.listingId === listing.id).map((l) => l.unitId)
      const { id, name, description, allocationMode, active } = listing
      return {
        id,
        name,
        description,
        allocationMode,
        active,
        unitIds,
        unitCount: unitIds.length,
        rates: rates && ratesView(rates),
      }
    })
  }
}

const invalid = (field: string, message: string) =>
  new AppError('VALIDATION_FAILED', 'Check the highlighted values', [{ field, message }])

const roomNames = new Intl.Collator('en', { numeric: true })
/** As people count: 2, 10, 101, A2, A10. */
export const byRoomName = (a: { name: string }, b: { name: string }) =>
  roomNames.compare(a.name, b.name)

const suffix = () => randomBytes(3).toString('hex')

/** A page address from a name. Names in other scripts get a neutral one. */
function slugFrom(name: string): string {
  const plain = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  const slug = plain.replace(/[^a-z0-9]+/g, '-').slice(0, 60)
  const trimmed = slug.replace(/^-+|-+$/g, '')
  if (!trimmed) return `stay-${suffix()}`
  return ['prices', 'search'].includes(trimmed) ? `${trimmed}-stay` : trimmed
}

function propertyView({ tenantId, createdAt, updatedAt, ...property }: Property) {
  const time = (value: string) => value.slice(0, 5)
  return {
    ...property,
    checkInTime: time(property.checkInTime),
    checkOutTime: time(property.checkOutTime),
  }
}

const unitView = ({ id, name, housekeepingStatus, active }: Unit) => ({
  id,
  name,
  housekeepingStatus,
  active,
})

const ratesView = (row: RatePlanRow): Rates => ({
  basePaise: row.basePaise,
  weekendPaise: row.weekendPaise,
  weekendDays: row.weekendDays,
  includedAdults: row.includedAdults,
  maxAdults: row.maxAdults,
  maxChildren: row.maxChildren,
  extraAdultPaise: row.extraAdultPaise,
  extraChildPaise: row.extraChildPaise,
  minNights: row.minNights,
})
