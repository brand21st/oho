import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { code, hold, stay } from './booking-helpers.js'
import { startTestApp, type TestApp } from './helpers.js'
import { seedHomestay, seedHotel } from './hotel.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterAll(() => app?.close())

test('50 guests want the last room: one gets it', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const answers = await Promise.all(
    Array.from({ length: 50 }, () =>
      app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, {
        body: stay(hotel.listingId, '2027-01-07', '2027-01-10'),
        headers: { 'idempotency-key': randomUUID() },
      }),
    ),
  )
  expect(answers.filter((a) => a.status === 201)).toHaveLength(1)
  expect(answers.filter((a) => a.body.error?.code === 'ROOM_UNAVAILABLE')).toHaveLength(49)
  const rows = await app.db.owner.execute<{ n: number }>(
    sql`select count(*)::int n from bookings where property_id = ${hotel.propertyId}`,
  )
  expect(rows[0]?.n).toBe(1)
})

test('50 mixed requests for a whole home and its rooms never share a night', async () => {
  const home = await seedHomestay(app, { rooms: 4 })
  const listingIds = [home.listingId, ...home.roomListingIds]
  const results = await Promise.all(
    Array.from({ length: 50 }, (_, i) => {
      const day = 7 + (i % 5)
      const date = (d: number) => `2027-01-${String(d).padStart(2, '0')}`
      const listingId = listingIds[i % listingIds.length] as string
      return code(hold(app, home, stay(listingId, date(day), date(day + 1 + (i % 3)))))
    }),
  )
  expect(new Set(results)).toEqual(new Set(['OK', 'ROOM_UNAVAILABLE']))
  // What each booking should hold, counted from the bookings and not from the table's own key.
  const rows = await app.db.owner.execute<{ expected: number; held: number }>(sql`
    select (select sum((b.check_out - b.check_in) *
        case when l.allocation_mode = 'all' then 4 else 1 end)::int
      from bookings b join listings l on l.id = b.listing_id
      where b.property_id = ${home.propertyId}) as expected,
    (select count(*)::int from unit_nights where property_id = ${home.propertyId}) as held`)
  expect(rows[0]?.held).toBeGreaterThan(0)
  expect(rows[0]?.held).toBe(rows[0]?.expected)
})
