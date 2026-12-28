import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { assertSafeToSeed, seedDemo } from '../src/demo/seed.js'
import { schema } from '../src/index.js'
import { createTestDb, type TestDb } from '../src/testing/index.js'

const TODAY = '2027-01-04' // a Monday
let db: TestDb

beforeAll(async () => {
  db = await createTestDb()
  await seedDemo(db.owner, TODAY)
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
  offer_paise: string | null
  usual_paise: string | null
  trending: boolean
  photos: { path: string; alt: string }[]
}
const stays = async (place: string | null = null, guests = 1, kind: string | null = null) => [
  ...(await db.app.execute<Stay>(
    sql`select * from public_stays(${TODAY}, ${place}, ${guests}, ${kind})`,
  )),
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
    'photo_spaces',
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
    .where(eq(schema.properties.slug, 'sandstone-hotel')) // has no demo offer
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
  const house = all.find((stay) => stay.slug === 'the-blue-house-wayanad')
  expect(house?.photos.slice(0, 5).map((photo) => photo.path)).toEqual(
    [
      'wayanad-blue-house',
      'room-white-oak',
      'common-bamboo-garden',
      'room-cane-headboard',
      'common-palm-hammock',
    ].map((file) => `/demo/${file}.jpg`),
  )
})

test('seeding again keeps the same rows', async () => {
  const before = await snapshot()
  await seedDemo(db.owner, TODAY)
  expect(await snapshot()).toEqual(before)
})

test('photos are sorted into the spaces of their own property', async () => {
  type Space = { name: string; details: string; photos: number[] }
  const slug = 'the-blue-house-wayanad'
  const spaces = async () => [
    ...(await db.app.execute<Space>(sql`select * from public_stay_spaces(${slug})`)),
  ]
  const before = await spaces()
  const names = before.map((space) => space.name)
  expect(names).toEqual(['Bedrooms', 'Sitting corner', 'Veranda', 'Garden', 'Outside'])
  expect(before[0]?.photos).toHaveLength(3)
  expect(before.at(-1)?.photos).toEqual([0]) // the cover

  const ofProperty = (value: string) =>
    sql`property_id = (select id from properties where slug = ${value})`
  await expect(
    db.owner.execute(sql`update property_photos set space_id =
      (select id from photo_spaces where name = 'Garden' and ${ofProperty('jal-bagh')})
      where ${ofProperty(slug)}`),
  ).rejects.toThrow()

  await db.owner.execute(
    sql`delete from photo_spaces where name = 'Bedrooms' and ${ofProperty(slug)}`,
  )
  expect((await spaces()).map((space) => space.name)).toEqual(names.slice(1))
  const photos = (await stays()).find((stay) => stay.slug === slug)?.photos
  expect(photos, 'photos stay when their space goes').toHaveLength(10)

  await db.owner.execute(sql`update properties set status = 'suspended' where slug = ${slug}`)
  expect(await spaces()).toEqual([])
  await db.owner.execute(sql`update properties set status = 'published' where slug = ${slug}`)
  await seedDemo(db.owner, TODAY)
  expect(await spaces()).toEqual(before)
})

