import { schema } from '@easybook/db'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { LifecycleService } from '../src/bookings/lifecycle.service.js'
import { code, guest, hold, nightsOf, setStatus, statusOf, stay } from './booking-helpers.js'
import { NOW, startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
let hotel: TestHotel
let lifecycle: LifecycleService
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  lifecycle = app.api.get(LifecycleService)
})
beforeEach(async () => {
  app.setNow(NOW)
  hotel = await seedHotel(app, { units: 1 })
})
afterAll(() => app?.close())

const act = (id: string, action: string, token = hotel.ownerToken) =>
  app.send('POST', `/api/bookings/${id}/${action}`, { token })
const after = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const events = async (bookingId: string) => {
  const rows = await app.db.owner.execute<{ type: string }>(
    sql`select type from outbox where payload->>'bookingId' = ${bookingId} order by seq`,
  )
  return rows.map((row) => row.type)
}
const actions = async (bookingId: string) => {
  const rows = await app.db.owner
    .select()
    .from(schema.auditLog)
    .where(eq(schema.auditLog.entityId, bookingId))
    .orderBy(schema.auditLog.createdAt)
  return rows.map((row) => row.action)
}
const book = (checkIn: string, checkOut: string, target = hotel) =>
  hold(app, target, stay(target.listingId, checkIn, checkOut))
const confirmedElsewhere = async () => {
  const other = await seedHotel(app, { units: 1 })
  const made = await book('2027-01-07', '2027-01-08', other)
  await lifecycle.confirm(other.tenantId, made.bookingId)
  return made
}
const confirmed = async (checkIn: string, checkOut: string) => {
  const made = await book(checkIn, checkOut)
  await lifecycle.confirm(hotel.tenantId, made.bookingId)
  return made
}

test('approving a request holds the room for 2 hours', async () => {
  const asks = await seedHotel(app, { units: 1, bookingMode: 'request' })
  const [one, two] = [
    await book('2027-01-07', '2027-01-08', asks),
    await book('2027-01-07', '2027-01-08', asks),
  ]
  const { status, body } = await act(one.bookingId, 'approve', asks.ownerToken)
  expect(status).toBe(201)
  expect(body).toMatchObject({ status: 'awaiting_payment', expiresAt: after(120).toISOString() })
  expect(await nightsOf(app, asks, one.bookingId)).toEqual(['0/2027-01-07'])
  const gone = await act(two.bookingId, 'approve', asks.ownerToken)
  expect(gone.body.error.code).toBe('ROOM_GONE')
  expect(await statusOf(app, two.bookingId)).toBe('requested')
  expect((await act(two.bookingId, 'decline', asks.ownerToken)).body.status).toBe('declined')
})

test('two requests for the last room approved together: one gets it', async () => {
  const asks = await seedHotel(app, { units: 1, bookingMode: 'request' })
  const made = [
    await book('2027-01-07', '2027-01-08', asks),
    await book('2027-01-07', '2027-01-08', asks),
  ]
  const answers = await Promise.all(made.map((b) => act(b.bookingId, 'approve', asks.ownerToken)))
  expect(answers.map((a) => a.body.error?.code ?? 'OK').sort()).toEqual(['OK', 'ROOM_GONE'])
})

test('a request for a day that has passed cannot be approved', async () => {
  const asks = await seedHotel(app, { units: 1, bookingMode: 'request' })
  const made = await book('2027-01-04', '2027-01-06', asks)
  app.setNow(after(11 * 60 + 50)) // 23:20 in India, still the same day
  expect((await act(made.bookingId, 'approve', asks.ownerToken)).status).toBe(201)
  app.setNow(NOW)
  const late = await seedHotel(app, { units: 1, bookingMode: 'request', requestHours: 48 })
  const old = await book('2027-01-04', '2027-01-06', late)
  app.setNow(after(24 * 60))
  expect((await act(old.bookingId, 'approve', late.ownerToken)).body.error.code).toBe(
    'INVALID_STAY',
  )
})

test('confirming ends the time limit, once', async () => {
  const made = await book('2027-01-07', '2027-01-08')
  const first = await lifecycle.confirm(hotel.tenantId, made.bookingId)
  expect(first).toMatchObject({ status: 'confirmed', expiresAt: null })
  expect(await lifecycle.confirm(hotel.tenantId, made.bookingId)).toEqual(first)
  expect(await events(made.bookingId)).toEqual(['booking.created', 'booking.changed'])
  expect(await actions(made.bookingId)).toEqual(['booking.create', 'booking.confirm'])
})

test('a payment after the time limit wins the room back if it is free', async () => {
  const made = await book('2027-01-07', '2027-01-08')
  app.setNow(after(31))
  await lifecycle.expireDue(100)
  expect(await statusOf(app, made.bookingId)).toBe('expired')
  expect(await nightsOf(app, hotel)).toEqual([])
  await lifecycle.confirm(hotel.tenantId, made.bookingId)
  expect(await nightsOf(app, hotel, made.bookingId)).toEqual(['0/2027-01-07'])
})

