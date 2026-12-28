import { schema } from '@easybook/db'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { startTestApp, type TestApp } from './helpers.js'
import { addMember, seedEmpty, seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterAll(() => app?.close())

const create = (hotel: TestHotel, body: unknown) =>
  app.send('POST', `/api/properties/${hotel.propertyId}/room-types`, {
    token: hotel.ownerToken,
    body,
  })
const detail = async (hotel: TestHotel, token = hotel.ownerToken) =>
  (await app.send('GET', `/api/properties/${hotel.propertyId}`, { token })).body
const empty = () => seedEmpty(app)

test('makes rooms and their room types in one go', async () => {
  const hotel = await empty()
  const { status, body } = await create(hotel, {
    roomTypes: [
      { name: 'Deluxe Room', roomNames: ['101', '102', '103'] },
      { name: 'Suite', roomNames: ['201'] },
    ],
    wholeHome: 'Whole home',
  })
  expect(status).toBe(201)
  expect(
    body.listings.map((l: Record<string, unknown>) => [l.name, l.unitCount, l.allocationMode]),
  ).toEqual([
    ['Deluxe Room', 3, 'any'],
    ['Suite', 1, 'any'],
    ['Whole home', 4, 'all'],
  ])
  const { audit, events } = await written(hotel)
  expect(audit).toEqual({ 'listing.create': 3, 'unit.create': 4 })
  expect(events).toEqual(['property.changed'])
})

test('pressed twice, or with a name that exists, nothing is made twice', async () => {
  const hotel = await empty()
  const body = { roomTypes: [{ name: 'Deluxe', roomNames: ['1', '2', '3'] }] }
  const answers = await Promise.all([create(hotel, body), create(hotel, body)])
  expect(answers.map((a) => a.status).sort()).toEqual([201, 422])
  const refused = answers.find((a) => a.status === 422)
  expect(refused?.body.error.details[0]).toEqual({
    field: 'roomTypes',
    message: 'These rooms already exist: 1, 2, 3',
  })
  await create(hotel, { roomTypes: [{ name: 'More', roomNames: ['4', '3'] }] })
  const { units, listings } = await detail(hotel)
  expect(units).toHaveLength(3)
  expect(listings.map((l: { name: string }) => l.name)).not.toContain('More')
})

test('rooms are listed as people count, and only active ones need cleaning', async () => {
  const hotel = await empty()
  const roomNames = ['A10', '101', '10', 'A2', '2', 'A1']
  await create(hotel, { roomTypes: [{ name: 'Deluxe', roomNames }] })
  const { units } = await detail(hotel)
  const inOrder = ['2', '10', '101', 'A1', 'A2', 'A10']
  expect(units.map((u: { name: string }) => u.name)).toEqual(inOrder)
  await app.send('PATCH', `/api/units/${units[0].id}`, {
    token: hotel.ownerToken,
    body: { active: false },
  })
  const token = await addMember(app, hotel, 'housekeeping', [hotel.propertyId])
  const { body, text } = await app.send('GET', `/api/properties/${hotel.propertyId}/housekeeping`, {
    token,
  })
  expect(body.rooms.map((r: { name: string }) => r.name)).toEqual(inOrder.slice(1))
  expect(body.rooms[0]).toEqual({
    id: units[1].id,
    name: '10',
    status: 'clean',
    roomTypes: ['Deluxe'],
  })
  expect(text).not.toMatch(/paise|rate/i)
})

test('housekeeping sees no prices anywhere, and front desk does', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const [clean, desk] = [
    await addMember(app, hotel, 'housekeeping'),
    await addMember(app, hotel, 'front_desk'),
  ]
  expect((await detail(hotel, clean)).listings[0]).not.toHaveProperty('rates')
  expect((await detail(hotel, desk)).listings[0].rates.basePaise).toBe(250000)
  const path = `/api/listings/${hotel.listingId}/rate-overrides?from=2027-01-01&to=2027-02-01`
  expect((await app.send('GET', path, { token: clean })).status).toBe(403)
})

