import { randomUUID } from 'node:crypto'
import { schema } from '@easybook/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { LifecycleService } from '../src/bookings/lifecycle.service.js'
import { guest, hold, nightsOf, stay } from './booking-helpers.js'
import { NOW, startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHomestay, seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
let hotel: TestHotel
let desk: string
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
beforeEach(async () => {
  app.setNow(NOW)
  hotel = await seedHotel(app, { units: 2 })
  desk = await addMember(app, hotel, 'front_desk')
})
afterAll(() => app?.close())

const walkIn = (checkIn: string, checkOut: string, extra: Record<string, unknown> = {}) => ({
  ...stay(hotel.listingId, checkIn, checkOut),
  source: 'walk_in',
  confirmNow: true,
  whatsappConsent: false,
  ...extra,
})
const create = (
  body: unknown,
  token = desk,
  headers: Record<string, string> = { 'idempotency-key': randomUUID() },
) => app.send('POST', `/api/properties/${hotel.propertyId}/bookings`, { token, body, headers })
const change = (id: string, body: unknown, token = desk) =>
  app.send('POST', `/api/bookings/${id}/change`, { token, body })
const preview = (id: string, body: unknown, token = desk) =>
  app.send('POST', `/api/bookings/${id}/change/preview`, { token, body })
const row = async (id: string) => {
  const [booking] = await app.db.owner
    .select()
    .from(schema.bookings)
    .where(eq(schema.bookings.id, id))
  return booking
}
const room = (index: number) => hotel.unitIds[index] as string

test('a walk-in is confirmed at once, or held while the guest pays', async () => {
  const now = await create(walkIn('2027-01-04', '2027-01-05'))
  expect(now.status).toBe(201)
  expect(now.body).toMatchObject({ status: 'confirmed', expiresAt: null, source: 'walk_in' })
  expect(now.body).not.toHaveProperty('accessTokenHash')
  const held = await create(walkIn('2027-01-04', '2027-01-05', { confirmNow: false }))
  expect(held.body).toMatchObject({
    status: 'awaiting_payment',
    expiresAt: new Date(NOW.getTime() + 30 * 60_000).toISOString(),
  })
  const full = await create(walkIn('2027-01-04', '2027-01-05'))
  expect(full.body.error.code).toBe('ROOM_UNAVAILABLE')
})

test('staff can book before the property is public', async () => {
  hotel = await seedHotel(app, { units: 1, status: 'draft' })
  expect((await create(walkIn('2027-01-04', '2027-01-05'), hotel.ownerToken)).status).toBe(201)
})

test('only a manager changes the price or the shortest stay, and it is written down', async () => {
  const special = walkIn('2027-01-07', '2027-01-09', { nightlyOverridePaise: 200000 })
  expect((await create(special)).status).toBe(403)
  expect((await create(walkIn('2027-01-07', '2027-01-09', { ignoreMinNights: true }))).status).toBe(
    403,
  )
  const manager = await addMember(app, hotel, 'manager')
  const { status, body } = await create(special, manager)
  expect(status).toBe(201)
  expect(body.totalPaise).toBe(400000)
  const [audit] = await app.db.owner
    .select()
    .from(schema.auditLog)
    .where(eq(schema.auditLog.entityId, body.id))
  expect(audit?.data).toMatchObject({ totalPaise: 400000, listTotalPaise: 550000 })
})

test('the shortest stay holds for the front desk', async () => {
  await app.db.owner
    .update(schema.ratePlans)
    .set({ minNights: 2 })
    .where(eq(schema.ratePlans.listingId, hotel.listingId))
  const short = walkIn('2027-01-07', '2027-01-08')
  expect((await create(short)).body.error.code).toBe('INVALID_STAY')
  const allowed = await create({ ...short, ignoreMinNights: true }, hotel.ownerToken)
  expect(allowed.status).toBe(201)
})

test('a chosen room stays chosen', async () => {
  const chosen = await create(walkIn('2027-01-07', '2027-01-08', { unitIds: [room(1)] }))
  expect(await nightsOf(app, hotel, chosen.body.id)).toEqual(['1/2027-01-07'])
  const other = await create(walkIn('2027-01-08', '2027-01-09', { unitIds: [room(0)] }))
  // Moving either would make space for both nights. Neither may move.
  const { status } = await app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, {
    body: stay(hotel.listingId, '2027-01-07', '2027-01-09'),
    headers: { 'idempotency-key': randomUUID() },
  })
  expect(status).toBe(409)
  expect(await nightsOf(app, hotel, chosen.body.id)).toEqual(['1/2027-01-07'])
  expect(await nightsOf(app, hotel, other.body.id)).toEqual(['0/2027-01-08'])
})

