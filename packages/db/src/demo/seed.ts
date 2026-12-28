import { createHash } from 'node:crypto'
import { addDays, type LocalDate } from '@easybook/domain'
import { getTableColumns, type SQL, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { Db, Tx } from '../client.js'
import * as schema from '../schema.js'
import {
  DEMO_BOOKED,
  DEMO_OFFERS,
  DEMO_OWNERS,
  DEMO_ROOM_PHOTOS,
  DEMO_SHARED_PHOTOS,
  DEMO_SPACES,
  DEMO_VIEWS,
  type DemoProperty,
  type DemoRoom,
} from './properties.js'

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

/** Demo data must never reach a real database. */
export function assertSafeToSeed(databaseUrl: string, env: Record<string, string | undefined>) {
  if (env.NODE_ENV === 'production') throw new Error('Demo data cannot be added in production')
  const { hostname, searchParams } = new URL(databaseUrl)
  // The driver would connect to a `host` parameter instead of the host in front of it.
  if (!LOCAL_HOSTS.includes(hostname) || searchParams.has('host')) {
    throw new Error('Demo data can only be added to a local database')
  }
}

/**
 * Adds or restores the demo properties. Running it again gives the same rows. Offers cover the 60
 * nights from `today`.
 */
export async function seedDemo(db: Db, today: LocalDate): Promise<number> {
  let photoOffset = 0
  await db.transaction(async (tx) => {
    for (const owner of DEMO_OWNERS) {
      const tenantId = demoId('tenant', owner.name)
      await upsert(tx, schema.tenants, [{ id: tenantId, name: owner.name }])
      for (const property of owner.properties) {
        await seedProperty(tx, tenantId, owner, property, photoOffset++, today)
      }
    }
  })
  return photoOffset
}

async function seedProperty(
  tx: Tx,
  tenantId: string,
  place: { city: string; state: string },
  property: DemoProperty,
  photoOffset: number,
  today: LocalDate,
) {
  const { slug } = property
  const propertyId = demoId('property', slug)
  await upsert(tx, schema.properties, [
    {
      id: propertyId,
      tenantId,
      slug,
      name: property.name,
      kind: property.kind,
      status: 'published',
      city: place.city,
      state: place.state,
      description: property.description,
      amenities: property.amenities,
      isDemo: true,
    },
  ])

  const at = <T>(list: T[], index: number) => list[index % list.length] as T
  const spaceId = (space: string) => demoId('space', slug, space)
  await upsert(
    tx,
    schema.photoSpaces,
    Object.entries(DEMO_SPACES).map(([key, space], position) => ({
      id: spaceId(key),
      tenantId,
      propertyId,
      ...space,
      position,
    })),
  )
  // Cards show the first five.
  const photos = [
    { ...property.cover, space: 'outside' },
    at(DEMO_ROOM_PHOTOS, photoOffset),
    at(DEMO_SHARED_PHOTOS, photoOffset * 3),
    at(DEMO_ROOM_PHOTOS, photoOffset + 3),
    at(DEMO_SHARED_PHOTOS, photoOffset * 3 + 2),
    at(DEMO_ROOM_PHOTOS, photoOffset + 5),
    ...[1, 3, 5, 6].map((n) => at(DEMO_SHARED_PHOTOS, photoOffset * 3 + n)),
  ]
  await upsert(
    tx,
    schema.propertyPhotos,
    photos.map((photo, position) => ({
      id: demoId('photo', slug, position),
      tenantId,
      propertyId,
      path: `/demo/${photo.file}.jpg`,
      alt: photo.alt,
      width: 1600,
      height: 1067,
      position,
      spaceId: photo.space ? spaceId(photo.space) : null,
      mainPosition: position < 5 ? position : null,
    })),
  )

  const allUnits: string[] = []
  for (const room of property.rooms) {
    const unitIds = Array.from({ length: room.count }, (_, n) => demoId('unit', slug, room.name, n))
    allUnits.push(...unitIds)
    await upsert(
      tx,
      schema.units,
      unitIds.map((id, n) => ({
        id,
        tenantId,
        propertyId,
        name: room.count === 1 ? room.name : `${room.name} ${n + 1}`,
      })),
    )
    await seedListing(tx, { tenantId, propertyId, slug, room, unitIds, allocationMode: 'any' })
  }

  // Earlier demo offers would otherwise stay on nights or rooms that no longer have one.
  await tx.execute(sql`delete from rate_overrides o using listings l
    where l.id = o.listing_id and l.property_id = ${propertyId}`)
  const percent = DEMO_OFFERS[slug]
  const offered = property.rooms.toSorted((a, b) => a.base - b.base)[0]
  if (percent && offered) await seedOffer(tx, { tenantId, slug, room: offered, percent, today })
  await seedBooked(tx, { tenantId, propertyId, property, cheapest: offered, today })
  await tx.execute(sql`insert into stay_views (property_id, day, views)
    select ${propertyId}, ${today}, ${DEMO_VIEWS[slug] ?? 0} where ${DEMO_VIEWS[slug] ?? 0} > 0
    on conflict (property_id, day) do update set views = excluded.views`)

  if (property.whole) {
    const sum = (key: 'adults' | 'maxAdults' | 'maxChildren') =>
      property.rooms.reduce((total, room) => total + room[key], 0)
    const room: DemoRoom = {
      ...property.whole,
      description: `All ${property.rooms.length} rooms, with nobody else staying.`,
      count: 1,
      adults: sum('adults'),
      maxAdults: sum('maxAdults'),
      maxChildren: sum('maxChildren'),
    }
    await seedListing(tx, {
      tenantId,
      propertyId,
      slug,
      room,
      unitIds: allUnits,
      allocationMode: 'all',
    })
  }
}

async function seedListing(
  tx: Tx,
  input: {
    tenantId: string
    propertyId: string
    slug: string
    room: DemoRoom
    unitIds: string[]
    allocationMode: 'any' | 'all'
  },
) {
  const { tenantId, propertyId, slug, room, unitIds, allocationMode } = input
  const listingId = demoId('listing', slug, room.name)
  await upsert(tx, schema.listings, [
    {
      id: listingId,
      tenantId,
      propertyId,
      name: room.name,
      description: room.description,
      allocationMode,
    },
  ])
  await upsert(
    tx,
    schema.listingUnits,
    unitIds.map((unitId) => ({
      id: demoId('listing-unit', listingId, unitId),
      tenantId,
      listingId,
      unitId,
    })),
  )
  await upsert(tx, schema.ratePlans, [
    {
      id: demoId('rate-plan', listingId),
      tenantId,
      listingId,
      basePaise: room.base * 100,
      weekendPaise: room.weekend === undefined ? null : room.weekend * 100,
      includedAdults: room.adults,
      maxAdults: room.maxAdults,
      maxChildren: room.maxChildren,
      extraAdultPaise: 80_000,
      extraChildPaise: 40_000,
    },
  ])
}

async function seedBooked(
  tx: Tx,
  input: {
    tenantId: string
    propertyId: string
    property: DemoProperty
    cheapest: DemoRoom | undefined
    today: LocalDate
  },
) {
  const { tenantId, propertyId, property, cheapest, today } = input
  const reason = 'Demo: booked'
  // Taking the block away frees its nights.
  await tx.execute(
    sql`delete from unit_blocks where property_id = ${propertyId} and reason = ${reason}`,
  )
  const booked = DEMO_BOOKED[property.slug]
  if (!booked) return
  const start = addDays(today, booked.from)
  const end = addDays(start, booked.nights)
  const rooms = booked.cheapest ? [cheapest] : property.rooms
  for (const room of rooms) {
    for (let n = 0; room && n < room.count; n++) {
      const unitId = demoId('unit', property.slug, room.name, n)
      const id = demoId('booked', unitId)
      await tx.execute(sql`insert into unit_blocks
        (id, tenant_id, property_id, unit_id, starts_on, ends_on, reason)
        values (${id}, ${tenantId}, ${propertyId}, ${unitId}, ${start}, ${end}, ${reason})`)
      await tx.execute(sql`insert into unit_nights (tenant_id, property_id, unit_id, night, block_id)
        select ${tenantId}, ${propertyId}, ${unitId}, night::date, ${id}
        from generate_series(${start}::date, ${end}::date - 1, interval '1 day') night
        on conflict do nothing`)
    }
  }
}

async function seedOffer(
  tx: Tx,
  input: { tenantId: string; slug: string; room: DemoRoom; percent: number; today: LocalDate },
) {
  const { tenantId, slug, room, percent, today } = input
  const listingId = demoId('listing', slug, room.name)
  await upsert(
    tx,
    schema.rateOverrides,
    Array.from({ length: 60 }, (_, n) => {
      const night = addDays(today, n)
      const isWeekend = [5, 6].includes(new Date(`${night}T00:00:00Z`).getUTCDay())
      const usual = isWeekend ? (room.weekend ?? room.base) : room.base
      const rupees = Math.floor((usual * (100 - percent)) / 5000) * 50
      return {
        id: demoId('offer', listingId, night),
        tenantId,
        listingId,
        night,
        amountPaise: rupees * 100,
      }
    }),
  )
}

/** Inserts rows, or restores every given column when the ID already exists. */
async function upsert<T extends PgTable>(tx: Tx, table: T, rows: T['$inferInsert'][]) {
  const columns = getTableColumns(table)
  const set: Record<string, SQL> = {}
  for (const key of Object.keys(rows[0] ?? {})) {
    const column = columns[key]
    if (column && key !== 'id') set[key] = sql`excluded.${sql.identifier(column.name)}`
  }
  const id = columns.id
  if (!id) throw new Error('This table has no id column')
  await tx.insert(table).values(rows).onConflictDoUpdate({ target: id, set })
}

/** The same key always gives the same UUID, so seeding twice cannot create duplicates. */
function demoId(...key: (string | number)[]): string {
  const hex = createHash('sha256')
    .update(`easybook-demo/${key.join('/')}`)
    .digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}
