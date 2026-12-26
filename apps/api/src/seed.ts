import { assertSafeToSeed, createDb, LOCAL_DB, seedDemo } from '@easybook/db'
import { Queue, QueueEvents } from 'bullmq'
import { readConfig } from './common/config.js'
import { queueConnection } from './common/redis.js'
import { enqueueRefresh, STAYS_QUEUE } from './stays/stays.queue.js'

/** Adds demo stays to the local database, then has the worker calculate their prices. */
const ownerUrl = process.env.DATABASE_OWNER_URL || LOCAL_DB.ownerUrl
assertSafeToSeed(ownerUrl, process.env)

const db = createDb(ownerUrl, { max: 1 })
try {
  console.log(`Added ${await seedDemo(db)} demo stays.`)
} catch (error) {
  const reason = (error as { cause?: { code?: string } }).cause?.code
  if (reason !== 'ECONNREFUSED') throw error
  console.error('The local database is not running. Start it with "pnpm dev" first.')
  process.exit(1)
} finally {
  await db.$client.end()
}

const config = readConfig()
const options = { connection: queueConnection(config.redisUrl), prefix: config.redisPrefix }
const queue = new Queue(STAYS_QUEUE, options)
const events = new QueueEvents(STAYS_QUEUE, options)
try {
  await events.waitUntilReady()
  const job = await enqueueRefresh(queue)
  await job.waitUntilFinished(events, 15_000)
  console.log('Prices are ready. Reload the website.')
} catch {
  console.error(
    'The stays are saved, but the worker has not priced them yet. Is "pnpm dev" running?',
  )
  process.exitCode = 1
} finally {
  await Promise.all([events.close(), queue.close()])
}