test('chosen rooms must be free, belong to the room type and match the number booked', async () => {
  await create(walkIn('2027-01-07', '2027-01-08', { unitIds: [room(0)] }))
  const taken = await create(walkIn('2027-01-07', '2027-01-08', { unitIds: [room(0)] }))
  expect(taken.body.error.code).toBe('ROOM_UNAVAILABLE')
  const other = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  for (const unitIds of [other.unitIds, hotel.unitIds]) {
    expect((await create(walkIn('2027-01-10', '2027-01-11', { unitIds }))).status).toBe(422)
  }
})

test('the same walk-in sent twice with one key is one booking', async () => {
  const body = walkIn('2027-01-07', '2027-01-08')
  const headers = { 'idempotency-key': randomUUID() }
  const [one, two] = await Promise.all([create(body, desk, headers), create(body, desk, headers)])
  expect(one.body.id).toBe(two.body.id)
  const third = await create({ ...body, adults: 1 }, desk, headers)
  expect(third.body.error.code).toBe('IDEMPOTENCY_MISMATCH')
})

test('a walk-in needs a key, so tapping twice cannot book twice', async () => {
  expect((await create(walkIn('2027-01-07', '2027-01-08'), desk, {})).status).toBe(422)
})

test('a guest who walks in after midnight can have last night’s room', async () => {
  const lastNight = walkIn('2027-01-04', '2027-01-05', { unitIds: [room(0)] })
  app.setNow(new Date('2027-01-04T19:00:00Z')) // 00:30 on 5 January in India
  const { status, body } = await create(lastNight)
  expect(status).toBe(201)
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-04'])
  const arrived = await app.send('POST', `/api/bookings/${body.id}/check-in`, { token: desk })
  expect(arrived.body.status).toBe('checked_in')
  // Two nights ago is too late, a visitor cannot do this, and nobody can after check-out time.
  expect((await create(walkIn('2027-01-03', '2027-01-05'))).body.error.code).toBe('INVALID_STAY')
  const visitor = await app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, {
    body: stay(hotel.listingId, '2027-01-04', '2027-01-05'),
    headers: { 'idempotency-key': randomUUID() },
  })
  expect(visitor.body.error.code).toBe('INVALID_STAY')
  app.setNow(new Date('2027-01-05T05:30:00Z')) // 11:00 in India
  expect((await create({ ...lastNight, unitIds: [room(1)] })).body.error.code).toBe('INVALID_STAY')
})

test('a hold that ran out overnight does not keep last night’s room', async () => {
  await create(walkIn('2027-01-04', '2027-01-05', { unitIds: [room(0)], confirmNow: false }))
  app.setNow(new Date('2027-01-04T19:00:00Z'))
  const { status } = await create(walkIn('2027-01-04', '2027-01-05', { unitIds: [room(0)] }))
  expect(status).toBe(201)
})

test('WhatsApp needs the guest to agree', async () => {
  const consent = async (phone: string) => {
    const guests = await app.db.owner
      .select()
      .from(schema.guests)
      .where(eq(schema.guests.phoneE164, phone))
    return guests[0]?.whatsappConsentAt
  }
  const person = guest()
  await create(walkIn('2027-01-07', '2027-01-08', { guest: person }))
  expect(await consent(person.phone)).toBeNull()
  await create(walkIn('2027-01-07', '2027-01-08', { guest: person, whatsappConsent: true }))
  expect(await consent(person.phone)).toEqual(NOW)
})