test('a category finds the stays that list it', async () => {
  const slugs = async (category: string, kind: string | null = null) => {
    const rows = await db.app.execute<Stay>(
      sql`select * from public_stays(${TODAY}, null, 1, ${kind}, ${category})`,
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
  await seedDemo(db.owner, TODAY)
  await refresh()
  expect(await fromPaise(slug)).toBe(normal)
})

test('an offer is a price for tonight at least 5% below the usual one, with a room free', async () => {
  const { listing, slug, property } = await anyListing()
  const { tenantId } = listing
  const offer = async (guests = 1) => {
    const row = (await stays(null, guests)).find((stay) => stay.slug === slug)
    return row?.offer_paise ? [Number(row.offer_paise), Number(row.usual_paise)] : null
  }
  const setNight = async (night: string, amountPaise: number) => {
    await db.owner
      .delete(schema.rateOverrides)
      .where(eq(schema.rateOverrides.listingId, listing.id))
    await db.owner
      .insert(schema.rateOverrides)
      .values({ tenantId, listingId: listing.id, night, amountPaise })
  }
  await db.owner
    .update(schema.ratePlans)
    .set({ basePaise: 100_000, weekendPaise: 200_000 })
    .where(eq(schema.ratePlans.listingId, listing.id))
  expect(await offer()).toBeNull()
  await setNight(TODAY, 96_000)
  expect(await offer(), 'too small to call an offer').toBeNull()
  await setNight('2027-01-05', 50_000)
  expect(await offer(), 'tomorrow').toBeNull()
  await setNight(TODAY, 80_000)
  expect(await offer()).toEqual([80_000, 100_000])
  expect(await offer(20), 'the room is too small').toBeNull()

  await db.owner.execute(sql`with block as (
      insert into unit_blocks (tenant_id, property_id, unit_id, starts_on, ends_on, reason)
      select ${tenantId}, ${property}, unit_id, ${TODAY}, date '2027-01-05', 'full'
      from listing_units where listing_id = ${listing.id} returning id, unit_id)
    insert into unit_nights (tenant_id, property_id, unit_id, night, block_id)
    select ${tenantId}, ${property}, unit_id, ${TODAY}, id from block`)
  expect(await offer(), 'no room free').toBeNull()
  await db.owner.execute(sql`delete from unit_blocks`)
  await seedDemo(db.owner, TODAY)
})

test('a stay is priced by night, and is free only when one unit has every night', async () => {
  const { listing, property } = await anyListing()
  const { tenantId } = listing
  const ask = async (checkIn: string, checkOut: string, guests = 2) => {
    const [row] = await db.owner.execute<Record<string, unknown>>(
      sql`select * from listing_stay(${listing.id}, ${checkIn}, ${checkOut}, ${guests}, '2027-01-04T06:00:00Z')`,
    )
    return [Number(row?.total_paise), Number(row?.usual_paise), row?.reason]
  }
  await db.owner.execute(sql`update rate_plans set base_paise = 100000, weekend_paise = 200000,
    included_adults = 2, max_adults = 3, max_children = 1, extra_adult_paise = 50000,
    extra_child_paise = 20000, min_nights = 1 where listing_id = ${listing.id}`)
  await db.owner.execute(sql`insert into rate_overrides (tenant_id, listing_id, night, amount_paise)
    values (${tenantId}, ${listing.id}, '2027-01-20', 70000)`)

  expect(await ask('2027-01-14', '2027-01-16'), 'Thursday and Friday').toEqual([
    300_000,
    300_000,
    null,
  ])
  expect(await ask('2027-01-19', '2027-01-21'), 'one date price').toEqual([170_000, 200_000, null])
  expect(await ask('2027-01-19', '2027-01-20', 3), 'an extra adult').toEqual([
    150_000,
    150_000,
    null,
  ])
  expect(await ask('2027-01-19', '2027-01-20', 4), 'and a child').toEqual([170_000, 170_000, null])
  expect((await ask('2027-01-19', '2027-01-20', 5))[2]).toBe('too_many_guests')
  await db.owner.execute(sql`update rate_plans set min_nights = 3 where listing_id = ${listing.id}`)
  expect((await ask('2027-01-19', '2027-01-21'))[2]).toBe('min_nights')
  expect((await ask('2027-01-19', '2027-01-22'))[2]).toBeNull()

  // Every unit has a hold on the 20th: unpaid and still running, then run out, then paid.
  await db.owner.execute(sql`insert into guests (tenant_id, name, phone_e164)
    values (${tenantId}, 'Test guest', '+910000000001')`)
  await db.owner.execute(sql`with units_of as (
      select unit_id, row_number() over () as n from listing_units where listing_id = ${listing.id}
    ), held as (
      insert into bookings (tenant_id, property_id, listing_id, guest_id, guest_name, reference,
        source, status, check_in, check_out, quantity, adults, children, quote, total_paise,
        cancellation_policy, expires_at, idempotency_key, request_hash, access_token_hash)
      select ${tenantId}, ${property}, ${listing.id}, g.id, g.name, 'T-' || n, 'website',
        'awaiting_payment', '2027-01-20', '2027-01-21', 1, 1, 0, '{}', 0, 'free_1_day',
        '2027-01-04T06:30:00Z', 'k' || n, 'h', 't' || n
      from units_of, guests g where g.phone_e164 = '+910000000001' returning id, reference)
    insert into unit_nights (tenant_id, property_id, unit_id, night, booking_id)
    select ${tenantId}, ${property}, u.unit_id, '2027-01-20', h.id
    from held h join units_of u on h.reference = 'T-' || u.n`)
  const middle = async () => (await ask('2027-01-19', '2027-01-22'))[2]
  expect(await middle(), 'held').toBe('sold_out')
  expect((await ask('2027-01-21', '2027-01-24'))[2], 'the day it is left').toBeNull()
  await db.owner.execute(sql`update bookings set expires_at = '2027-01-04T06:00:00Z'`)
  expect(await middle(), 'the hold ran out').toBeNull()
  await db.owner.execute(sql`update bookings set status = 'confirmed'`)
  expect(await middle(), 'paid').toBe('sold_out')
  await db.owner.execute(sql`delete from bookings`)
  await seedDemo(db.owner, TODAY)
  await db.owner.execute(sql`update rate_plans set min_nights = 1 where listing_id = ${listing.id}`)
})

test('a property cannot take an address of the API', async () => {
  for (const slug of ['prices', 'search'])
    await expect(
      db.owner.execute(sql`update properties set slug = ${slug} where slug = 'jal-bagh'`),
    ).rejects.toMatchObject({ cause: { code: '23514' } })
})

test('trending is the most viewed places of the last 7 days', async () => {
  const trending = async () => {
    await refresh()
    return (await stays()).filter((stay) => stay.trending).map((stay) => stay.slug)
  }
  const view = (slug: string, day: string, times: number) =>
    db.app.execute(
      sql`select count_stay_view(${slug}, ${day}) from generate_series(1, ${times}::int)`,
    )
  await db.owner.execute(sql`delete from stay_views`)
  await view('hotel-ochre', '2026-12-28', 40) // 8 days ago
  await view('jal-bagh', '2026-12-29', 19)
  expect(await trending()).toEqual([])
  await view('jal-bagh', TODAY, 1)
  expect(await trending()).toEqual(['jal-bagh'])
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
