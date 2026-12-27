import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import { startTestApp, type TestApp } from './helpers.js'

const SLUG = 'the-blue-house-wayanad' // two rooms, and the whole house as a third listing
const DATES = 'checkIn=2027-01-11&checkOut=2027-01-13'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp()
})
afterEach(async () => {
  await app.db.owner.execute(sql`delete from demand_misses`)
  await app.db.owner.execute(sql`delete from unit_blocks where reason = 'sold'`)
})
afterAll(() => app?.close())

const look = async (query: string, visitor = 'one', slug = SLUG) =>
  (
    await app.api.inject({
      method: 'GET',
      url: `/api/public/stays/${slug}/prices?${query}`,
      headers: { 'user-agent': visitor },
    })
  ).statusCode

const misses = async () => [
  ...(await app.db.owner.execute(sql`
    select p.slug, m.searched_on::text, m.check_in::text, m.check_out::text, m.guests, m.reason, m.count
    from demand_misses m join properties p on p.id = m.property_id and p.tenant_id = m.tenant_id
    order by m.check_in, m.guests`)),
]

/** Takes every room of the blue house on 12 January. */
const sellOut = () =>
  app.db.owner.execute(sql`with block as (
      insert into unit_blocks (tenant_id, property_id, unit_id, starts_on, ends_on, reason)
      select u.tenant_id, u.property_id, u.id, date '2027-01-12', date '2027-01-13', 'sold'
      from units u join properties p on p.id = u.property_id where p.slug = ${SLUG} returning *)
    insert into unit_nights (tenant_id, property_id, unit_id, night, block_id)
    select tenant_id, property_id, unit_id, starts_on, id from block`)

test('a full stay adds one miss with no details about the visitor', async () => {
  await sellOut()
  expect(await look(`${DATES}&guests=2`)).toBe(200)
  expect(await misses()).toEqual([
    {
      slug: SLUG,
      searched_on: '2027-01-04',
      check_in: '2027-01-11',
      check_out: '2027-01-13',
      guests: 2,
      reason: 'sold_out',
      count: 1,
    },
  ])
  const columns = await app.db.owner.execute<{ column_name: string }>(sql`
    select column_name from information_schema.columns where table_name = 'demand_misses'`)
  expect(columns.map((c) => c.column_name).sort()).toEqual(
    'check_in check_out count guests property_id reason searched_on tenant_id'.split(' '),
  )
})

test('one visitor repeating a search counts once, and another visitor adds to it', async () => {
  await sellOut()
  await look(`${DATES}&guests=3`)
  await look(`${DATES}&guests=3`)
  expect(await misses()).toMatchObject([{ count: 1 }])
  await look(`${DATES}&guests=3`, 'two')
  expect(await misses()).toMatchObject([{ count: 2 }])
})

test('no miss without dates, or while any room is free', async () => {
  await look('guests=2')
  await look(`${DATES}&guests=6`) // too many for the rooms, but the whole house is free
  expect(await misses()).toEqual([])
})

test('the reason is that of the room closest to being booked', async () => {
  await look(`${DATES}&guests=30`)
  await sellOut()
  await look(`${DATES}&guests=6`)
  expect(await misses()).toMatchObject([
    { guests: 6, reason: 'sold_out' },
    { guests: 30, reason: 'too_many_guests' },
  ])
})

test('results pages and refused searches add nothing', async () => {
  await sellOut()
  await app.get(`/api/public/stays/search?where=blue%20house&${DATES}`)
  await app.get(`/api/public/stays/prices?where=blue%20house&${DATES}`)
  expect(await look(DATES, 'one', 'nowhere')).toBe(404)
  expect(await look('checkIn=2027-01-01&checkOut=2027-01-03')).toBe(422)
  expect(await misses()).toEqual([])
})

test('records older than 400 days go when the stay gets a new one', async () => {
  await sellOut()
  await app.db.owner.execute(sql`
    insert into demand_misses (tenant_id, property_id, searched_on, check_in, check_out, guests, reason)
    select tenant_id, id, d::date, d::date + 7, d::date + 8, 2, 'sold_out' from properties,
      unnest(array[date '2027-01-04' - 400, date '2027-01-04' - 401]) d where slug = ${SLUG}`)
  await look(`${DATES}&guests=4`)
  expect(await misses()).toMatchObject([{ searched_on: '2025-11-30' }, { guests: 4 }])
})

test('a failed write never breaks the search', async () => {
  await sellOut()
  await app.db.owner.execute(sql`alter table demand_misses rename to demand_misses_away`)
  try {
    expect(await look(`${DATES}&guests=5`)).toBe(200)
  } finally {
    await app.db.owner.execute(sql`alter table demand_misses_away rename to demand_misses`)
  }
})