test('gives the date prices of the asked nights only', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const other = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const overrides = ['2027-01-31', '2027-02-01', '2027-02-28', '2027-03-01'].map((night) => ({
    night,
    amountPaise: 400000,
  }))
  await app.send('PUT', `/api/listings/${hotel.listingId}/rate-overrides`, {
    token: hotel.ownerToken,
    body: { overrides },
  })
  const ask = (from: string, to: string, token = hotel.ownerToken) =>
    app.send('GET', `/api/listings/${hotel.listingId}/rate-overrides?from=${from}&to=${to}`, {
      token,
    })
  expect((await ask('2027-02-01', '2027-03-01')).body).toEqual(overrides.slice(1, 3))
  expect((await ask('2027-01-01', '2027-04-30')).status, 'over 92 days').toBe(422)
  expect((await ask('2027-02-01', '2027-02-01')).status).toBe(422)
  const manager = await addMember(app, hotel, 'manager', [other.propertyId])
  expect((await ask('2027-02-01', '2027-03-01', manager)).status).toBe(404)
})

test('GST can be turned on only when a rate is in force', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const save = (body: unknown) =>
    app.send('PATCH', `/api/properties/${hotel.propertyId}`, { token: hotel.ownerToken, body })
  const on = async () => {
    const { status, body } = await save({ gstRegistered: true })
    return body.error?.code ?? status
  }
  const slab = (day: string) =>
    app.db.owner
      .insert(schema.taxSlabs)
      .values({ fromPaise: 0, toPaise: null, rateBps: 500, effectiveFrom: day })
  expect(await on()).toBe('TAX_NOT_CONFIGURED')
  const created = await app.send('POST', '/api/properties', {
    token: hotel.ownerToken,
    body: { name: 'N', kind: 'hotel', gstRegistered: true },
  })
  expect(created.body.error.code).toBe('TAX_NOT_CONFIGURED')
  await slab('2027-01-05') // tomorrow
  expect(await on()).toBe('TAX_NOT_CONFIGURED')
  expect((await detail(hotel)).gstRatesReady).toBe(false)
  await slab('2027-01-04')
  expect((await detail(hotel)).gstRatesReady).toBe(true)
  expect(await on()).toBe(200)
  await app.db.owner.delete(schema.taxSlabs)
  expect((await save({ gstRegistered: true, name: 'Still fine' })).status).toBe(200)
  expect((await save({ gstRegistered: false })).status).toBe(200)
})

test('a PIN code has six digits', async () => {
  const hotel = await empty()
  const save = async (pinCode: string) =>
    (
      await app.send('PATCH', `/api/properties/${hotel.propertyId}`, {
        token: hotel.ownerToken,
        body: { pinCode },
      })
    ).status
  expect([await save('68561'), await save('085612'), await save('685612')]).toEqual([422, 422, 200])
})

async function written(hotel: TestHotel) {
  const rows = await app.db.owner.execute<{ action: string; n: number }>(
    sql`select action, count(*)::int n from audit_log where tenant_id = ${hotel.tenantId} group by 1`,
  )
  const events = await app.db.owner
    .select({ type: schema.outbox.type })
    .from(schema.outbox)
    .where(eq(schema.outbox.tenantId, hotel.tenantId))
  return {
    audit: Object.fromEntries([...rows].map((r) => [r.action, r.n])),
    events: events.map((e) => e.type),
  }
}

test('the history says that the phone changed, but not the number', async () => {
  const hotel = await empty()
  const { status } = await app.send('PATCH', `/api/properties/${hotel.propertyId}`, {
    token: hotel.ownerToken,
    body: { phoneE164: '98765 43210', city: 'Munnar' },
  })
  expect(status).toBe(200)
  const rows = await app.db.owner
    .select()
    .from(schema.auditLog)
    .where(eq(schema.auditLog.entityId, hotel.propertyId))
  expect(rows.at(-1)?.data).toEqual({ city: 'Munnar', phoneE164: 'changed' })
})
