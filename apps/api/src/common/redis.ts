import type { ConnectionOptions } from 'bullmq'
import { Redis } from 'ioredis'

/** Connection details for BullMQ, which opens and closes its own connections. */
export function queueConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl)
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: Number(url.pathname.slice(1) || 0),
    username: decodeURIComponent(url.username) || undefined,
    password: decodeURIComponent(url.password) || undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  }
}

/** A cache connection that fails at once when Redis is down, so requests never wait for it. */
export async function createCacheRedis(redisUrl: string, prefix: string): Promise<Redis> {
  const redis = new Redis(redisUrl, {
    keyPrefix: `${prefix}:`,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 500,
    retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
  })
  redis.on('error', () => {}) // reported by /api/health; ioredis keeps reconnecting
  await firstConnection(redis)
  return redis
}

/** Waits until Redis is ready or clearly is not, for at most one second. */
function firstConnection(redis: Redis): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      redis.off('ready', done).off('error', done)
      resolve()
    }
    const timer = setTimeout(done, 1000)
    redis.once('ready', done).once('error', done)
  })
}
