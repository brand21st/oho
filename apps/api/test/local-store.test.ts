import { afterAll, beforeAll, expect, test } from 'vitest'
import { OBJECT_STORE, type ObjectStore } from '../src/photos/object-store.js'
import { startTestApp, type TestApp } from './helpers.js'
import { picture } from './pictures.js'

let app: TestApp
let store: ObjectStore
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  store = app.api.get(OBJECT_STORE)
})
afterAll(() => app?.close())

const KEY = 'uploads/tenant/photo'
const put = (url: string, payload: Buffer, type = 'image/jpeg') =>
  app.api.inject({
    method: 'PUT',
    url: url.replace(/^https?:\/\/[^/]+/, ''),
    payload,
    headers: { 'content-type': type, origin: 'http://localhost:3001' },
  })

test('a link accepts its file, also from another address', async () => {
  const body = await picture(30, 20)
  const { url, headers } = await store.signUpload(KEY, 'image/jpeg')
  expect(headers).toEqual({ 'content-type': 'image/jpeg' })
  const answer = await put(url, body)
  expect(answer.statusCode).toBe(200)
  expect(answer.headers['access-control-allow-origin']).toBe('*')
  expect((await store.read(KEY, 1e7))?.equals(body)).toBe(true)
  expect(await store.exists(KEY)).toBe(true)
  expect(await store.exists('uploads/tenant/none')).toBe(false)
  await expect(store.read(KEY, 10)).rejects.toMatchObject({ reason: 'too_large' })
  const asked = await app.api.inject({
    method: 'OPTIONS',
    url: url.replace(/^https?:\/\/[^/]+/, ''),
  })
  expect(asked.statusCode).toBe(204)
  expect(asked.headers['access-control-allow-methods']).toContain('PUT')
})

test('a link works only for its own file, type and 10 minutes', async () => {
  const { url } = await store.signUpload(KEY, 'image/jpeg')
  const body = await picture(3, 2)
  expect((await put(url.replace('tenant/photo', 'tenant/other'), body)).statusCode).toBe(403)
  expect((await put(url, body, 'image/png')).statusCode).toBe(403)
  const start = app.now()
  app.setNow(new Date(start.getTime() + 11 * 60_000))
  expect((await put(url, body)).statusCode).toBe(403)
  app.setNow(start)
})

test('a file over 15 MB is refused', async () => {
  const { url } = await store.signUpload(KEY, 'image/jpeg')
  expect((await put(url, Buffer.alloc(15_000_001))).statusCode).toBe(422)
})

test('only public photos can be read', async () => {
  const body = await picture(3, 2, { type: 'webp' })
  await store.publish('photos/p/one.webp', body, 'image/webp')
  await store.publish(KEY, body, 'image/webp')
  const read = (path: string) => app.api.inject({ method: 'GET', url: `/media/${path}` })
  const shown = await read('photos/p/one.webp')
  expect(shown.statusCode).toBe(200)
  expect(shown.headers['content-type']).toBe('image/webp')
  expect(shown.headers['cache-control']).toBe('public, max-age=31536000, immutable')
  expect(shown.rawPayload.equals(body)).toBe(true)
  for (const path of [
    KEY,
    'photos/p/none.webp',
    'photos/..%2Fuploads/tenant/photo',
    'photos/p/..%2F..%2Fx',
  ])
    expect((await read(path)).statusCode, path).toBe(404)
})
