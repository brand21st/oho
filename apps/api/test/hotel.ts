import { randomUUID } from 'node:crypto'
import type { Role } from '@easybook/contracts'
import { schema } from '@easybook/db'
import { signToken, type TestApp } from './helpers.js'

export interface TestHotel {
  tenantId: string
  propertyId: string
  slug: string
  unitIds: string[]
  /** The room type, or the whole home of a homestay. */
  listingId: string
  /** One per room, for a homestay only. */
  roomListingIds: string[]
  ownerId: string
  ownerToken: string
}

type PropertyOptions = Partial<typeof schema.properties.$inferInsert>

/** A published hotel with one room type: ₹2,500, or ₹3,000 at weekends, for 2 to 3 adults. */
export async function seedHotel(
  app: TestApp,
  { units, ...property }: { units: number } & PropertyOptions,
): Promise<TestHotel> {
  const hotel = await seedProperty(app, units, { kind: 'hotel', ...property })
  const listingId = await seedListing(app, hotel, 'Deluxe Room', 'any', hotel.unitIds)
  return { ...hotel, listingId, roomListingIds: [] }
}

/** A published homestay. Its rooms can be booked one by one or all together. */
export async function seedHomestay(
  app: TestApp,
  { rooms, ...property }: { rooms: number } & PropertyOptions,
): Promise<TestHotel> {
  const home = await seedProperty(app, rooms, { kind: 'homestay', ...property })
  const listingId = await seedListing(app, home, 'Whole home', 'all', home.unitIds)
  const roomListingIds: string[] = []
  for (const [index, unitId] of home.unitIds.entries()) {
    roomListingIds.push(await seedListing(app, home, `Room ${index + 1}`, 'any', [unitId]))
  }
  return { ...home, listingId, roomListingIds }
}

/** Adds a person to the business and returns their login. Without properties they see all. */
export async function addMember(
  app: TestApp,
  hotel: { tenantId: string },
  role: Role,
  propertyIds?: string[],
): Promise<string> {
  const userId = randomUUID()
  const memberId = randomUUID()
  await app.db.owner.insert(schema.members).values({
    id: memberId,
    tenantId: hotel.tenantId,
    userId,
    role,
    allProperties: !propertyIds,
  })
  for (const propertyId of propertyIds ?? []) {
    await app.db.owner
      .insert(schema.memberProperties)
      .values({ tenantId: hotel.tenantId, memberId, propertyId })
  }
  return signToken(userId)
}

/** A property that is only named, as after the first step of setup. */
export async function seedEmpty(app: TestApp): Promise<TestHotel> {
  return { ...(await seedProperty(app, 0, {})), listingId: '', roomListingIds: [] }
}

async function seedProperty(app: TestApp, units: number, options: PropertyOptions) {
  const { owner } = app.db
  const tenantId = options.tenantId ?? randomUUID()
  const propertyId = randomUUID()
  const ownerId = randomUUID()
  if (!options.tenantId) {
    await owner.insert(schema.tenants).values({ id: tenantId, name: 'Test business' })
  }
  await owner
    .insert(schema.members)
    .values({ tenantId, userId: ownerId, role: 'owner', allProperties: true })
  const slug = `test-${propertyId.slice(0, 8)}`
  await owner.insert(schema.properties).values({
    name: 'Test Stay',
    kind: 'hotel',
    status: 'published',
    ...options,
    id: propertyId,
    tenantId,
    slug,
  })
  // In order, so tests can tell which room is chosen first.
  const unitIds = Array.from({ length: units }, () => randomUUID()).sort()
  if (units > 0) {
    await owner
      .insert(schema.units)
      .values(unitIds.map((id, i) => ({ id, tenantId, propertyId, name: `${101 + i}` })))
  }
  return { tenantId, propertyId, slug, unitIds, ownerId, ownerToken: await signToken(ownerId) }
}

export async function seedListing(
  app: TestApp,
  { tenantId, propertyId }: { tenantId: string; propertyId: string },
  name: string,
  allocationMode: 'any' | 'all',
  unitIds: string[],
): Promise<string> {
  const { owner } = app.db
  const listingId = randomUUID()
  await owner
    .insert(schema.listings)
    .values({ id: listingId, tenantId, propertyId, name, allocationMode })
  await owner
    .insert(schema.listingUnits)
    .values(unitIds.map((unitId) => ({ tenantId, listingId, unitId })))
  await owner.insert(schema.ratePlans).values({
    tenantId,
    listingId,
    basePaise: 250000,
    weekendPaise: 300000,
    includedAdults: 2,
    maxAdults: 3,
    maxChildren: 1,
    extraAdultPaise: 50000,
  })
  return listingId
}
