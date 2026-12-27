import { randomUUID } from 'node:crypto'
import { schema } from '@easybook/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { LifecycleService } from '../src/bookings/lifecycle.service.js'
import { stay } from './booking-helpers.js'
import { signToken, startTestApp, type TestApp } from './helpers.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterAll(() => app?.close())

test('from signing up to a guest leaving early', async () => {
  const token = await signToken(randomUUID())
  const ask = async (method: 'POST' | 'PUT' | 'GET', path: string, body?: unknown) => {
    const answer = await app.send(method, `/api${path}`, { token, body })
    expect(answer.status, `${method} ${path}: ${answer.text}`).toBeLessThan(300)
    return answer.body
  }

  const tenant = await ask('POST', '/tenants', { name: 'Hill Stays' })
  const property = await ask('POST', '/properties', { name: 'Hill View', kind: 'hotel' })
  const rooms: Array<{ id: string }> = []
  for (const name of ['101', '102']) {
    rooms.push(await ask('POST', `/properties/${property.id}/units`, { name }))
  }
  const unitIds = rooms.map((room) => room.id)
  const listing = await ask('POST', `/properties/${property.id}/listings`, {
    name: 'Deluxe',
    unitIds,
  })
  await ask('PUT', `/listings/${listing.id}/rates`, {
    basePaise: 250000,
    weekendPaise: null,
    includedAdults: 2,
    maxAdults: 3,
    maxChildren: 1,
  })

  const site = `/api/public/properties/${property.slug}`
  const search = `${site}/availability?checkIn=2027-01-04&checkOut=2027-01-07&adults=2&quantity=2`
  expect((await app.send('GET', search)).status).toBe(404) // not public yet
  await app.db.owner
    .update(schema.properties)
    .set({ status: 'published' })
    .where(eq(schema.properties.id, property.id))
  expect((await app.send('GET', search)).body).toMatchObject([{ available: true }])

  const held = await app.send('POST', `${site}/bookings`, {
    body: stay(listing.id, '2027-01-04', '2027-01-07', { quantity: 2, adults: 4 }),
    headers: { 'idempotency-key': randomUUID() },
  })
  expect(held.body).toMatchObject({ status: 'awaiting_payment', quote: { totalPaise: 1500000 } })
  expect((await app.send('GET', search)).body).toMatchObject([{ available: false }])

  const id = held.body.bookingId
  await app.api.get(LifecycleService).confirm(tenant.id, id) // as a payment will do
  await ask('POST', `/bookings/${id}/check-in`)
  app.setNow(new Date('2027-01-05T06:00:00Z'))
  await ask('POST', `/bookings/${id}/check-out`)

  const guest = await app.send('GET', `/api/public/bookings/${held.body.accessToken}`)
  expect(guest.body).toMatchObject({ status: 'checked_out', totalPaise: 1500000 })
  const rest = search.replace('checkIn=2027-01-04', 'checkIn=2027-01-05')
  expect((await app.send('GET', rest)).body).toMatchObject([{ available: true }])
  const calendar = await ask(
    'GET',
    `/properties/${property.id}/calendar?from=2027-01-04&to=2027-01-07`,
  )
  expect(calendar.units).toMatchObject([
    { housekeepingStatus: 'dirty' },
    { housekeepingStatus: 'dirty' },
  ])
  expect(calendar.bookings[0].rooms.map((room: { nights: string[] }) => room.nights)).toEqual([
    ['2027-01-04'],
    ['2027-01-04'],
  ])
})