test('moving to another room keeps the price', async () => {
  const { body } = await create(walkIn('2027-01-07', '2027-01-09', { unitIds: [room(0)] }))
  await app.db.owner
    .update(schema.ratePlans)
    .set({ basePaise: 900000 })
    .where(eq(schema.ratePlans.listingId, hotel.listingId))
  const moved = await change(body.id, {
    checkIn: '2027-01-07',
    checkOut: '2027-01-09',
    unitIds: [room(1)],
    expectedTotalPaise: 550000,
  })
  expect(moved.status).toBe(201)
  expect(moved.body.totalPaise).toBe(550000)
  expect(await nightsOf(app, hotel)).toEqual(['1/2027-01-07', '1/2027-01-08'])
})

test('moving to a taken room changes nothing', async () => {
  const one = await create(walkIn('2027-01-07', '2027-01-09', { unitIds: [room(0)] }))
  const two = await create(walkIn('2027-01-08', '2027-01-09', { unitIds: [room(1)] }))
  const before = [await row(one.body.id), await nightsOf(app, hotel)]
  const { body } = await change(one.body.id, {
    checkIn: '2027-01-07',
    checkOut: '2027-01-09',
    unitIds: [room(1)],
    expectedTotalPaise: 550000,
  })
  expect(body.error.code).toBe('ROOM_UNAVAILABLE')
  expect([await row(one.body.id), await nightsOf(app, hotel)]).toEqual(before)
  expect(await nightsOf(app, hotel, two.body.id)).toEqual(['1/2027-01-08'])
})

test('staying a night longer adds that night at today’s price', async () => {
  const { body } = await create(walkIn('2027-01-06', '2027-01-07', { unitIds: [room(0)] }))
  await app.db.owner
    .update(schema.ratePlans)
    .set({ basePaise: 260000 })
    .where(eq(schema.ratePlans.listingId, hotel.listingId))
  const wanted = { checkIn: '2027-01-06', checkOut: '2027-01-08', unitIds: [room(0)] }
  const before = [await row(body.id), await nightsOf(app, hotel)]
  const shown = await preview(body.id, wanted)
  expect(shown.status).toBe(200)
  expect(shown.body).toMatchObject({
    oldQuote: { totalPaise: 250000 },
    newQuote: { totalPaise: 510000 },
    differencePaise: 260000,
  })
  expect([await row(body.id), await nightsOf(app, hotel)]).toEqual(before)

  const stale = await change(body.id, { ...wanted, expectedTotalPaise: 500000 })
  expect(stale.status).toBe(409)
  expect(stale.body.error).toMatchObject({
    code: 'PRICE_CHANGED',
    details: { newQuote: { totalPaise: 510000 } },
  })
  expect(await nightsOf(app, hotel)).toEqual(before[1])

  const done = await change(body.id, { ...wanted, expectedTotalPaise: 510000 })
  expect(done.body).toMatchObject({ checkOut: '2027-01-08', totalPaise: 510000 })
  expect(await nightsOf(app, hotel, body.id)).toEqual(['0/2027-01-06', '0/2027-01-07'])
})

