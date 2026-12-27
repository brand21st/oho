import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { NOW, signToken, startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel, type TestHotel } from './hotel.js'

let app: TestApp
let hotel: TestHotel
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  hotel = await seedHotel(app, { units: 1 })
})
afterAll(() => app?.close())

const properties = (token?: string, headers?: Record<string, string>) =>
  app.send('GET', '/api/properties', { token, headers })

test('a valid login works', async () => {
  const { status, body } = await properties(hotel.ownerToken)
  expect(status).toBe(200)
  expect(body.map((p: { id: string }) => p.id)).toEqual([hotel.propertyId])
})

test.each([
  ['no token', () => undefined],
  ['nonsense', () => 'abc'],
  ['expired', () => signToken(hotel.ownerId, { expiresAt: new Date(NOW.getTime() - 60_000) })],
  ['another issuer', () => signToken(hotel.ownerId, { issuer: 'https://evil.test' })],
  ['another audience', () => signToken(hotel.ownerId, { audience: 'anon' })],
  ['an unknown key', () => signToken(hotel.ownerId, { stranger: true })],
  ['a connected app', () => signToken(hotel.ownerId, { claims: { client_id: 'chat-app' } })],
  ['an anonymous visitor', () => signToken(hotel.ownerId, { claims: { is_anonymous: true } })],
  ['no person', () => signToken('service')],
])('refuses a login with %s', async (_name, token) => {
  const { status, body } = await properties(await token())
  expect(status).toBe(401)
  expect(body.error.code).toBe('UNAUTHENTICATED')
})

test('a new person starts a business and owns it', async () => {
  const token = await signToken(randomUUID())
  expect((await properties(token)).status).toBe(403)
  const created = await app.send('POST', '/api/tenants', { token, body: { name: ' My Stays ' } })
  expect(created.status).toBe(201)
  expect(created.body).toEqual({ id: expect.any(String), name: 'My Stays' })
  expect((await properties(token)).body).toEqual([])
})

test('tapping twice on sign-up makes one business', async () => {
  const token = await signToken(randomUUID())
  const answers = await Promise.all(
    Array.from({ length: 5 }, () =>
      app.send('POST', '/api/tenants', { token, body: { name: 'Twice' } }),
    ),
  )
  expect(new Set(answers.map((a) => a.body.id)).size).toBe(1)
})

test('someone in two businesses says which one they mean', async () => {
  const other = await seedHotel(app, { units: 1 })
  const userId = randomUUID()
  const token = await signToken(userId)
  for (const { tenantId } of [hotel, other]) {
    await app.db.owner.execute(
      `insert into members (tenant_id, user_id, role, all_properties) values ('${tenantId}', '${userId}', 'manager', true)`,
    )
  }
  expect((await properties(token)).status).toBe(422)
  const chosen = await properties(token, { 'x-tenant-id': other.tenantId })
  expect(chosen.body.map((p: { id: string }) => p.id)).toEqual([other.propertyId])
  expect((await properties(token, { 'x-tenant-id': randomUUID() })).status).toBe(403)
  expect((await properties(hotel.ownerToken, { 'x-tenant-id': other.tenantId })).status).toBe(403)
})

test('private answers are never stored by browsers or proxies', async () => {
  expect((await properties(hotel.ownerToken)).headers['cache-control']).toBe('no-store')
  expect(await addMember(app, hotel, 'front_desk')).toEqual(expect.any(String))
})
