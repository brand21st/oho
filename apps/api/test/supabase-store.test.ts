import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { systemClock } from '../src/common/clock.js'
import { createObjectStore, type ObjectStore } from '../src/photos/object-store.js'

const SECRET = 'sb_secret_only-for-this-test'
const OLD_KEY = 'eyJhbGciOiJIUzI1NiJ9.e30.x'

interface Call {
  method: string
  path: string
  headers: IncomingMessage['headers']
  body: string
}
let server: Server
let url: string
let folder: string
let calls: Call[] = []
let broken = false
const files = new Map<string, Buffer>()

/** Answers like Supabase Storage, which says 400 for a missing file and puts 404 in the body. */
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'easybook-store-'))
  server = createServer(async (request, answer) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const { method = '', headers } = request
    const path = (request.url ?? '').replace('/storage/v1/object/', '')
    calls.push({ method, path, headers, body: body.toString() })
    const json = (status: number, value: unknown) =>
      answer.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (broken) return json(500, { statusCode: '500', code: 'InternalError' })
    if (path.startsWith('upload/sign/')) {
      return json(200, { url: `/object/${path}?token=one-time`, token: 'one-time' })
    }
    if (method === 'POST') {
      files.set(path, body)
      return json(200, { Key: path })
    }
    if (method === 'DELETE') {
      for (const name of JSON.parse(body.toString()).prefixes) files.delete(`${path}/${name}`)
      return json(200, [])
    }
    const file = files.get(path.replace('info/', ''))
    if (!file) return json(400, { statusCode: '404', error: 'not_found', code: 'NoSuchKey' })
    if (path.startsWith('info/')) return json(200, { size: file.length })
    answer.writeHead(200, { 'content-length': file.length }).end(file)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  server?.close()
  await rm(folder, { recursive: true, force: true })
})
beforeEach(() => {
  calls = []
  broken = false
})

const supabase = (serviceKey = SECRET) =>
  createObjectStore({ kind: 'supabase', url, serviceKey }, systemClock)
const local = () => createObjectStore({ kind: 'local', folder, secret: 's', url }, systemClock)

describe.each<[string, () => ObjectStore]>([
  ['local', local],
  ['supabase', supabase],
])('every store: %s', (_, make) => {
  test('keeps, gives back and removes files', async () => {
    const store = make()
    const body = Buffer.from([1, 2, 3, 255])
    await store.publish('photos/hotel/one.webp', body, 'image/webp')
    expect(await store.exists('photos/hotel/one.webp')).toBe(true)
    expect((await store.read('photos/hotel/one.webp', 10))?.equals(body)).toBe(true)
    await expect(store.read('photos/hotel/one.webp', 3)).rejects.toMatchObject({
      reason: 'too_large',
    })
    await store.remove(['photos/hotel/one.webp', 'uploads/tenant/none'])
    expect(await store.exists('photos/hotel/one.webp')).toBe(false)
    expect(await store.read('photos/hotel/one.webp', 10)).toBeNull()
  })
})

test('uploads are signed for the private bucket and can be sent again', async () => {
  const ticket = await supabase().signUpload('uploads/tenant/photo', 'image/png')
  expect(ticket).toEqual({
    url: `${url}/storage/v1/object/upload/sign/uploads/tenant/photo?token=one-time`,
    headers: { 'content-type': 'image/png' },
  })
  expect(calls[0]).toMatchObject({ method: 'POST', path: 'upload/sign/uploads/tenant/photo' })
  expect(calls[0]?.headers['x-upsert']).toBe('true')
})

test('finished photos go to the public bucket and are cached for a year', async () => {
  await supabase().publish('photos/hotel/two.webp', Buffer.from('x'), 'image/webp')
  expect(calls[0]).toMatchObject({ method: 'POST', path: 'photos/hotel/two.webp' })
  expect(calls[0]?.headers).toMatchObject({
    'content-type': 'image/webp',
    'cache-control': 'max-age=31536000',
    'x-upsert': 'true',
  })
})

test('removes from each bucket with its own call', async () => {
  await supabase().remove(['uploads/t/a', 'photos/p/b.webp', 'uploads/t/c'])
  expect(calls.map(({ method, path, body }) => [method, path, JSON.parse(body)])).toEqual([
    ['DELETE', 'uploads', { prefixes: ['t/a', 't/c'] }],
    ['DELETE', 'photos', { prefixes: ['p/b.webp'] }],
  ])
})

test('the secret key travels in one header, and an old key as Supabase still expects', async () => {
  await supabase().exists('uploads/t/a')
  expect(calls[0]?.headers).toMatchObject({ apikey: SECRET })
  expect(calls[0]?.headers.authorization).toBeUndefined()
  await supabase(OLD_KEY).exists('uploads/t/a')
  expect(calls[1]?.headers).toMatchObject({ apikey: OLD_KEY, authorization: `Bearer ${OLD_KEY}` })
})

test('an outage is an error, never "no such file", and does not show the key', async () => {
  broken = true
  const store = supabase()
  const attempts = [
    store.exists('uploads/t/a'),
    store.read('uploads/t/a', 10),
    store.publish('photos/p/a.webp', Buffer.from('x'), 'image/webp'),
    store.remove(['uploads/t/a']),
    store.signUpload('uploads/t/a', 'image/png'),
  ]
  for (const result of await Promise.allSettled(attempts)) {
    expect(result.status).toBe('rejected')
    const { reason } = result as PromiseRejectedResult
    expect(reason.message).toContain('500')
    expect(String(reason.stack)).not.toContain(SECRET)
  }
})
