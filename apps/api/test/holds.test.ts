import { randomUUID } from 'node:crypto'
import { schema } from '@easybook/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { code, guest, hold, nightsOf, statusOf, stay } from './booking-helpers.js'
import { NOW, startTestApp, type TestApp } from './helpers.js'
import { seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
let hotel: TestHotel
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
beforeEach(async () => {
  app.setNow(NOW)
  hotel = await seedHotel(app, { units: 1 })
})
afterAll(() => app?.close())

const post = (body: unknown, key: string | undefined = randomUUID(), slug = hotel.slug) =>
  app.send('POST', `/api/public/properties/${slug}/bookings`, {
    body,
    headers: key ? { 'idempotency-key': key } : {},
  })
const later = (minutes: number, seconds = 0) =>
  new Date(NOW.getTime() + minutes * 60_000 + seconds * 1000)

test('a guest holds a room for 30 minutes and can open the booking', async () => {
  const input = stay(hotel.listingId, '2027-01-07', '2027-01-09')
  const { status, body } = await post(input)
  expect(status).toBe(201)
  expect(body).toEqual({
    bookingId: expect.any(String),
    reference: expect.stringMatching(/^EB-[2-9A-HJ-NP-Z]{6}$/),
    accessToken: expect.stringMatching(/^[\w-]{43}$/),
    status: 'awaiting_payment',
    expiresAt: later(30).toISOString(),
    quote: expect.objectContaining({ totalPaise: 550000 }),
  })
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-07', '0/2027-01-08'])

  const own = await app.send('GET', `/api/public/bookings/${body.accessToken}`)
  expect(own.headers['cache-control']).toBe('no-store')
  expect(own.body).toMatchObject({
    reference: body.reference,
    status: 'awaiting_payment',
    guestName: 'Asha',
    property: { slug: hotel.slug, name: 'Test Stay' },
    listingName: 'Deluxe Room',
    checkIn: '2027-01-07',
    checkOut: '2027-01-09',
    totalPaise: 550000,
  })
  const [row] = await app.db.owner
    .select()
    .from(schema.bookings)
    .where(eq(schema.bookings.id, body.bookingId))
  expect(row?.accessTokenHash).not.toBe(body.accessToken)
  const events = await app.db.owner
    .select()
    .from(schema.outbox)
    .where(eq(schema.outbox.propertyId, hotel.propertyId))
  expect(events.map((e) => [e.type, e.payload])).toEqual([
    [
      'booking.created',
      {
        bookingId: body.bookingId,
        from: '2027-01-07',
        to: '2027-01-09',
        expiresAt: later(30).toISOString(),
      },
    ],
  ])
})

test('a wrong link shows nothing', async () => {
  for (const token of ['x', 'A'.repeat(43), '%00']) {
    expect((await app.send('GET', `/api/public/bookings/${token}`)).status, token).toBe(404)
  }
})

test('one guest leaves the day another arrives', async () => {
  await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  expect(await code(hold(app, hotel, stay(hotel.listingId, '2027-01-09', '2027-01-10')))).toBe('OK')
  expect(await code(hold(app, hotel, stay(hotel.listingId, '2027-01-06', '2027-01-07')))).toBe('OK')
})

test('ten copies of one request make one booking', async () => {
  const input = stay(hotel.listingId, '2027-01-07', '2027-01-08')
  const key = randomUUID()
  const answers = await Promise.all(Array.from({ length: 10 }, () => post(input, key)))
  expect(answers.map((a) => a.status)).toEqual(Array(10).fill(201))
  expect(new Set(answers.map((a) => a.text)).size).toBe(1)
  const other = await post({ ...input, adults: 1 }, key)
  expect(other.status).toBe(409)
  expect(other.body.error.code).toBe('IDEMPOTENCY_MISMATCH')
})

test('a retry works even after the check-in day has passed', async () => {
  const input = stay(hotel.listingId, '2027-01-04', '2027-01-05')
  const key = randomUUID()
  const first = await hold(app, hotel, input, key)
  app.setNow(new Date('2027-01-05T06:00:00Z'))
  expect((await hold(app, hotel, input, key)).bookingId).toBe(first.bookingId)
})

test.each([
  ['a price', { totalPaise: 1 }],
  ['a status', { status: 'confirmed' }],
  ['a phone without country code', { guest: { name: 'A', phone: '12345' } }],
  ['no adults', { adults: 0 }],
  ['an unusable character', { guest: { name: 'A\0', phone: '9812345678' } }],
  ['no name', { guest: { name: ' ', phone: '9812345678' } }],
])('refuses a request with %s', async (_name, change) => {
  const input = { ...stay(hotel.listingId, '2027-01-07', '2027-01-08'), ...change }
  const { status, body } = await post(input)
  expect(status).toBe(422)
  expect(body.error.code).toBe('VALIDATION_FAILED')
})

test('an unusable address is not found', async () => {
  for (const slug of ['%00', 'Has%20Space']) {
    expect((await app.send('GET', `/api/public/properties/${slug}`)).status, slug).toBe(404)
  }
})

test('a request needs a usable key', async () => {
  const input = stay(hotel.listingId, '2027-01-07', '2027-01-08')
  expect(
    (await app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, { body: input }))
      .status,
  ).toBe(422)
  expect((await post(input, 'short')).status).toBe(422)
})

