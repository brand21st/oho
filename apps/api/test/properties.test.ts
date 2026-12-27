import { randomUUID } from 'node:crypto'
import { schema } from '@easybook/db'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel, seedListing, type TestHotel } from './hotel.js'

let app: TestApp
let hotel: TestHotel
let token: string
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  hotel = await seedHotel(app, { units: 3 })
  token = hotel.ownerToken
})
afterAll(() => app?.close())

const RATES = {
  basePaise: 250000,
  weekendPaise: 300000,
  weekendDays: [5, 6],
  includedAdults: 2,
  maxAdults: 3,
  maxChildren: 1,
  extraAdultPaise: 50000,
  extraChildPaise: 0,
  minNights: 1,
}

/** Puts a booking straight into the database. */
async function book(target: TestHotel, unitId: string, checkIn: string, checkOut: string) {
  const { tenantId, propertyId, listingId } = target
  const { owner } = app.db
  const [guest] = await owner
    .insert(schema.guests)
    .values({ tenantId, name: 'G', phoneE164: `+9198${Math.random().toString().slice(2, 10)}` })
    .returning()
  const id = randomUUID()
  const reference = `EB-${id.slice(0, 6)}`
  await owner.insert(schema.bookings).values({
    id,
    tenantId,
    propertyId,
    listingId,
    guestId: guest?.id as string,
    guestName: 'G',
    reference,
    source: 'phone',
    status: 'confirmed',
    checkIn,
    checkOut,
    quantity: 1,
    adults: 1,
    children: 0,
    quote: {},
    totalPaise: 0,
    cancellationPolicy: 'free_1_day',
    idempotencyKey: id,
    requestHash: '',
    accessTokenHash: id,
  })
  await owner.insert(schema.bookingUnits).values({ tenantId, bookingId: id, unitId })
  await owner.execute(sql`insert into unit_nights (tenant_id, property_id, unit_id, night, booking_id)
    select ${tenantId}, ${propertyId}, ${unitId}, g::date, ${id}
    from generate_series(${checkIn}::date, ${checkOut}::date - 1, '1 day') g`)
  return reference
}

test('sets up a hotel with 8 rooms, a room type and prices', async () => {
  const created = await app.send('POST', '/api/properties', {
    token,
    body: { name: 'Hill View Inn', kind: 'hotel', city: 'Munnar', state: 'Kerala' },
  })
  expect(created.status).toBe(201)
  expect(created.body).toMatchObject({ slug: 'hill-view-inn', status: 'draft', holdMinutes: 30 })
  const { id } = created.body

  const unitIds: string[] = []
  for (let room = 101; room <= 108; room++) {
    const unit = await app.send('POST', `/api/properties/${id}/units`, {
      token,
      body: { name: String(room) },
    })
    expect(unit.status).toBe(201)
    unitIds.push(unit.body.id)
  }
  const listing = await app.send('POST', `/api/properties/${id}/listings`, {
    token,
    body: { name: 'Deluxe Room', unitIds },
  })
  expect(listing.status).toBe(201)
  expect(listing.body).toMatchObject({ unitCount: 8, allocationMode: 'any', rates: null })

  const rates = await app.send('PUT', `/api/listings/${listing.body.id}/rates`, {
    token,
    body: RATES,
  })
  expect(rates.status).toBe(200)
  expect(rates.body).toEqual(RATES)
  const read = await app.send('GET', `/api/properties/${id}`, { token })
  expect(read.body.units).toHaveLength(8)
  expect(read.body.listings[0]).toMatchObject({ unitCount: 8, rates: RATES })
  const audit = await app.db.owner.select().from(schema.auditLog)
  const ofProperty = audit.filter((row) => row.entityId === id)
  expect(ofProperty).toHaveLength(1)
  expect(ofProperty[0]).toMatchObject({ action: 'property.create', actorUserId: hotel.ownerId })
})

