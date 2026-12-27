import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { hold, stay } from './booking-helpers.js'
import { startTestApp, type TestApp } from './helpers.js'
import { seedHotel, type TestHotel } from './hotel.js'

const lines: string[] = []
const write = (...parts: unknown[]) => {
  lines.push(
    parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '),
  )
}
const logger = { log: write, error: write, warn: write, debug: write, verbose: write, fatal: write }

let app: TestApp
let hotel: TestHotel
beforeAll(async () => {
  app = await startTestApp({ demo: false, logger })
  hotel = await seedHotel(app, { units: 1 })
})
afterAll(() => app?.close())

const book = (ip: string, body: unknown = {}) =>
  app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, {
    ip,
    body,
    headers: { 'idempotency-key': randomUUID() },
  })

test('one address can try to book 10 times a minute', async () => {
  for (let attempt = 1; attempt <= 10; attempt++) {
    expect((await book('198.51.100.1')).status).toBe(422)
  }
  const { status, body, headers } = await book('198.51.100.1')
  expect(status).toBe(429)
  expect(body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } })
  expect(Number(headers['retry-after'])).toBeGreaterThan(0)
  expect((await book('198.51.100.2')).status).toBe(422)
})

test('one address can look for free rooms 120 times a minute', async () => {
  const look = () =>
    app.send(
      'GET',
      `/api/public/properties/${hotel.slug}/availability?checkIn=2027-01-07&checkOut=2027-01-08&adults=2`,
      { ip: '198.51.100.3' },
    )
  for (let round = 0; round < 12; round++) {
    const answers = await Promise.all(Array.from({ length: 10 }, look))
    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(200))
  }
  expect((await look()).status).toBe(429)
})

test('an unexpected error tells the visitor and the log nothing private', async () => {
  // Postgres repeats the whole row, with the phone number, when a rule like this one fails.
  await app.db.owner.execute(
    sql`alter table guests add constraint no_crash check (name <> 'Crash')`,
  )
  const guest = { name: 'Crash', phone: '+919811122233' }
  const { status, text, body } = await book('198.51.100.4', {
    ...stay(hotel.listingId, '2027-01-07', '2027-01-08'),
    guest,
  })
  expect(status).toBe(500)
  expect(body).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong' } })
  expect(text).not.toMatch(/insert|select|constraint|98111/i)
  const log = lines.join('\n')
  expect(log).toContain('no_crash')
  expect(log).not.toMatch(/98111|Crash\b/)
})

test('the log never holds phone numbers, booking links or logins', async () => {
  const input = stay(hotel.listingId, '2027-02-07', '2027-02-08')
  const made = await hold(app, hotel, input)
  await app.send('GET', `/api/public/bookings/${made.accessToken}`)
  await app.send('GET', `/api/public/bookings/${made.accessToken}/nothing-here`)
  await app.send('POST', `/api/bookings/${made.bookingId}/approve`, { token: hotel.ownerToken })
  const { HoldService } = await import('../src/bookings/hold.service.js')
  const spy = vi
    .spyOn(app.api.get(HoldService), 'byToken')
    .mockRejectedValueOnce(new Error('Unexpected'))
  expect((await app.send('GET', `/api/public/bookings/${made.accessToken}`)).status).toBe(500)
  spy.mockRestore()
  const log = lines.join('\n')
  expect(log).toContain('Unexpected')
  for (const secret of [input.guest.phone, made.accessToken, hotel.ownerToken, 'Bearer']) {
    expect(log).not.toContain(secret)
  }
})

test('guests can still book when Redis is down', async () => {
  const offline = await startTestApp({ demo: false, redisUrl: 'redis://127.0.0.1:1/5' })
  try {
    const small = await seedHotel(offline, { units: 1 })
    const site = `/api/public/properties/${small.slug}`
    const started = performance.now()
    const made = await offline.send('POST', `${site}/bookings`, {
      body: stay(small.listingId, '2027-01-07', '2027-01-08'),
      headers: { 'idempotency-key': randomUUID() },
    })
    expect(made.status).toBe(201)
    const live = await offline.send('GET', `${site}/events`)
    expect(live.body.error.code).toBe('INTERNAL')
    expect(performance.now() - started).toBeLessThan(3000)
  } finally {
    await offline.close()
  }
})

test('visitors behind Cloudflare are counted one by one', async () => {
  const from = (chain: string) =>
    app.send('POST', `/api/public/properties/${hotel.slug}/bookings`, {
      body: {},
      headers: { 'x-forwarded-for': chain, 'idempotency-key': randomUUID() },
    })
  for (let guest = 1; guest <= 11; guest++) {
    expect((await from(`192.0.2.${guest}, 172.68.10.5`)).status).toBe(422)
  }
  // An address that a visitor makes up does not give them more tries.
  for (let attempt = 1; attempt <= 10; attempt++) {
    await from(`203.0.113.${attempt}, 192.0.2.99, 172.68.10.5`)
  }
  expect((await from('203.0.113.11, 192.0.2.99, 172.68.10.5')).status).toBe(429)
})
