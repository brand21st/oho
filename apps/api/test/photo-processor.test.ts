import { randomUUID } from 'node:crypto'
import { schema } from '@easybook/db'
import { getQueueToken } from '@nestjs/bullmq'
import type { INestApplicationContext } from '@nestjs/common'
import { type Queue, QueueEvents } from 'bullmq'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { queueConnection } from '../src/common/redis.js'
import { OBJECT_STORE, type ObjectStore } from '../src/photos/object-store.js'
import { enqueuePhoto, enqueueRemoval, PHOTOS_QUEUE, sweepNow } from '../src/photos/photos.queue.js'
import { StaysCache } from '../src/stays/stays.cache.js'
import { createWorker } from '../src/worker-app.js'
import { startTestApp, type TestApp } from './helpers.js'
import { seedHotel, type TestHotel } from './hotel.js'
import { picture } from './pictures.js'

let app: TestApp
let hotel: TestHotel
let worker: INestApplicationContext
let store: ObjectStore
let queue: Queue
let events: QueueEvents
let position = 0

beforeAll(async () => {
  app = await startTestApp({ demo: false })
  hotel = await seedHotel(app, { units: 1 })
  worker = await createWorker(app.config, { ...app.options, photoRetryMs: 1 })
  store = worker.get(OBJECT_STORE)
  queue = worker.get(getQueueToken(PHOTOS_QUEUE))
  events = new QueueEvents(PHOTOS_QUEUE, {
    connection: queueConnection(app.config.redisUrl),
    prefix: app.config.redisPrefix,
  })
  await events.waitUntilReady()
})
afterAll(async () => {
  await events?.close()
  await worker?.close()
  await app?.close()
})

const { propertyPhotos } = schema

async function uploaded(
  body: Buffer | null,
  values: { status?: 'uploading'; updatedAt?: Date } = {},
) {
  const id = randomUUID()
  const uploadKey = `uploads/${hotel.tenantId}/${id}`
  if (body) await store.publish(uploadKey, body, 'image/jpeg')
  await app.db.owner.insert(propertyPhotos).values({
    id,
    tenantId: hotel.tenantId,
    propertyId: hotel.propertyId,
    alt: '',
    position: position++,
    status: 'processing',
    uploadKey,
    ...values,
  })
  return { id, uploadKey }
}
const row = async (id: string) =>
  (await app.db.owner.select().from(propertyPhotos).where(eq(propertyPhotos.id, id)))[0]
const prepare = async (id: string) => {
  const job = await enqueuePhoto(queue, id, hotel.tenantId)
  await job.waitUntilFinished(events, 10_000)
}
const publicKey = (path?: string | null) => String(path).replace('/media/', '')

test('an upload becomes one public photo, and doing it twice changes nothing', async () => {
  const clear = vi.spyOn(worker.get(StaysCache), 'clear')
  const { id, uploadKey } = await uploaded(await picture(3000, 2000))
  await prepare(id)
  const photo = await row(id)
  expect(photo).toMatchObject({ status: 'ready', width: 2400, height: 1600, uploadKey: null })
  expect(photo?.path).toMatch(
    new RegExp(`^/media/photos/${hotel.propertyId}/${id}-[0-9a-f]{16}\\.webp$`),
  )
  expect(await store.read(publicKey(photo?.path), 1e7)).not.toBeNull()
  expect(await store.read(uploadKey, 1e7), 'the original is gone').toBeNull()
  expect(clear).toHaveBeenCalled()
  await prepare(id)
  expect(await row(id)).toEqual(photo)
})

test('a file that is no photo fails and is removed', async () => {
  const { id, uploadKey } = await uploaded(Buffer.from('hello'))
  await prepare(id)
  expect(await row(id)).toMatchObject({ status: 'failed', failure: 'unreadable', path: null })
  expect(await store.read(uploadKey, 1e7)).toBeNull()
})

test('a storage problem is tried 5 times before the photo fails', async () => {
  const { id } = await uploaded(await picture(30, 20))
  const read = vi.spyOn(store, 'read').mockRejectedValue(new Error('storage is down'))
  await expect(prepare(id)).rejects.toThrow('storage is down')
  expect(read).toHaveBeenCalledTimes(5)
  read.mockRestore()
  await expect.poll(async () => (await row(id))?.status).toBe('failed')
})

test('a photo deleted while it is prepared stays deleted, with no file left', async () => {
  const { id } = await uploaded(await picture(30, 20))
  const publish = store.publish.bind(store)
  let key = ''
  const spy = vi.spyOn(store, 'publish').mockImplementation(async (...args) => {
    key = args[0]
    await publish(...args)
    await app.db.owner.delete(propertyPhotos).where(eq(propertyPhotos.id, id))
  })
  await prepare(id)
  spy.mockRestore()
  expect(key).toContain(id)
  expect(await row(id)).toBeUndefined()
  expect(await store.read(key, 1e7)).toBeNull()
})

test('files can be removed later, and missing ones are fine', async () => {
  const { uploadKey } = await uploaded(await picture(30, 20))
  const job = await enqueueRemoval(queue, [uploadKey, 'photos/none/none.webp'])
  await job.waitUntilFinished(events, 10_000)
  expect(await store.read(uploadKey, 1e7)).toBeNull()
})

test('a photo whose job was lost is prepared after an hour', async () => {
  const minutesAgo = (minutes: number) => new Date(app.now().getTime() - minutes * 60_000)
  const lost = await uploaded(await picture(30, 20), { updatedAt: minutesAgo(61) })
  const recent = await uploaded(await picture(30, 20), { updatedAt: minutesAgo(30) })
  await (await sweepNow(queue)).waitUntilFinished(events, 10_000)
  await expect.poll(async () => (await row(lost.id))?.status, { timeout: 5000 }).toBe('ready')
  expect((await row(recent.id))?.status).toBe('processing')
})

test('the hourly clean-up clears uploads left for a day', async () => {
  const hoursAgo = (hours: number) => new Date(app.now().getTime() - hours * 3_600_000)
  const old = await uploaded(await picture(30, 20), {
    status: 'uploading',
    updatedAt: hoursAgo(25),
  })
  const recent = await uploaded(null, { status: 'uploading', updatedAt: hoursAgo(23) })
  await (await sweepNow(queue)).waitUntilFinished(events, 10_000)
  expect(await row(old.id)).toBeUndefined()
  expect(await row(recent.id)).toBeDefined()
  expect(await store.read(old.uploadKey, 1e7)).toBeNull()
  expect((await queue.getJobSchedulers()).map(({ pattern, tz }) => [pattern, tz])).toEqual([
    ['20 * * * *', 'Asia/Kolkata'],
  ])
})