test('two properties with one name get different addresses', async () => {
  const body = { name: 'Same Name', kind: 'homestay' }
  const [one, two] = await Promise.all([
    app.send('POST', '/api/properties', { token, body }),
    app.send('POST', '/api/properties', { token, body }),
  ])
  expect([one.status, two.status]).toEqual([201, 201])
  expect(one.body.slug).not.toBe(two.body.slug)
  const taken = await app.send('POST', '/api/properties', {
    token,
    body: { ...body, slug: one.body.slug },
  })
  expect(taken.status).toBe(422)
  expect(taken.body.error.details).toEqual([{ field: 'slug', message: expect.any(String) }])
})

test('a name without Latin letters still gets an address', async () => {
  const { status, body } = await app.send('POST', '/api/properties', {
    token,
    body: { name: 'पहाड़ी घर', kind: 'homestay' },
  })
  expect(status).toBe(201)
  expect(body.slug).toMatch(/^[a-z0-9-]+$/)
})

test('another business sees nothing, not even that it exists', async () => {
  const stranger = await seedHotel(app, { units: 1 })
  const [unitId] = hotel.unitIds
  for (const [method, path, body] of [
    ['GET', `/api/properties/${hotel.propertyId}`],
    ['PATCH', `/api/properties/${hotel.propertyId}`, { name: 'Mine now' }],
    ['POST', `/api/properties/${hotel.propertyId}/units`, { name: '1' }],
    ['PATCH', `/api/units/${unitId}`, { name: '1' }],
    ['DELETE', `/api/units/${unitId}`],
    ['PATCH', `/api/units/${unitId}/housekeeping`, { status: 'dirty' }],
    ['PATCH', `/api/listings/${hotel.listingId}`, { name: '1' }],
    ['PUT', `/api/listings/${hotel.listingId}/rates`, RATES],
  ] as const) {
    const { status } = await app.send(method, path, { token: stranger.ownerToken, body })
    expect(status, `${method} ${path}`).toBe(404)
  }
})

test('a manager of one property does not see the others', async () => {
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const manager = await addMember(app, hotel, 'manager', [hotel.propertyId])
  expect(
    (await app.send('GET', `/api/properties/${second.propertyId}`, { token: manager })).status,
  ).toBe(404)
  const list = await app.send('GET', '/api/properties', { token: manager })
  expect(list.body.map((p: { id: string }) => p.id)).toEqual([hotel.propertyId])
  const create = await app.send('POST', '/api/properties', {
    token: manager,
    body: { name: 'New', kind: 'hotel' },
  })
  expect(create.status).toBe(403)
})

test('housekeeping changes room status and nothing else', async () => {
  const cleaner = await addMember(app, hotel, 'housekeeping')
  const [unitId] = hotel.unitIds
  const changed = await app.send('PATCH', `/api/units/${unitId}/housekeeping`, {
    token: cleaner,
    body: { status: 'dirty' },
  })
  expect(changed.body).toMatchObject({ id: unitId, housekeepingStatus: 'dirty' })
  const listing = await app.send('POST', `/api/properties/${hotel.propertyId}/listings`, {
    token: cleaner,
    body: { name: 'X', unitIds: [unitId] },
  })
  expect(listing.status).toBe(403)
  const rename = await app.send('PATCH', `/api/units/${unitId}`, {
    token: cleaner,
    body: { name: 'X' },
  })
  expect(rename.status).toBe(403)
})

test('a room type cannot use a room of another property', async () => {
  const second = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  for (const unitIds of [[second.unitIds[0]], [randomUUID()]]) {
    const { status, body } = await app.send(
      'POST',
      `/api/properties/${hotel.propertyId}/listings`,
      { token, body: { name: 'Mixed', unitIds } },
    )
    expect(status).toBe(422)
    expect(body.error.code).toBe('VALIDATION_FAILED')
  }
})