test('a late payment never takes the room from someone else', async () => {
  const made = await book('2027-01-07', '2027-01-08')
  app.setNow(after(31))
  const other = await book('2027-01-07', '2027-01-08')
  expect(await code(lifecycle.confirm(hotel.tenantId, made.bookingId))).toBe('ROOM_GONE')
  expect(await statusOf(app, made.bookingId)).toBe('expired')
  expect(await nightsOf(app, hotel, other.bookingId)).toEqual(['0/2027-01-07'])
})

test('a payment for a stay that is over does not confirm it', async () => {
  const made = await book('2027-01-04', '2027-01-05')
  app.setNow(new Date('2027-01-05T06:00:00Z'))
  await lifecycle.expireDue(100)
  expect(await code(lifecycle.confirm(hotel.tenantId, made.bookingId))).toBe('ROOM_GONE')
})

test('confirming at the moment of expiry never leaves a booking without its room', async () => {
  const many = await seedHotel(app, { units: 50 })
  const made = await Promise.all(
    Array.from({ length: 50 }, () => book('2027-01-07', '2027-01-08', many)),
  )
  app.setNow(after(30))
  await Promise.all([
    ...made.map((b) => lifecycle.confirm(many.tenantId, b.bookingId)),
    ...Array.from({ length: 5 }, () => lifecycle.expireDue(100)),
  ])
  for (const { bookingId } of made) {
    expect(await statusOf(app, bookingId)).toBe('confirmed')
    expect(await nightsOf(app, many, bookingId)).toHaveLength(1)
  }
})

test('cancelling frees the nights and says what to refund', async () => {
  const one = await confirmed('2027-01-07', '2027-01-09')
  const byStaff = await act(one.bookingId, 'cancel')
  expect(byStaff.body).toMatchObject({ booking: { status: 'cancelled' }, refundPaise: 0 })
  expect(await nightsOf(app, hotel)).toEqual([])
  // The owner gives everything back; a guest who cancels on the day pays for the first night.
  const two = await confirmed('2027-01-07', '2027-01-09')
  const actor = {
    userId: hotel.ownerId,
    tenantId: hotel.tenantId,
    role: 'owner' as const,
    propertyIds: 'all' as const,
    tokenExpiresAt: NOW,
  }
  expect((await lifecycle.cancelByStaff(actor, two.bookingId, 550000)).refundPaise).toBe(550000)
  const three = await confirmed('2027-01-07', '2027-01-09')
  app.setNow(new Date('2027-01-07T06:00:00Z'))
  expect((await lifecycle.cancelByGuest(three.accessToken, 550000)).refundPaise).toBe(300000)
  expect((await act(three.bookingId, 'cancel')).body.error.code).toBe('INVALID_TRANSITION')
})

test('a guest cancels with their own link', async () => {
  const made = await confirmed('2027-01-07', '2027-01-09')
  const path = `/api/public/bookings/${made.accessToken}/cancel`
  const { status, body } = await app.send('POST', path)
  expect(status).toBe(201)
  expect(body).toEqual({ status: 'cancelled', refundPaise: 0 })
  expect((await app.send('POST', '/api/public/bookings/wrong/cancel')).status).toBe(404)
})

test('a guest who does not come keeps only the first night', async () => {
  const made = await confirmed('2027-01-07', '2027-01-10')
  expect((await act(made.bookingId, 'no-show')).body.error.code).toBe('INVALID_TRANSITION')
  app.setNow(new Date('2027-01-07T15:00:00Z'))
  expect((await act(made.bookingId, 'no-show')).body.status).toBe('no_show')
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-07'])
})

test('check-in fixes the room, and early check-out frees the other nights', async () => {
  const made = await confirmed('2027-01-07', '2027-01-10')
  expect((await act(made.bookingId, 'check-in')).body.error.code).toBe('INVALID_TRANSITION')
  app.setNow(new Date('2027-01-07T08:30:00Z'))
  expect((await act(made.bookingId, 'check-in')).body.status).toBe('checked_in')
  const [room] = await app.db.owner
    .select()
    .from(schema.bookingUnits)
    .where(eq(schema.bookingUnits.bookingId, made.bookingId))
  expect(room?.pinned).toBe(true)
  app.setNow(new Date('2027-01-08T05:00:00Z'))
  expect((await act(made.bookingId, 'check-out')).body.status).toBe('checked_out')
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-07'])
  const [unit] = await app.db.owner
    .select()
    .from(schema.units)
    .where(eq(schema.units.id, hotel.unitIds[0] as string))
  expect(unit?.housekeepingStatus).toBe('dirty')
  expect(await code(book('2027-01-08', '2027-01-10'))).toBe('OK')
  expect(await actions(made.bookingId)).toEqual([
    'booking.create',
    'booking.confirm',
    'booking.check_in',
    'booking.check_out',
  ])
  expect(await events(made.bookingId)).toHaveLength(4)
})

