import { setTimeout } from 'node:timers/promises'
import { assertSafeToSeed, createDb, LOCAL_DB, seedDemo } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { Queue, QueueEvents } from 'bullmq'
import { readConfig } from './common/config.js'
import { queueConnection } from './common/redis.js'
import { enqueueRefresh, STAYS_QUEUE } from './stays/stays.queue.js'

/** Adds demo stays to the local database, then has the worker calculate their prices. */
const ownerUrl = process.env.DATABASE_OWNER_URL || LOCAL_DB.ownerUrl
assertSafeToSeed(ownerUrl, process.env)

const db = createDb(ownerUrl, { max: 1 })
try {
  console.log(`Added ${await seedDemo(db, indiaToday(new Date()))} demo stays.`)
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
// Without a listener each failed connection attempt is printed. The time limit below reports it.
queue.on('error', () => {})
events.on('error', () => {})

async function refreshPrices() {
  await events.waitUntilReady()
  const job = await enqueueRefresh(queue)
  await job.waitUntilFinished(events)
}
const done = await Promise.race([
  refreshPrices().then(
    () => true,
    () => false,
  ),
  setTimeout(15_000, false),
])
if (!done) {
  console.error('The stays are saved, but not priced yet. Are "pnpm dev" and Redis running?')
  process.exit(1) // closing would wait for a connection that may never come
}
console.log('Prices are ready. Reload the website.')
await Promise.all([events.close(), queue.close()])
process.exit()
