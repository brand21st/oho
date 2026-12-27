import type { INestApplicationContext } from '@nestjs/common'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { EventPublisher } from '../src/events/publisher.js'
import { hold, stay } from './booking-helpers.js'
import { NOW, signToken, startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel, type TestHotel } from './hotel.js'
import { openStream, type Stream, soon, startWorker, waiting } from './live.js'

let app: TestApp
let worker: INestApplicationContext
let url: string
let hotel: TestHotel
const streams: Stream[] = []
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  url = await app.listen()
  worker = await startWorker(app)
})
beforeEach(async () => {
  for (const stream of streams.splice(0)) stream.close()
  app.setNow(NOW)
  hotel = await seedHotel(app, { units: 2 })
})
afterAll(async () => {
  await worker?.close()
  await app?.close()
})

const open = async (path: string, token?: string) => {
  const stream = await openStream(`${url}${path}`, token)
  streams.push(stream)
  return stream
}
const staffPath = () => `/api/properties/${hotel.propertyId}/events`

test('a hold reaches every open calendar within a second', async () => {
  const desk = await addMember(app, hotel, 'front_desk')
  const [one, two] = await Promise.all([
    open(staffPath(), hotel.ownerToken),
    open(staffPath(), desk),
  ])
  expect(two.status).toBe(200)
  expect(two.headers.get('content-type')).toContain('text/event-stream')
  expect(two.headers.get('cache-control')).toBe('no-store')
  expect(two.headers.get('x-accel-buffering')).toBe('no')
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  const event = {
    id: expect.any(String),
    type: 'booking.changed',
    propertyId: hotel.propertyId,
    bookingId,
    from: '2027-01-07',
    to: '2027-01-09',
  }
  await soon(() => expect(two.events()).toEqual([event]), 1000)
  await soon(() => expect(one.events()).toEqual([event]))
})

test('visitors learn which nights changed, and nothing about the booking', async () => {
  const visitor = await open(`/api/public/properties/${hotel.slug}/events`)
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  await soon(() => expect(visitor.events()).toHaveLength(1))
  expect(visitor.events()[0]).toEqual({
    id: expect.any(String),
    type: 'inventory.changed',
    from: '2027-01-07',
    to: '2027-01-09',
  })
  expect(visitor.text()).not.toContain(bookingId)
})

test('a guest hears only about their own booking', async () => {
  const mine = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  await soon(async () => expect(await waiting(app)).toBe(0))
  const guest = await open(`/api/public/bookings/${mine.accessToken}/events`)
  const everything = await open(staffPath(), hotel.ownerToken)
  await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  await app.send('POST', `/api/bookings/${mine.bookingId}/cancel`, { token: hotel.ownerToken })
  await soon(() => expect(everything.events()).toHaveLength(2))
  await soon(() => expect(guest.events()).toHaveLength(1))
  expect(guest.events()[0]).toEqual({ id: expect.any(String), type: 'booking.changed' })
})

test('streams are only for people who may see the property', async () => {
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const elsewhere = await addMember(app, hotel, 'manager', [second.propertyId])
  const cleaner = await addMember(app, hotel, 'housekeeping')
  const stranger = await seedHotel(app, { units: 1 })
  expect((await open(staffPath(), elsewhere)).status).toBe(404)
  expect((await open(staffPath(), stranger.ownerToken)).status).toBe(404)
  expect((await open(staffPath(), cleaner)).status).toBe(403)
  expect((await open(staffPath())).status).toBe(401)
  const draft = await seedHotel(app, { units: 1, status: 'draft' })
  expect((await open(`/api/public/properties/${draft.slug}/events`)).status).toBe(404)
  expect((await open('/api/public/bookings/wrong/events')).status).toBe(404)
})

test('a stream ends with the login', async () => {
  const token = await signToken(hotel.ownerId, { expiresAt: new Date(NOW.getTime() + 1000) })
  const stream = await open(staffPath(), token)
  expect(stream.status).toBe(200)
  await stream.ended
  expect(stream.text()).toContain(': connected')
})

test('leaving stops the subscription', async () => {
  const publisher = app.api.get(EventPublisher)
  const stops: Array<ReturnType<typeof vi.fn>> = []
  const subscribe = publisher.subscribe.bind(publisher)
  const spy = vi.spyOn(publisher, 'subscribe').mockImplementation(async (channel, listener) => {
    const stop = vi.fn(await subscribe(channel, listener))
    stops.push(stop)
    return stop
  })
  const stream = await open(staffPath(), hotel.ownerToken)
  expect(stops[0]).not.toHaveBeenCalled()
  stream.close()
  await soon(() => expect(stops[0]).toHaveBeenCalledOnce())
  spy.mockRestore()
})

test('a quiet stream is kept open', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  try {
    const stream = await open(staffPath(), hotel.ownerToken)
    await vi.advanceTimersByTimeAsync(25_000)
    vi.useRealTimers()
    await soon(() => expect(stream.text()).toContain(': still here'))
  } finally {
    vi.useRealTimers()
  }
})

test('asking only for the headers of a stream subscribes nobody', async () => {
  const subscribe = vi.spyOn(app.api.get(EventPublisher), 'subscribe')
  const response = await fetch(`${url}${staffPath()}`, {
    method: 'HEAD',
    headers: { authorization: `Bearer ${hotel.ownerToken}` },
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toMatch(/^text\/event-stream/)
  expect(subscribe).not.toHaveBeenCalled()
  subscribe.mockRestore()
})

test('an open stream does not keep the API from stopping', async () => {
  const second = await startTestApp({ demo: false })
  const other = await seedHotel(second, { units: 1 })
  const stream = await openStream(
    `${await second.listen()}/api/public/properties/${other.slug}/events`,
  )
  await second.close()
  await stream.ended
})
