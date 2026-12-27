import { schema } from '@easybook/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { code, hold, nightsOf, setStatus, stay } from './booking-helpers.js'
import { startTestApp, type TestApp } from './helpers.js'
import { seedHomestay, seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterAll(() => app?.close())

const search = async (hotel: TestHotel, checkIn: string, checkOut: string, more = 'adults=2') => {
  const path = `/api/public/properties/${hotel.slug}/availability`
  return app.send('GET', `${path}?checkIn=${checkIn}&checkOut=${checkOut}&${more}`)
}
const free = async (hotel: TestHotel, checkIn: string, checkOut: string) => {
  const { body } = await search(hotel, checkIn, checkOut)
  return Object.fromEntries(
    body.map((l: { listingId: string; available: boolean }) => [l.listingId, l.available]),
  )
}

test('shows each room type with its price for the stay', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const { status, body, headers } = await search(hotel, '2027-01-07', '2027-01-09')
  expect(status).toBe(200)
  expect(headers['cache-control']).toBe('no-store')
  expect(body).toEqual([
    {
      listingId: hotel.listingId,
      name: 'Deluxe Room',
      available: true,
      quote: expect.objectContaining({ totalPaise: 550000, taxPaise: 0 }),
    },
  ])
  await hold(app, hotel, stay(hotel.listingId, '2027-01-08', '2027-01-09'))
  const [full] = (await search(hotel, '2027-01-07', '2027-01-09')).body
  expect(full).toMatchObject({ available: false, reason: 'ROOM_UNAVAILABLE' })
  expect((await search(hotel, '2027-01-07', '2027-01-08')).body[0].available).toBe(true)
})

test('says why a room cannot be booked', async () => {
  const hotel = await seedHotel(app, { units: 1, gstRegistered: true })
  const [taxed] = (await search(hotel, '2027-01-07', '2027-01-08')).body
  expect(taxed).toMatchObject({ available: false, quote: null, reason: 'TAX_NOT_CONFIGURED' })
  const [crowded] = (await search(hotel, '2027-01-07', '2027-01-08', 'adults=4')).body
  expect(crowded).toMatchObject({ available: false, quote: null, reason: 'TOO_MANY_GUESTS' })
})

test('refuses impossible dates and unknown values', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  for (const [from, to, more] of [
    ['2027-01-03', '2027-01-05', 'adults=2'],
    ['2027-01-08', '2027-01-08', 'adults=2'],
    ['2027-01-08', '2027-05-08', 'adults=2'],
    ['2027-02-30', '2027-03-02', 'adults=2'],
    ['2027-01-08', '2027-01-09', 'adults=0'],
    ['2027-01-08', '2027-01-09', 'adults=2&price=1'],
  ] as const) {
    expect((await search(hotel, from, to, more)).status, `${from} ${to} ${more}`).toBe(422)
  }
})

test('a whole home and its rooms block each other', async () => {
  const home = await seedHomestay(app, { rooms: 2 })
  const [first, second] = home.roomListingIds as [string, string]
  await hold(app, home, stay(home.listingId, '2027-01-10', '2027-01-12'))
  expect(await free(home, '2027-01-11', '2027-01-13')).toEqual({
    [home.listingId]: false,
    [first]: false,
    [second]: false,
  })
  await hold(app, home, stay(first, '2027-01-20', '2027-01-21'))
  expect(await free(home, '2027-01-20', '2027-01-21')).toEqual({
    [home.listingId]: false,
    [first]: false,
    [second]: true,
  })
})

test('search and booking agree when another stay has to move', async () => {
  const hotel = await seedHotel(app, { units: 2 })
  const early = await hold(app, hotel, stay(hotel.listingId, '2027-02-01', '2027-02-02'))
  const filler = await hold(app, hotel, stay(hotel.listingId, '2027-02-03', '2027-02-04'))
  const late = await hold(app, hotel, stay(hotel.listingId, '2027-02-03', '2027-02-04'))
  await app.db.owner
    .delete(schema.unitNights)
    .where(eq(schema.unitNights.bookingId, filler.bookingId))
  await setStatus(app, filler.bookingId, 'cancelled')
  await setStatus(app, late.bookingId, 'confirmed')
  // One stay in each room, on different nights, so no room is free throughout.
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-02-01', '1/2027-02-03'])

  expect(await free(hotel, '2027-02-01', '2027-02-04')).toEqual({ [hotel.listingId]: true })
  const long = await hold(app, hotel, stay(hotel.listingId, '2027-02-01', '2027-02-04'))
  expect(await nightsOf(app, hotel, long.bookingId)).toHaveLength(3)
  expect(await nightsOf(app, hotel)).toHaveLength(5)
  for (const [booking, night] of [
    [early, '2027-02-01'],
    [late, '2027-02-03'],
  ] as const) {
    const nights = await nightsOf(app, hotel, booking.bookingId)
    expect(nights.map((n) => n.slice(2))).toEqual([night])
    const [row] = await app.db.owner
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, booking.bookingId))
    expect(row).toMatchObject({ checkIn: night, totalPaise: booking.quote.totalPaise })
    // The room on the booking moved with its nights.
    const [unit] = await app.db.owner
      .select()
      .from(schema.bookingUnits)
      .where(eq(schema.bookingUnits.bookingId, booking.bookingId))
    expect(nights[0]?.startsWith(`${hotel.unitIds.indexOf(unit?.unitId as string)}/`)).toBe(true)
  }
  expect(await free(hotel, '2027-02-01', '2027-02-02')).toEqual({ [hotel.listingId]: false })
})

