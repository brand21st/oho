import type { INestApplicationContext } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { createApi } from '../src/app.js'
import { OutboxService } from '../src/events/outbox.service.js'
import { EventPublisher, type LiveEvent, propertyChannel } from '../src/events/publisher.js'
import { hold, nightsOf, statusOf, stay } from './booking-helpers.js'
import { NOW, startTestApp, type TestApp } from './helpers.js'
import { seedHotel } from './hotel.js'
import { openStream, soon, startWorker, waiting } from './live.js'

let app: TestApp
const workers: INestApplicationContext[] = []
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterEach(async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.close()))
  app.setNow(NOW)
})
afterAll(() => app?.close())
const start = async (count = 1) => {
  workers.push(...(await Promise.all(Array.from({ length: count }, () => startWorker(app)))))
}

test('an event that could not be sent is sent on the next run', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-09'))
  const publish = vi.fn(async (_channel: string, _event: LiveEvent) => {})
  const add = vi.fn(async () => {})
  const queue = { add } as unknown as Queue
  const outbox = new OutboxService(app.db.app, { now: app.now }, { publish }, queue)

  publish.mockRejectedValueOnce(new Error('Redis is down'))
  await expect(outbox.publishPending(10)).rejects.toThrow('Redis is down')
  expect(await waiting(app)).toBe(1)
  add.mockRejectedValueOnce(new Error('Queue is down'))
  await expect(outbox.publishPending(10)).rejects.toThrow('Queue is down')
  expect(await waiting(app)).toBe(1)

  expect(await outbox.publishPending(10)).toBe(1)
  expect(await waiting(app)).toBe(0)
  expect(publish.mock.lastCall?.[1]).toMatchObject({ bookingId })
  expect(await outbox.publishPending(10)).toBe(0)
})

test('an event that can never be sent does not hold up the others', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  await app.db.owner.execute(sql`
    insert into outbox (tenant_id, property_id, type, payload) values (${hotel.tenantId},
      ${hotel.propertyId}, 'booking.created', ${JSON.stringify({ bookingId: hotel.unitIds[0], expiresAt: 'soon' })}::jsonb)`)
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
  const publish = vi.fn(async (_channel: string, _event: LiveEvent) => {})
  // The real queue refuses a delay that is not a number.
  const add = async (_name: string, _job: unknown, { delay }: { delay: number }) => {
    if (Number.isNaN(delay)) throw new Error('Bad delay')
  }
  const queue = { add } as unknown as Queue
  const outbox = new OutboxService(app.db.app, { now: app.now }, { publish }, queue)
  await outbox.publishPending(10)
  expect(publish.mock.lastCall?.[1]).toMatchObject({ bookingId })
  expect(await waiting(app)).toBe(0)
})

test('two workers send 100 events without losing any', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const received: LiveEvent[] = []
  const stop = await app.api
    .get(EventPublisher)
    .subscribe(propertyChannel(hotel.propertyId), (event) => received.push(event))
  await start(2)
  const rows = await app.db.owner.execute<{ id: string }>(sql`
    insert into outbox (tenant_id, property_id, type, payload)
    select ${hotel.tenantId}, ${hotel.propertyId}, 'unit.changed', '{}' from generate_series(1, 100)
    returning id`)
  const ids = rows.map((row) => row.id).sort()
  await soon(() => expect([...new Set(received.map((event) => event.id))].sort()).toEqual(ids))
  await soon(async () => expect(await waiting(app)).toBe(0))
  await stop()
})

test('an event reaches a visitor connected to another copy of the API', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const other = await createApi(app.config, app.options)
  await other.listen(0, '127.0.0.1')
  try {
    const stream = await openStream(
      `${await other.getUrl()}/api/properties/${hotel.propertyId}/events`,
      hotel.ownerToken,
    )
    await start()
    const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
    await soon(() => expect(stream.events()).toMatchObject([{ bookingId }]))
  } finally {
    await other.close() // also proves that an open stream does not keep the API from stopping
  }
})

test('a room is free again the moment its hold runs out', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
  const end = NOW.getTime() + 30 * 60_000
  app.setNow(new Date(end - 1500))
  await start()
  await soon(async () => expect(await waiting(app)).toBe(0))
  expect(await statusOf(app, bookingId)).toBe('awaiting_payment')
  app.setNow(new Date(end))
  await soon(async () => expect(await statusOf(app, bookingId)).toBe('expired'))
  expect(await nightsOf(app, hotel)).toEqual([])
})

test('a hold whose job was lost is found by the sweep', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const { bookingId } = await hold(app, hotel, stay(hotel.listingId, '2027-01-07', '2027-01-08'))
  await app.db.owner.execute(sql`update outbox set published_at = now()`)
  app.setNow(new Date(NOW.getTime() + 31 * 60_000))
  await start()
  await soon(async () => expect(await statusOf(app, bookingId)).toBe('expired'))
})