test('a guest who is staying changes room from tonight', async () => {
  const { body } = await create(walkIn('2027-01-04', '2027-01-07', { unitIds: [room(0)] }))
  await app.send('POST', `/api/bookings/${body.id}/check-in`, { token: desk })
  app.setNow(new Date('2027-01-05T10:00:00Z'))
  const moved = await change(body.id, {
    checkIn: '2027-01-04',
    checkOut: '2027-01-07',
    unitIds: [room(1)],
    expectedTotalPaise: body.totalPaise,
  })
  expect(moved.status).toBe(201)
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-04', '1/2027-01-05', '1/2027-01-06'])
  const [old] = await app.db.owner
    .select()
    .from(schema.units)
    .where(eq(schema.units.id, room(0)))
  expect(old?.housekeepingStatus).toBe('dirty')
  for (const dates of [
    { checkIn: '2027-01-05', checkOut: '2027-01-07' },
    { checkIn: '2027-01-04', checkOut: '2027-01-05' },
  ]) {
    const wrong = await preview(body.id, { ...dates, unitIds: [room(1)] })
    expect(wrong.body.error.code, JSON.stringify(dates)).toBe('INVALID_STAY')
  }
})

test('a booking above one crore rupees can be changed', async () => {
  const large = walkIn('2027-01-07', '2027-01-09', { nightlyOverridePaise: 900_000_000 })
  const { body } = await create(large, hotel.ownerToken)
  const wanted = { checkIn: '2027-01-07', checkOut: '2027-01-09', unitIds: [room(1)] }
  const done = await change(body.id, { ...wanted, expectedTotalPaise: 1_800_000_000 })
  expect(done.status).toBe(201)
})

test('a guest who comes a day late gives the first night back', async () => {
  const { body } = await create(walkIn('2027-01-04', '2027-01-07', { unitIds: [room(0)] }))
  app.setNow(new Date('2027-01-05T10:00:00Z'))
  const late = await change(body.id, {
    checkIn: '2027-01-05',
    checkOut: '2027-01-07',
    unitIds: [room(0)],
    expectedTotalPaise: 500000,
  })
  expect(late.status).toBe(201)
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-05', '0/2027-01-06'])
})

test('a finished booking cannot be changed, nor a booking of another property', async () => {
  const { body } = await create(walkIn('2027-01-07', '2027-01-08'))
  const wanted = { checkIn: '2027-01-07', checkOut: '2027-01-08', unitIds: [room(1)] }
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const elsewhere = await addMember(app, hotel, 'manager', [second.propertyId])
  expect((await preview(body.id, wanted, elsewhere)).status).toBe(404)
  expect((await preview(body.id, { ...wanted, unitIds: second.unitIds })).status).toBe(422)
  await app.send('POST', `/api/bookings/${body.id}/cancel`, { token: desk })
  expect((await preview(body.id, wanted)).body.error.code).toBe('INVALID_TRANSITION')
})

test('a whole home keeps all its rooms when its dates change', async () => {
  hotel = await seedHomestay(app, { rooms: 2 })
  desk = hotel.ownerToken
  const twice = walkIn('2027-01-07', '2027-01-08', { quantity: 2, unitIds: hotel.unitIds })
  expect((await create(twice)).status).toBe(422)
  const { body } = await create(walkIn('2027-01-07', '2027-01-08'))
  const dates = { checkIn: '2027-01-08', checkOut: '2027-01-09' }
  expect((await preview(body.id, { ...dates, unitIds: [room(0)] })).status).toBe(422)
  const done = await change(body.id, {
    ...dates,
    unitIds: hotel.unitIds,
    expectedTotalPaise: 300000,
  })
  expect(done.status).toBe(201)
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-08', '1/2027-01-08'])
})