test('a stay moves only if its whole length fits elsewhere', async () => {
  const hotel = await seedHotel(app, { units: 2 })
  const { listingId } = hotel
  // Room 0: a long stay. Room 1: a stay that overlaps only its far end.
  const long = await hold(app, hotel, stay(listingId, '2027-03-05', '2027-03-20'))
  await hold(app, hotel, stay(listingId, '2027-03-19', '2027-03-22'))
  await hold(app, hotel, stay(listingId, '2027-03-01', '2027-03-04'))
  const before = await nightsOf(app, hotel, long.bookingId)
  // Free in room 1 from 1 March only if nothing else is there until the 19th.
  expect(await code(hold(app, hotel, stay(listingId, '2027-03-04', '2027-03-19')))).toBe('OK')
  expect(await code(hold(app, hotel, stay(listingId, '2027-03-18', '2027-03-19')))).toBe(
    'ROOM_UNAVAILABLE',
  )
  expect(await nightsOf(app, hotel, long.bookingId)).toHaveLength(before.length)
})

test('a fixed room and a guest who arrives today are never moved', async () => {
  for (const how of ['pinned', 'today'] as const) {
    const hotel = await seedHotel(app, { units: 2 })
    const first = how === 'today' ? '2027-01-04' : '2027-02-01'
    const second = how === 'today' ? '2027-01-05' : '2027-02-02'
    const end = how === 'today' ? '2027-01-06' : '2027-02-03'
    const { listingId } = hotel
    const stays = [
      await hold(app, hotel, stay(listingId, first, second)),
      await hold(app, hotel, stay(listingId, second, end)),
    ]
    const other = await hold(app, hotel, stay(listingId, second, end))
    await app.db.owner.execute(
      `delete from unit_nights where booking_id = '${stays[1]?.bookingId}'`,
    )
    await setStatus(app, stays[1]?.bookingId as string, 'cancelled')
    await app.db.owner.execute(
      how === 'pinned'
        ? `update booking_units set pinned = true where booking_id in ('${stays[0]?.bookingId}', '${other.bookingId}')`
        : `update booking_units set pinned = true where booking_id = '${other.bookingId}'`,
    )
    expect(await free(hotel, first, end), how).toEqual({ [listingId]: false })
  }
})

test('a switched-off room or room type is not offered', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  await app.db.owner.execute(`update units set active = false where id = '${hotel.unitIds[0]}'`)
  expect(await free(hotel, '2027-01-07', '2027-01-08')).toEqual({ [hotel.listingId]: false })
  const home = await seedHomestay(app, { rooms: 2 })
  await app.db.owner.execute(`update units set active = false where id = '${home.unitIds[0]}'`)
  expect((await free(home, '2027-01-07', '2027-01-08'))[home.listingId]).toBe(false)
  await app.db.owner.execute(`update listings set active = false where id = '${home.listingId}'`)
  expect(await free(home, '2027-01-07', '2027-01-08')).not.toHaveProperty(home.listingId)
  expect(await code(hold(app, home, stay(home.listingId, '2027-01-07', '2027-01-08')))).toBe(
    'NOT_FOUND',
  )
})

test('only published properties are public', async () => {
  for (const status of ['draft', 'in_review', 'approved', 'suspended'] as const) {
    const hotel = await seedHotel(app, { units: 1, status })
    const base = `/api/public/properties/${hotel.slug}`
    const answers = [
      await app.send('GET', base),
      await search(hotel, '2027-01-07', '2027-01-08'),
      await app.send('POST', `${base}/bookings`, {
        body: stay(hotel.listingId, '2027-01-07', '2027-01-08'),
        headers: { 'idempotency-key': 'a-key-that-is-long-enough' },
      }),
    ]
    expect(
      answers.map((a) => a.status),
      status,
    ).toEqual([404, 404, 404])
  }
})

test('the public property has its rooms and rules, and nothing internal', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const { body } = await app.send('GET', `/api/public/properties/${hotel.slug}`)
  expect(body).toEqual({
    slug: hotel.slug,
    name: 'Test Stay',
    kind: 'hotel',
    description: '',
    city: '',
    state: '',
    bookingMode: 'instant',
    paymentMode: 'full',
    depositPercent: null,
    cancellationPolicy: 'free_1_day',
    checkInTime: '14:00',
    checkOutTime: '11:00',
    listings: [
      {
        id: hotel.listingId,
        name: 'Deluxe Room',
        description: '',
        maxAdults: 3,
        maxChildren: 1,
        minNights: 1,
      },
    ],
  })
})
