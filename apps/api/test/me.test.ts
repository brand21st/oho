import { randomUUID } from 'node:crypto'
import type { Me } from '@easybook/contracts/console'
import { schema } from '@easybook/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { signToken, startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel } from './hotel.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false })
})
afterAll(() => app?.close())

const me = async (token: string): Promise<Me> => (await app.send('GET', '/api/me', { token })).body
const step = async (token: string) => (await me(token)).businesses[0]?.nextStep
const CONTACT = { address: '4 Lake Road', pinCode: '685612', phoneE164: '+919876543210' }

test('a new person has an email and no business', async () => {
  const token = await signToken(randomUUID(), { claims: { email: ' Asha@Example.com' } })
  expect(await me(token)).toEqual({
    email: 'asha@example.com',
    name: null,
    phone: null,
    businesses: [],
  })
  expect((await app.send('GET', '/api/me')).status).toBe(401)
})

test('the email people can edit themselves is never used', async () => {
  const claims = { email: 'real@x.in', user_metadata: { email: 'fake@x.in' } }
  expect((await me(await signToken(randomUUID(), { claims }))).email).toBe('real@x.in')
  const without = await signToken(randomUUID(), { claims: { user_metadata: claims.user_metadata } })
  expect((await me(without)).email).toBeNull()
})

test('says what is still missing, one step at a time', async () => {
  const token = await signToken(randomUUID(), { claims: { email: 'o@x.in' } })
  const send = async (method: 'POST' | 'PATCH' | 'PUT', path: string, body: unknown) => {
    const answer = await app.send(method, `/api/${path}`, { token, body })
    expect(answer.status, answer.text).toBeLessThan(300)
    return answer.body
  }
  await send('POST', 'tenants', { name: 'Lake Stays' })
  expect(await step(token)).toBe('contact')
  const noPhone = await app.send('PATCH', '/api/me', { token, body: { name: 'Asha' } })
  expect([noPhone.status, noPhone.body.error.details[0].field]).toEqual([422, 'phone'])
  const saved = await send('PATCH', 'me', { name: 'Asha', phone: '98765 43210' })
  expect(saved).toMatchObject({ name: 'Asha', phone: '+919876543210', email: 'o@x.in' })
  expect((await send('PATCH', 'me', { name: 'Asha R' })).phone).toBe('+919876543210')
  expect(await step(token)).toBe('property')
  const { id } = await send('POST', 'properties', { name: 'Lake View', kind: 'hotel' })
  expect(await step(token)).toBe('property_contact')
  const property = await send('PATCH', `properties/${id}`, CONTACT)
  expect(property).toMatchObject({ ...CONTACT, phoneE164: '+919876543210' })
  expect(await step(token)).toBe('rooms')
  const made = await send('POST', `properties/${id}/room-types`, {
    roomTypes: [
      { name: 'Deluxe', roomNames: ['1'] },
      { name: 'Suite', roomNames: ['2'] },
    ],
  })
  expect(await step(token)).toBe('prices')
  const rates = {
    basePaise: 1000,
    weekendPaise: null,
    includedAdults: 2,
    maxAdults: 2,
    maxChildren: 0,
  }
  await send('PUT', `listings/${made.listings[0].id}/rates`, rates)
  expect(await step(token), 'one priced room type is enough').toBeNull()
  for (const { id: listing } of made.listings) {
    await send('PATCH', `listings/${listing}`, { active: false })
  }
  expect(await step(token), 'closed for a season is not unfinished').toBeNull()
  await send('POST', 'properties', { name: 'Second', kind: 'hotel' })
  expect(await step(token), 'a second hotel does not close the first').toBeNull()
  expect((await me(token)).businesses[0]?.properties.map((p) => p.name)).toEqual([
    'Lake View',
    'Second',
  ])
})

test('a hotel from before is asked for its address and phone only', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  await app.send('PATCH', '/api/me', {
    token: hotel.ownerToken,
    body: { name: 'O', phone: '9876543210' },
  })
  expect(await step(hotel.ownerToken)).toBe('property_contact')
  await app.db.owner
    .update(schema.properties)
    .set(CONTACT)
    .where(eq(schema.properties.id, hotel.propertyId))
  expect(await step(hotel.ownerToken)).toBeNull()
})

test('staff are never sent to setup, and see only their properties', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  for (const role of ['manager', 'front_desk', 'housekeeping'] as const) {
    const token = await addMember(app, hotel, role, [hotel.propertyId])
    const [business] = (await me(token)).businesses
    expect(business).toMatchObject({ role, nextStep: null })
    expect(business?.properties.map((p) => p.id)).toEqual([hotel.propertyId])
  }
})

test('someone in two businesses has one name in both, and colleagues keep theirs', async () => {
  const [one, two] = [await seedHotel(app, { units: 1 }), await seedHotel(app, { units: 1 })]
  const userId = randomUUID()
  await app.db.owner.insert(schema.members).values(
    [one, two].map(({ tenantId }) => ({
      tenantId,
      userId,
      role: 'manager' as const,
      allProperties: true,
    })),
  )
  const token = await signToken(userId, { claims: { email: 'm@x.in' } })
  const answer = await app.send('PATCH', '/api/me', { token, body: { name: 'Manu' } })
  expect(answer.body.businesses).toHaveLength(2)
  const names = await app.db.owner
    .select({ userId: schema.members.userId, name: schema.members.name })
    .from(schema.members)
    .where(eq(schema.members.tenantId, two.tenantId))
  expect(names).toContainEqual({ userId, name: 'Manu' })
  expect(names).toContainEqual({ userId: two.ownerId, name: null })
})