test('a block closes a room until it is removed', async () => {
  const block = (unitId: string, startsOn: string, endsOn: string) =>
    app.send('POST', `/api/properties/${hotel.propertyId}/blocks`, {
      token: desk,
      body: { unitId, startsOn, endsOn, reason: 'Painting' },
    })
  await create(walkIn('2027-01-08', '2027-01-09', { unitIds: [room(0)] }))
  expect((await block(room(0), '2027-01-07', '2027-01-10')).body.error.code).toBe(
    'ROOM_UNAVAILABLE',
  )
  expect((await block(room(0), '2027-01-10', '2027-01-10')).status).toBe(422)
  expect((await block(room(0), '2027-01-01', '2027-01-03')).status).toBe(422)
  const made = await block(room(1), '2027-01-07', '2027-01-10')
  expect(made.status).toBe(201)
  expect(made.body).toMatchObject({ unitId: room(1), startsOn: '2027-01-07', reason: 'Painting' })
  expect((await create(walkIn('2027-01-08', '2027-01-09'))).body.error.code).toBe(
    'ROOM_UNAVAILABLE',
  )
  const stranger = await seedHotel(app, { units: 1 })
  const path = `/api/blocks/${made.body.id}`
  expect((await app.send('DELETE', path, { token: stranger.ownerToken })).status).toBe(404)
  expect((await app.send('DELETE', path, { token: desk })).status).toBe(200)
  expect((await create(walkIn('2027-01-08', '2027-01-09'))).status).toBe(201)
  const other = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  expect((await block(other.unitIds[0] as string, '2027-01-07', '2027-01-08')).status).toBe(404)
})

test('the calendar shows rooms, stays, requests and blocks', async () => {
  const calendar = (from: string, to: string, token = desk) =>
    app.send('GET', `/api/properties/${hotel.propertyId}/calendar?from=${from}&to=${to}`, { token })
  const staying = await create(walkIn('2027-01-04', '2027-01-07', { unitIds: [room(0)] }))
  await app.send('POST', `/api/bookings/${staying.body.id}/check-in`, { token: desk })
  app.setNow(new Date('2027-01-05T10:00:00Z'))
  await change(staying.body.id, {
    checkIn: '2027-01-04',
    checkOut: '2027-01-07',
    unitIds: [room(1)],
    expectedTotalPaise: staying.body.totalPaise,
  })
  await app.send('POST', `/api/properties/${hotel.propertyId}/blocks`, {
    token: desk,
    body: { unitId: room(0), startsOn: '2027-01-10', endsOn: '2027-01-12', reason: 'Painting' },
  })
  const gone = await create(walkIn('2027-01-08', '2027-01-09'))
  await app.send('POST', `/api/bookings/${gone.body.id}/cancel`, { token: desk })
  await app.db.owner
    .update(schema.properties)
    .set({ bookingMode: 'request' })
    .where(eq(schema.properties.id, hotel.propertyId))
  const asked = await hold(app, hotel, stay(hotel.listingId, '2027-01-08', '2027-01-09'))

  const { status, body } = await calendar('2027-01-04', '2027-01-12')
  expect(status).toBe(200)
  expect(body.units.map((u: { name: string }) => u.name)).toEqual(['101', '102'])
  expect(body.bookings).toHaveLength(2)
  expect(body.bookings[0]).toMatchObject({
    id: staying.body.id,
    status: 'checked_in',
    guestName: 'Asha',
    guestPhone: expect.stringMatching(/^\+91/),
    rooms: [
      { unitId: room(0), nights: ['2027-01-04'] },
      { unitId: room(1), nights: ['2027-01-05', '2027-01-06'] },
    ],
  })
  expect(body.bookings[1]).toMatchObject({ id: asked.bookingId, status: 'requested', rooms: [] })
  expect(body.blocks).toEqual([
    {
      id: expect.any(String),
      unitId: room(0),
      startsOn: '2027-01-10',
      endsOn: '2027-01-12',
      reason: 'Painting',
    },
  ])
  expect((await calendar('2027-01-07', '2027-01-08')).body.bookings).toEqual([])

  expect((await calendar('2027-01-01', '2027-03-04')).status).toBe(200)
  expect((await calendar('2027-01-01', '2027-03-05')).status).toBe(422)
  expect((await calendar('2027-01-05', '2027-01-05')).status).toBe(422)
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const elsewhere = await addMember(app, hotel, 'manager', [second.propertyId])
  expect((await calendar('2027-01-04', '2027-01-05', elsewhere)).status).toBe(404)
  const cleaner = await addMember(app, hotel, 'housekeeping')
  expect((await calendar('2027-01-04', '2027-01-05', cleaner)).status).toBe(403)
  expect(app.api.get(LifecycleService)).toBeDefined()
})

