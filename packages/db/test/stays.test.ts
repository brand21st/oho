import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { assertSafeToSeed, seedDemo } from '../src/demo/seed.js'
import { schema } from '../src/index.js'
import { createTestDb, type TestDb } from '../src/testing/index.js'

const TODAY = '2027-01-04' // a Monday
let db: TestDb

beforeAll(async () => {
  db = await createTestDb()
  await seedDemo(db.owner)
  await refresh()
})
afterAll(() => db?.close())

const refresh = () => db.app.execute(sql`select refresh_stay_index(${TODAY})`)

interface Stay extends Record<string, unknown> {
  slug: string
  kind: string
  city: string
  max_guests: number
  from_paise: string
  photos: { path: string; alt: string }[]
}
const stays = async (place: string | null = null, guests = 1, kind: string | null = null) => [
  ...(await db.app.execute<Stay>(sql`select * from public_stays(${place}, ${guests}, ${kind})`)),
]
const fromPaise = async (slug: string) =>
  Number((await stays()).find((stay) => stay.slug === slug)?.from_paise)

async function snapshot() {
  const tables = [
    'tenants',
    'properties',
    'units',
    'listings',
    'listing_units',
    'rate_plans',
    'property_photos',
  ]
  const ids: Record<string, string[]> = {}
  for (const table of tables) {
    const rows = await db.owner.execute<{ id: string }>(
      sql`select id from ${sql.identifier(table)} order by id`,
    )
    ids[table] = rows.map((row) => row.id)
  }
  return ids
}

/** A listing whose weekday, weekend and date prices the test controls. */
async function anyListing() {
  const [row] = await db.owner
    .select({
      listing: schema.listings,
      slug: schema.properties.slug,
      property: schema.properties.id,
    })
    .from(schema.listings)
    .innerJoin(schema.properties, eq(schema.properties.id, schema.listings.propertyId))
    .where(eq(schema.properties.kind, 'hotel'))
    .limit(1)
  if (!row) throw new Error('No demo hotel')
  return row
}

test('the demo has 24 stays: 8 of each kind and 2 in each of 12 places', async () => {
  const all = await stays()
  expect(all).toHaveLength(24)
  const tally = (key: 'kind' | 'city') =>
    Object.fromEntries(
      [...Map.groupBy(all, (stay) => stay[key])].map(([value, group]) => [value, group.length]),
    )
  expect(tally('kind')).toEqual({ hotel: 8, resort: 8, homestay: 8 })
  expect(Object.keys(tally('city'))).toHaveLength(12)
  expect(new Set(Object.values(tally('city')))).toEqual(new Set([2]))
  expect(new Set(all.map((s) => s.photos[0]?.path)).size, 'every cover is different').toBe(24)
  for (const stay of all) for (const photo of stay.photos) expect(photo.alt).not.toBe('')
})

test('seeding again keeps the same rows', async () => {
  const before = await snapshot()
  await seedDemo(db.owner)
  expect(await snapshot()).toEqual(before)
})

test('a category finds the stays that list it', async () => {
  const slugs = async (category: string, kind: string | null = null) => {
    const rows = await db.app.execute<Stay>(
      sql`select * from public_stays(null, 1, ${kind}, ${category})`,
    )
    return rows.map((row) => row.slug).sort()
  }
  expect(await slugs('sea_view')).toEqual(['laterite-point', 'painted-huts'])
  expect(await slugs('heritage')).toHaveLength(5)
  expect(await slugs('pool', 'homestay')).toEqual([])
})

test('refuses to seed anything that is not a local development database', () => {
  const local = 'postgres://postgres:x@127.0.0.1:54329/easybook'
  expect(() => assertSafeToSeed(local, {})).not.toThrow()
  expect(() => assertSafeToSeed(local, { NODE_ENV: 'production' })).toThrow(/production/)
  expect(() => assertSafeToSeed('postgres://u:p@db.supabase.co:5432/postgres', {})).toThrow(/local/)
  // The driver connects to this parameter, not to the host in front of it.
  expect(() => assertSafeToSeed(`${local}?host=db.supabase.co`, {})).toThrow(/local/)
})

test('every homestay has a whole-home listing that shares all its rooms', async () => {
  const rows = await db.owner.execute<{ units: number; linked: number }>(sql`
    select (select count(*)::int from units u where u.property_id = p.id) as units,
      (select count(*)::int from listings l join listing_units lu on lu.listing_id = l.id
        where l.property_id = p.id and l.allocation_mode = 'all') as linked
    from properties p where p.kind = 'homestay'`)
  expect(rows).toHaveLength(8)
  for (const row of rows) {
    expect(row.units).toBeGreaterThan(0)
    expect(row.linked).toBe(row.units)
  }
})

test('the From price is the lowest night in the next 60 days', async () => {
  const { listing, slug } = await anyListing()
  const setNight = (night: string, amountPaise: number) =>
    db.owner
      .insert(schema.rateOverrides)
      .values({ tenantId: listing.tenantId, listingId: listing.id, night, amountPaise })
  const normal = await fromPaise(slug)

  await setNight('2027-03-05', 5000) // night 61
  await refresh()
  expect(await fromPaise(slug)).toBe(normal)

  await setNight('2027-03-04', 7000) // night 60
  await refresh()
  expect(await fromPaise(slug)).toBe(7000)

  await db.owner.delete(schema.rateOverrides)
  await db.owner
    .update(schema.ratePlans)
    .set({ weekendPaise: 6000 })
    .where(eq(schema.ratePlans.listingId, listing.id))
  await refresh()
  expect(await fromPaise(slug)).toBe(6000)
  await seedDemo(db.owner)
  await refresh()
  expect(await fromPaise(slug)).toBe(normal)
})

test('only published properties are returned, even before the next refresh', async () => {
  const { property, slug } = await anyListing()
  const setStatus = (status: 'draft' | 'in_review' | 'suspended' | 'published') =>
    db.owner.update(schema.properties).set({ status }).where(eq(schema.properties.id, property))
  for (const status of ['draft', 'in_review', 'suspended'] as const) {
    await setStatus(status)
    expect((await stays()).map((s) => s.slug)).not.toContain(slug)
    expect(await db.app.execute(sql`select * from public_stay(${slug})`)).toHaveLength(0)
    expect(
      await db.app.execute(sql`select * from public_stay_rooms(${slug}, ${TODAY})`),
    ).toHaveLength(0)
  }
  await setStatus('published')
  expect((await stays()).map((s) => s.slug)).toContain(slug)
})

test('search treats % and _ as ordinary text and ignores case', async () => {
  expect(await stays('WAYa')).toHaveLength(2)
  expect(await stays('%')).toHaveLength(0)
  expect(await stays('_')).toHaveLength(0)
})

test('the app role cannot read the index table', async () => {
  await expect(db.app.execute(sql`select * from stay_index`)).rejects.toMatchObject({
    cause: { code: '42501' },
  })
})
