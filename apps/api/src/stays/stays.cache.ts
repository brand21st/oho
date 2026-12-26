import { randomUUID } from 'node:crypto'
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common'
import type { Redis } from 'ioredis'
import { CACHE_REDIS } from '../common/tokens.js'

const RESULT_SECONDS = 5 * 60
const VERSION_SECONDS = 24 * 60 * 60 // must outlive every result saved under it

/** Search results in Redis. Every failure is treated as "not cached". */
@Injectable()
export class StaysCache implements OnApplicationShutdown {
  constructor(@Inject(CACHE_REDIS) private readonly redis: Redis) {}

  async getOrLoad<T>(name: string, load: () => Promise<T>): Promise<T> {
    // The version is read before loading, so a slow load that started before a refresh is saved
    // under the old version and never served after it.
    const version = await this.redis.get('stays:version').catch(() => undefined)
    if (version === undefined) return load()
    const key = `stays:${version ?? 'first'}:${name}`
    const saved = await this.redis.get(key).catch(() => null)
    if (saved) return JSON.parse(saved) as T
    const value = await load()
    await this.redis.set(key, JSON.stringify(value), 'EX', RESULT_SECONDS).catch(() => {})
    return value
  }

  /** True once a day for each name. False when Redis is down, so nothing is counted twice. */
  async isFirst(name: string): Promise<boolean> {
    const saved = await this.redis.set(name, 1, 'EX', VERSION_SECONDS, 'NX').catch(() => null)
    return saved === 'OK'
  }

  /** Makes every saved result unreachable. The old keys then expire by themselves. */
  async clear(): Promise<void> {
    await this.redis.set('stays:version', randomUUID(), 'EX', VERSION_SECONDS)
  }

  onApplicationShutdown() {
    this.redis.disconnect()
  }
}