test('a guest who arrives after midnight can still check in', async () => {
  const made = await confirmed('2027-01-07', '2027-01-08')
  app.setNow(new Date('2027-01-07T19:00:00Z')) // 00:30 on 8 January in India
  expect((await act(made.bookingId, 'check-in')).body.status).toBe('checked_in')
  expect((await act(made.bookingId, 'check-out')).body.status).toBe('checked_out')
  expect(await nightsOf(app, hotel)).toEqual(['0/2027-01-07'])
})

test('a guest cannot cancel once the check-in day has passed', async () => {
  const made = await confirmed('2027-01-07', '2027-01-10')
  app.setNow(new Date('2027-01-07T15:00:00Z'))
  const other = await confirmedElsewhere()
  expect((await lifecycle.cancelByGuest(other.accessToken, 0)).booking.status).toBe('cancelled')
  for (const time of ['2027-01-07T19:00:00Z', '2027-01-12T06:00:00Z']) {
    app.setNow(new Date(time))
    expect(await code(lifecycle.cancelByGuest(made.accessToken, 750000))).toBe('INVALID_TRANSITION')
  }
  expect(await statusOf(app, made.bookingId)).toBe('confirmed')
})

test('a late payment never confirms a room that was removed', async () => {
  const made = await book('2027-01-07', '2027-01-08')
  app.setNow(after(31))
  const removed = await app.send('DELETE', `/api/units/${hotel.unitIds[0]}`, {
    token: hotel.ownerToken,
  })
  expect(removed.status).toBe(200)
  expect(await code(lifecycle.confirm(hotel.tenantId, made.bookingId))).toBe('ROOM_GONE')
})

test('nobody checks in after the stay is over', async () => {
  const made = await confirmed('2027-01-07', '2027-01-08')
  app.setNow(new Date('2027-01-08T08:30:00Z'))
  expect((await act(made.bookingId, 'check-in')).body.error.code).toBe('INVALID_TRANSITION')
})

test('holds and unanswered requests of every business run out', async () => {
  app.setNow(after(24 * 60))
  await lifecycle.expireDue(1000) // what earlier tests left
  app.setNow(NOW)
  const asks = await seedHotel(app, { units: 1, bookingMode: 'request' })
  const paid = await seedHotel(app, { units: 1 })
  const held = await book('2027-01-07', '2027-01-08')
  const asked = await book('2027-01-07', '2027-01-08', asks)
  const safe = await book('2027-01-07', '2027-01-08', paid)
  await lifecycle.confirm(paid.tenantId, safe.bookingId)
  app.setNow(after(29))
  expect(await lifecycle.expireDue(100)).toBe(0)
  app.setNow(after(12 * 60))
  expect(await lifecycle.expireDue(100)).toBe(2)
  expect(await statusOf(app, held.bookingId)).toBe('expired')
  expect(await statusOf(app, asked.bookingId)).toBe('expired')
  expect(await statusOf(app, safe.bookingId)).toBe('confirmed')
  expect(await nightsOf(app, hotel)).toEqual([])
  expect(await actions(held.bookingId)).toEqual(['booking.create', 'booking.expire'])
  expect(await events(held.bookingId)).toHaveLength(2)
})

test('staff of another property, housekeeping and guests cannot act', async () => {
  const made = await confirmed('2027-01-07', '2027-01-08')
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const elsewhere = await addMember(app, hotel, 'front_desk', [second.propertyId])
  expect((await act(made.bookingId, 'cancel', elsewhere)).status).toBe(404)
  expect(
    (await act(made.bookingId, 'cancel', await addMember(app, hotel, 'housekeeping'))).status,
  ).toBe(403)
  const stranger = await seedHotel(app, { units: 1 })
  expect((await act(made.bookingId, 'cancel', stranger.ownerToken)).status).toBe(404)
  expect((await app.send('POST', `/api/bookings/${made.bookingId}/cancel`)).status).toBe(401)
  const desk = await addMember(app, hotel, 'front_desk')
  expect((await act(made.bookingId, 'cancel', desk)).status).toBe(201)
})

test('no address confirms a booking or publishes a property', async () => {
  const made = await book('2027-01-07', '2027-01-08')
  for (const path of [
    `/api/bookings/${made.bookingId}/confirm`,
    `/api/public/bookings/${made.accessToken}/confirm`,
    `/api/properties/${hotel.propertyId}/publish`,
  ]) {
    expect((await app.send('POST', path, { token: hotel.ownerToken })).status, path).toBe(404)
  }
  await setStatus(app, made.bookingId, 'cancelled')
  expect(guest().phone).toMatch(/^\+91/)
})