test('a room type of another property is not found', async () => {
  const other = await seedHotel(app, { units: 1 })
  const { status } = await post(stay(other.listingId, '2027-01-07', '2027-01-08'))
  expect(status).toBe(404)
})

test('a request does not hold a room, and waits 12 hours', async () => {
  const asks = await seedHotel(app, { units: 1, bookingMode: 'request' })
  const input = stay(asks.listingId, '2027-01-07', '2027-01-08')
  const made = await hold(app, asks, input)
  expect(made).toMatchObject({ status: 'requested', expiresAt: later(12 * 60).toISOString() })
  expect(await nightsOf(app, asks)).toEqual([])
  // Several people may ask for the same nights, but not once they are taken.
  expect(await code(hold(app, asks, { ...input, guest: guest() }))).toBe('OK')
  await app.db.owner.execute(
    `insert into unit_blocks (id, tenant_id, property_id, unit_id, starts_on, ends_on, reason) values ('${made.bookingId}', '${asks.tenantId}', '${asks.propertyId}', '${asks.unitIds[0]}', '2027-01-07', '2027-01-08', 'x')`,
  )
  await app.db.owner.execute(
    `insert into unit_nights (tenant_id, property_id, unit_id, night, block_id) values ('${asks.tenantId}', '${asks.propertyId}', '${asks.unitIds[0]}', '2027-01-07', '${made.bookingId}')`,
  )
  expect(await code(hold(app, asks, { ...input, guest: guest() }))).toBe('ROOM_UNAVAILABLE')
})

test('a hold that ran out gives its room back without the worker', async () => {
  const input = stay(hotel.listingId, '2027-01-07', '2027-01-08')
  const first = await hold(app, hotel, input)
  app.setNow(later(29, 59))
  expect(await code(hold(app, hotel, { ...input, guest: guest() }))).toBe('ROOM_UNAVAILABLE')
  app.setNow(later(30))
  const path = `/api/public/properties/${hotel.slug}/availability?checkIn=2027-01-07&checkOut=2027-01-08&adults=2`
  expect((await app.send('GET', path)).body[0].available).toBe(true)
  expect((await app.send('GET', `/api/public/bookings/${first.accessToken}`)).body.status).toBe(
    'expired',
  )
  const second = await hold(app, hotel, { ...input, guest: guest() })
  expect(await statusOf(app, first.bookingId)).toBe('expired')
  expect(await nightsOf(app, hotel, second.bookingId)).toEqual(['0/2027-01-07'])
})

test('a returning phone number keeps its guest record, and each booking its own name', async () => {
  const person = guest('Asha')
  const one = await hold(
    app,
    hotel,
    stay(hotel.listingId, '2027-01-07', '2027-01-08', { guest: person }),
  )
  await hold(
    app,
    hotel,
    stay(hotel.listingId, '2027-01-08', '2027-01-09', {
      guest: { ...person, name: 'Someone Else' },
    }),
  )
  const guests = await app.db.owner
    .select()
    .from(schema.guests)
    .where(eq(schema.guests.tenantId, hotel.tenantId))
  expect(guests.map((g) => [g.name, g.whatsappConsentAt])).toEqual([['Asha', null]])
  const own = await app.send('GET', `/api/public/bookings/${one.accessToken}`)
  expect(own.body.guestName).toBe('Asha')
})

test('no public answer tells about another guest', async () => {
  const two = await seedHotel(app, { units: 2 })
  const secret = { name: 'Private Person', phone: '+919999988888' }
  const theirs = await hold(
    app,
    two,
    stay(two.listingId, '2027-01-07', '2027-01-08', { guest: secret }),
  )
  const mine = await post(stay(two.listingId, '2027-01-07', '2027-01-08'), undefined, two.slug)
  const answers = [
    mine,
    await post(stay(two.listingId, '2027-01-07', '2027-01-08'), undefined, two.slug),
    await app.send('GET', `/api/public/bookings/${mine.body.accessToken}`),
    await app.send('GET', `/api/public/properties/${two.slug}`),
    await app.send(
      'GET',
      `/api/public/properties/${two.slug}/availability?checkIn=2027-01-07&checkOut=2027-01-08&adults=1`,
    ),
  ]
  expect(answers.map((a) => a.status)).toEqual([201, 409, 200, 200, 200])
  for (const { text } of answers) {
    for (const value of [secret.name, secret.phone, theirs.bookingId, theirs.reference]) {
      expect(text).not.toContain(value)
    }
  }
})

test('tax is stored with the booking', async () => {
  // Made-up rates, on this test's own database.
  await app.db.owner.insert(schema.taxSlabs).values({
    fromPaise: 0,
    toPaise: null,
    rateBps: 1000,
    effectiveFrom: '2020-01-01',
  })
  const taxed = await seedHotel(app, { units: 1, gstRegistered: true })
  const { quote } = await hold(app, taxed, stay(taxed.listingId, '2027-01-07', '2027-01-08'))
  expect(quote).toMatchObject({ subtotalPaise: 250000, taxPaise: 25000, totalPaise: 275000 })
})