test('a room with a coming booking cannot be removed', async () => {
  const busy = await seedHotel(app, { units: 2 })
  const [taken, free] = busy.unitIds as [string, string]
  const reference = await book(busy, taken, '2027-01-04', '2027-01-06')
  const auth = { token: busy.ownerToken }
  for (const answer of [
    await app.send('DELETE', `/api/units/${taken}`, auth),
    await app.send('PATCH', `/api/units/${taken}`, { ...auth, body: { active: false } }),
    await app.send('PATCH', `/api/listings/${busy.listingId}`, {
      ...auth,
      body: { unitIds: [free] },
    }),
  ]) {
    expect(answer.status).toBe(409)
    expect(answer.body.error).toMatchObject({
      code: 'UNIT_IN_USE',
      details: { references: [reference] },
    })
  }
  const other = await app.send('DELETE', `/api/units/${free}`, auth)
  expect(other.body).toEqual({ deleted: true })
  // The stay is over, so the room can go, but its history stays.
  app.setNow(new Date('2027-01-06T06:00:00Z'))
  const later = await app.send('DELETE', `/api/units/${taken}`, auth)
  expect(later.body).toEqual({ deleted: false })
  app.setNow(new Date('2027-01-04T06:00:00Z'))
  const [unit] = await app.db.owner.select().from(schema.units).where(eq(schema.units.id, taken))
  expect(unit?.active).toBe(false)
})

test('removing a room from one room type looks only at bookings of that type', async () => {
  const busy = await seedHotel(app, { units: 2 })
  const [taken, free] = busy.unitIds as [string, string]
  const other = await seedListing(app, busy, 'Standard', 'any', busy.unitIds)
  await book(busy, taken, '2027-01-04', '2027-01-06')
  const { status, body } = await app.send('PATCH', `/api/listings/${other}`, {
    token: busy.ownerToken,
    body: { unitIds: [free] },
  })
  expect(status).toBe(200)
  expect(body.unitCount).toBe(1)
})

test('an owner cannot approve their own property or send unknown fields', async () => {
  const path = `/api/properties/${hotel.propertyId}`
  for (const body of [{ status: 'published' }, { tenantId: randomUUID() }, { slug: 'x' }, {}]) {
    expect((await app.send('PATCH', path, { token, body })).status, JSON.stringify(body)).toBe(422)
  }
  const changed = await app.send('PATCH', path, { token, body: { holdMinutes: 45 } })
  expect(changed.body).toMatchObject({ holdMinutes: 45, status: 'published' })
})

test('a deposit needs its percentage', async () => {
  const path = `/api/properties/${hotel.propertyId}`
  const missing = await app.send('PATCH', path, { token, body: { paymentMode: 'deposit' } })
  expect(missing.status).toBe(422)
  const full = { paymentMode: 'deposit', depositPercent: 30 }
  expect((await app.send('PATCH', path, { token, body: full })).body).toMatchObject(full)
})

test('date prices are set, replaced and removed', async () => {
  const put = (overrides: unknown) =>
    app.send('PUT', `/api/listings/${hotel.listingId}/rate-overrides`, {
      token,
      body: { overrides },
    })
  await put([
    { night: '2027-01-08', amountPaise: 400000 },
    { night: '2027-01-09', amountPaise: 410000 },
  ])
  const { status, body } = await put([
    { night: '2027-01-08', amountPaise: 420000 },
    { night: '2027-01-09', amountPaise: null },
  ])
  expect(status).toBe(200)
  expect(body).toEqual([{ night: '2027-01-08', amountPaise: 420000 }])
  for (const bad of [
    [{ night: '2027-02-30', amountPaise: 1 }],
    [{ night: '2027-01-08', amountPaise: 0.5 }],
    [
      { night: '2027-01-08', amountPaise: 100 },
      { night: '2027-01-08', amountPaise: 200 },
    ],
    [],
  ]) {
    expect((await put(bad)).status, JSON.stringify(bad)).toBe(422)
  }
})

test('prices that make no sense are refused', async () => {
  for (const wrong of [
    { maxAdults: 1 },
    { basePaise: 0 },
    { weekendDays: [7] },
    { minNights: 91 },
  ]) {
    const { status } = await app.send('PUT', `/api/listings/${hotel.listingId}/rates`, {
      token,
      body: { ...RATES, ...wrong },
    })
    expect(status, JSON.stringify(wrong)).toBe(422)
  }
})

test('a room name is used once per property', async () => {
  const again = await app.send('POST', `/api/properties/${hotel.propertyId}/units`, {
    token,
    body: { name: '101' },
  })
  expect(again.status).toBe(422)
  expect(again.body.error.details).toEqual([{ field: 'name', message: expect.any(String) }])
})
