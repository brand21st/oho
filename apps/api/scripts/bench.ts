import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { schema } from '@easybook/db'
import { addDays, indiaToday } from '@easybook/domain'
import startServer from '../../../packages/db/src/testing/global-setup.js'
import { HoldService } from '../src/bookings/hold.service.js'
import { stay } from '../test/booking-helpers.js'
import { startTestApp, type TestApp } from '../test/helpers.js'
import { seedHotel, type TestHotel } from '../test/hotel.js'

// Measures searches and holds on this computer, with its own throwaway database.

const PROPERTIES = 20
const ROOMS = 20
const DAYS = 60
const FULL = 0.7
const SEARCHES = 500
const HOLDS = 200
const AT_ONCE = 10
const MAX_MS = 60_000

const stopServer = await startServer()
let failed = true
try {
  const app = await startTestApp({ demo: false, now: new Date() })
  try {
    failed = await run(app)
  } finally {
    await app.close()
  }
} finally {
  await stopServer()
}
process.exitCode = failed ? 1 : 0

async function run(app: TestApp): Promise<boolean> {
  const today = indiaToday(app.now())
  const hotels: TestHotel[] = []
  for (let index = 0; index < PROPERTIES; index++)
    hotels.push(await seedHotel(app, { units: ROOMS }))
  for (const hotel of hotels) await fill(app, hotel, today)
  console.log(`${PROPERTIES} properties with ${ROOMS} rooms, ${FULL * 100}% full for ${DAYS} days`)

  const pick = (index: number) => {
    const hotel = hotels[index % PROPERTIES] as TestHotel
    const checkIn = addDays(today, 1 + ((index * 7) % (DAYS - 4)))
    return { hotel, checkIn, checkOut: addDays(checkIn, 1 + (index % 3)) }
  }
  const deadline = performance.now() + MAX_MS
  const searches = await measure(SEARCHES, deadline, async (index) => {
    const { hotel, checkIn, checkOut } = pick(index)
    const query = `checkIn=${checkIn}&checkOut=${checkOut}&adults=2`
    const { status } = await app.send(
      'GET',
      `/api/public/properties/${hotel.slug}/availability?${query}`,
    )
    if (status !== 200) throw new Error(`Search answered ${status}`)
  })
  let full = 0
  const holds = await measure(HOLDS, deadline, async (index) => {
    const { hotel, checkIn, checkOut } = pick(index)
    const input = stay(hotel.listingId, checkIn, checkOut)
    try {
      await app.api.get(HoldService).create(hotel.slug, input, randomUUID())
    } catch (error) {
      if ((error as { code?: string }).code !== 'ROOM_UNAVAILABLE') throw error
      full++
    }
  })
  const searchesFit = report('Search', searches, SEARCHES, 300)
  const holdsFit = report('Hold', holds, HOLDS, 500)
  console.log(`${full} holds found no free room`)
  return !searchesFit || !holdsFit
}

/** Confirmed stays of 1 to 4 nights in 14 of 20 rooms' worth of nights, with gaps between them. */
async function fill(app: TestApp, hotel: TestHotel, today: string) {
  const { tenantId, propertyId, listingId, unitIds } = hotel
  const guestId = randomUUID()
  await app.db.owner
    .insert(schema.guests)
    .values({ id: guestId, tenantId, name: 'Bench', phoneE164: '+919800000000' })
  const stays: Array<typeof schema.bookings.$inferInsert & { id: string; unitId: string }> = []
  for (const [room, unitId] of unitIds.entries()) {
    let taken = 0
    for (let day = room % 3; day < DAYS; ) {
      if (taken >= FULL * (day + 1)) {
        day++
        continue
      }
      const nights = Math.min(1 + ((room + day) % 4), DAYS - day)
      const id = randomUUID()
      stays.push({
        id,
        unitId,
        tenantId,
        propertyId,
        listingId,
        guestId,
        guestName: 'Bench',
        reference: `B-${id}`,
        source: 'phone',
        status: 'confirmed',
        checkIn: addDays(today, day),
        checkOut: addDays(today, day + nights),
        quantity: 1,
        adults: 2,
        children: 0,
        quote: { nights: [], subtotalPaise: 0, taxPaise: 0, totalPaise: 0 },
        totalPaise: 0,
        cancellationPolicy: 'free_1_day',
        idempotencyKey: id,
        requestHash: id,
        accessTokenHash: id,
      })
      taken += nights
      day += nights
    }
  }
  await app.db.owner.insert(schema.bookings).values(stays.map(({ unitId, ...row }) => row))
  await app.db.owner
    .insert(schema.bookingUnits)
    .values(stays.map(({ id, unitId }) => ({ tenantId, bookingId: id, unitId })))
  const nights = stays.flatMap(({ id, unitId, checkIn, checkOut }) => {
    const rows = []
    for (let night = checkIn; night < checkOut; night = addDays(night, 1)) {
      rows.push({ tenantId, propertyId, unitId, night, bookingId: id })
    }
    return rows
  })
  await app.db.owner.insert(schema.unitNights).values(nights)
}

/** Times each call, a few at once, and stops at the deadline. */
async function measure(count: number, deadline: number, work: (index: number) => Promise<void>) {
  await work(count) // the first one also opens connections
  const times: number[] = []
  let next = 0
  const runner = async () => {
    while (next < count && performance.now() < deadline) {
      const index = next++
      const start = performance.now()
      await work(index)
      times.push(performance.now() - start)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, runner))
  return times.sort((a, b) => a - b)
}

function report(name: string, times: number[], wanted: number, limitMs: number): boolean {
  const p95 = times[Math.ceil(times.length * 0.95) - 1] ?? Number.POSITIVE_INFINITY
  const middle = times[Math.floor(times.length / 2)] ?? Number.POSITIVE_INFINITY
  const isGood = times.length === wanted && p95 <= limitMs
  console.log(
    `${name}: ${times.length} of ${wanted}, middle ${middle.toFixed(0)} ms, ` +
      `95% within ${p95.toFixed(0)} ms (limit ${limitMs} ms) ${isGood ? 'OK' : 'TOO SLOW'}`,
  )
  return isGood
}
