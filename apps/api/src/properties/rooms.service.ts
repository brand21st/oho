import { AppError } from '@easybook/contracts'
import type { CreateRooms, HousekeepingRoom } from '@easybook/contracts/console'
import { type Db, lockProperty, schema, withTenant } from '@easybook/db'
import type { LocalDate } from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm'
import { DB } from '../common/database.js'
import { recordChange } from '../events/record.js'
import { type Actor, assertPropertyAccess, notFound } from '../identity/actor.js'
import { byRoomName, PropertiesService } from './properties.service.js'

const { properties, units, listings, listingUnits, rateOverrides, auditLog } = schema

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(PropertiesService) private readonly properties: PropertiesService,
  ) {}

  /** Makes every room and room type, or none of them. */
  createRooms(actor: Actor, propertyId: string, { roomTypes, wholeHome }: CreateRooms) {
    const { tenantId, userId: actorUserId } = actor
    assertPropertyAccess(actor, propertyId)
    return withTenant(this.db, tenantId, async (tx) => {
      await lockProperty(tx, propertyId)
      const [property] = await tx
        .select({ id: properties.id })
        .from(properties)
        .where(eq(properties.id, propertyId))
      if (!property) throw notFound()
      const names = roomTypes.flatMap((type) => type.roomNames)
      const taken = await tx
        .select({ name: units.name })
        .from(units)
        .where(and(eq(units.propertyId, propertyId), inArray(units.name, names)))
      if (taken.length > 0) {
        const list = taken.sort(byRoomName).map((unit) => unit.name)
        throw new AppError('VALIDATION_FAILED', 'Check the highlighted values', [
          { field: 'roomTypes', message: `These rooms already exist: ${list.join(', ')}` },
        ])
      }
      const rooms = await tx
        .insert(units)
        .values(names.map((name) => ({ tenantId, propertyId, name })))
        .returning({ id: units.id, name: units.name })
      const idOf = new Map(rooms.map((room) => [room.name, room.id]))
      const wanted = [
        ...roomTypes.map((type) => ({ ...type, allocationMode: 'any' as const })),
        ...(wholeHome
          ? [{ name: wholeHome, roomNames: names, allocationMode: 'all' as const }]
          : []),
      ]
      const listingIds: string[] = []
      for (const { name, roomNames, allocationMode } of wanted) {
        const [listing] = await tx
          .insert(listings)
          .values({ tenantId, propertyId, name, allocationMode })
          .returning({ id: listings.id })
        const listingId = listing?.id as string
        listingIds.push(listingId)
        await tx
          .insert(listingUnits)
          .values(
            roomNames.map((room) => ({ tenantId, listingId, unitId: idOf.get(room) as string })),
          )
      }
      // One line of history for each thing made, but one announcement for all of them.
      const history = [
        ...rooms.map(({ id, name }) => ({
          action: 'unit.create',
          entityType: 'unit' as const,
          entityId: id,
          data: { name },
        })),
        ...wanted.map(({ name, roomNames, allocationMode }, index) => ({
          action: 'listing.create',
          entityType: 'listing' as const,
          entityId: listingIds[index] as string,
          data: { name, roomNames, allocationMode },
        })),
      ]
      const [first, ...rest] = history
      if (first) {
        const event = { type: 'property.changed' } as const
        await recordChange(tx, { tenantId, propertyId, actorUserId, ...first, event })
      }
      if (rest.length > 0) {
        await tx.insert(auditLog).values(rest.map((line) => ({ tenantId, actorUserId, ...line })))
      }
      const views = await this.properties.listingViews(tx, inArray(listings.id, listingIds))
      return {
        listings: views.sort((a, b) => listingIds.indexOf(a.id) - listingIds.indexOf(b.id)),
      }
    })
  }

  /** Never any price or guest, because everyone in housekeeping sees this. */
  housekeeping(actor: Actor, propertyId: string): Promise<{ rooms: HousekeepingRoom[] }> {
    assertPropertyAccess(actor, propertyId)
    return withTenant(this.db, actor.tenantId, async (tx) => {
      const [property] = await tx
        .select({ id: properties.id })
        .from(properties)
        .where(eq(properties.id, propertyId))
      if (!property) throw notFound()
      const rooms = await tx
        .select()
        .from(units)
        .where(and(eq(units.propertyId, propertyId), eq(units.active, true)))
      const types = await tx
        .select({ unitId: listingUnits.unitId, name: listings.name })
        .from(listingUnits)
        .innerJoin(listings, eq(listings.id, listingUnits.listingId))
        .where(
          and(
            eq(listings.propertyId, propertyId),
            eq(listings.active, true),
            eq(listings.allocationMode, 'any'),
          ),
        )
        .orderBy(asc(listings.name))
      return {
        rooms: rooms.sort(byRoomName).map(({ id, name, housekeepingStatus }) => ({
          id,
          name,
          status: housekeepingStatus,
          roomTypes: types.filter((type) => type.unitId === id).map((type) => type.name),
        })),
      }
    })
  }

  datePrices(actor: Actor, listingId: string, { from, to }: { from: LocalDate; to: LocalDate }) {
    return withTenant(this.db, actor.tenantId, async (tx) => {
      const [listing] = await tx
        .select({ propertyId: listings.propertyId })
        .from(listings)
        .where(eq(listings.id, listingId))
      if (!listing) throw notFound()
      assertPropertyAccess(actor, listing.propertyId)
      return tx
        .select({ night: rateOverrides.night, amountPaise: rateOverrides.amountPaise })
        .from(rateOverrides)
        .where(
          and(
            eq(rateOverrides.listingId, listingId),
            gte(rateOverrides.night, from),
            lt(rateOverrides.night, to),
          ),
        )
        .orderBy(asc(rateOverrides.night))
    })
  }
}