test('choosing a room never moves the guest who has it', async () => {
  const first = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
  const [taken] = await nightsOf(app, hotel, first.bookingId)
  const wanted = room(Number(taken?.split('/')[0]))
  const full = await create(walkIn('2027-01-07', '2027-01-08', { unitIds: [wanted] }))
  expect(full.body.error.code).toBe('ROOM_UNAVAILABLE')
  const block = await app.send('POST', `/api/properties/${hotel.propertyId}/blocks`, {
    token: desk,
    body: { unitId: wanted, startsOn: '2027-01-07', endsOn: '2027-01-08', reason: 'Painting' },
  })
  expect(block.body.error.code).toBe('ROOM_UNAVAILABLE')
  expect(await nightsOf(app, hotel, first.bookingId)).toEqual([taken])
})

test('a guest who comes a day late keeps the room, or moves to later dates', async () => {
  const { body } = await create(walkIn('2027-01-04', '2027-01-07', { unitIds: [room(0)] }))
  app.setNow(new Date('2027-01-05T10:00:00Z'))
  const longer = await preview(body.id, {
    checkIn: '2027-01-04',
    checkOut: '2027-01-08',
    unitIds: [room(0)],
  })
  expect(longer.status).toBe(200)
  const later = { checkIn: '2027-01-06', checkOut: '2027-01-09', unitIds: [room(1)] }
  const { newQuote } = (await preview(body.id, later)).body
  const moved = await change(body.id, { ...later, expectedTotalPaise: newQuote.totalPaise })
  expect(moved.status).toBe(201)
  expect(await nightsOf(app, hotel)).toEqual(['1/2027-01-06', '1/2027-01-07', '1/2027-01-08'])
  const past = await preview(body.id, { ...later, checkIn: '2027-01-04' })
  expect(past.body.error.code).toBe('INVALID_STAY')
})

test('a request or a hold that ran out cannot be changed', async () => {
  const held = await create(walkIn('2027-01-07', '2027-01-08', { confirmNow: false }))
  const wanted = { checkIn: '2027-01-07', checkOut: '2027-01-08', unitIds: [room(1)] }
  expect((await preview(held.body.id, wanted)).status).toBe(200)
  app.setNow(new Date(NOW.getTime() + 31 * 60_000))
  expect((await preview(held.body.id, wanted)).body.error.code).toBe('INVALID_TRANSITION')
  await app.db.owner
    .update(schema.properties)
    .set({ bookingMode: 'request' })
    .where(eq(schema.properties.id, hotel.propertyId))
  const asked = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
  expect((await preview(asked.bookingId, wanted)).body.error.code).toBe('INVALID_TRANSITION')
})

test('a change tells live screens about the old and the new dates', async () => {
  const { body } = await create(walkIn('2027-01-07', '2027-01-08', { unitIds: [room(0)] }))
  await change(body.id, {
    checkIn: '2027-01-14',
    checkOut: '2027-01-15',
    unitIds: [room(0)],
    expectedTotalPaise: 250000,
  })
  const events = await app.db.owner
    .select()
    .from(schema.outbox)
    .where(eq(schema.outbox.propertyId, hotel.propertyId))
    .orderBy(schema.outbox.seq)
  expect(events.at(-1)).toMatchObject({
    type: 'booking.changed',
    payload: { bookingId: body.id, from: '2027-01-07', to: '2027-01-15' },
  })
  expect(JSON.stringify(events)).not.toMatch(/Asha|\+91/)
})

test('a block cannot reach further than bookings can', async () => {
  const { status } = await app.send('POST', `/api/properties/${hotel.propertyId}/blocks`, {
    token: desk,
    body: { unitId: room(0), startsOn: '2027-01-07', endsOn: '9999-01-01', reason: 'Closed' },
  })
  expect(status).toBe(422)
})
