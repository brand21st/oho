import type { StayPrice } from '@easybook/contracts'
import { getQueueToken } from '@nestjs/bullmq'
import type { INestApplicationContext } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { QueueEvents } from 'bullmq'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { queueConnection } from '../src/common/redis.js'
import { DAILY_REFRESH, enqueueRefresh, STAYS_QUEUE } from '../src/stays/stays.queue.js'
import { createWorker } from '../src/worker-app.js'
import { NOW, startTestApp, type TestApp } from './helpers.js'

let app: TestApp
let worker: INestApplicationContext
let queue: Queue
let events: QueueEvents

const start = () => createWorker(app.config, { clock: { now: () => NOW }, logger: false })
const price = async () =>
  ((await app.get('/api/public/stays/prices?where=blue%20house')).body as StayPrice[])[0]?.fromPaise

beforeAll(async () => {
  app = await startTestApp()
  worker = await start()
  queue = worker.get<Queue>(getQueueToken(STAYS_QUEUE))
  events = new QueueEvents(STAYS_QUEUE, {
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

test('a refresh updates prices and drops cached results', async () => {
  // The refresh the worker queues at start must not be the one this test sees.
  await expect
    .poll(() =>
      queue
        .getJobCounts('active', 'waiting', 'prioritized', 'delayed')
        .then((c) => (c.active ?? 0) + (c.waiting ?? 0)),
    )
    .toBe(0)
  expect(await price()).toBe(150_000)
  await app.db.owner.execute(sql`update rate_plans set base_paise = 90000 where listing_id in
    (select l.id from listings l join properties p on p.id = l.property_id where p.slug = 'the-blue-house-wayanad')`)
  expect(await price(), 'cached').toBe(150_000)
  const job = await enqueueRefresh(queue)
  await job.waitUntilFinished(events, 10_000)
  expect(await price()).toBe(90_000)
})

test('two refreshes at once are safe', async () => {
  await Promise.all([
    app.db.app.execute(sql`select refresh_stay_index('2027-01-04')`),
    app.db.app.execute(sql`select refresh_stay_index('2027-01-04')`),
  ])
  const rows = await app.db.owner.execute<{ n: number }>(
    sql`select count(*)::int n from stay_index`,
  )
  expect(rows[0]?.n).toBe(24)
})

test('restarting the worker keeps one daily schedule in India time', async () => {
  const second = await start()
  await second.close()
  const schedules = await queue.getJobSchedulers()
  expect(schedules).toHaveLength(1)
  expect(schedules[0]).toMatchObject({
    key: DAILY_REFRESH,
    pattern: '5 0 * * *',
    tz: 'Asia/Kolkata',
  })
})
