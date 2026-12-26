import { randomUUID } from 'node:crypto'
import { seedDemo } from '@easybook/db'
import { createTestDb, type TestDb } from '@easybook/db/testing'
import { indiaToday } from '@easybook/domain'
import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import { sql } from 'drizzle-orm'
import { Redis } from 'ioredis'
import { createApi } from '../src/app.js'
import type { ApiConfig } from '../src/common/config.js'

const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/5'
export const NOW = new Date('2027-01-04T06:00:00Z')

export interface TestApp {
  api: NestFastifyApplication
  db: TestDb
  config: ApiConfig
  // biome-ignore lint/suspicious/noExplicitAny: tests check the shape of each answer
  get(path: string): Promise<{ status: number; body: any; headers: Record<string, unknown> }>
  close(): Promise<void>
}

/** An API with demo stays. Each test app has its own database and Redis prefix. */
export async function startTestApp(
  options: { redisUrl?: string; now?: Date } = {},
): Promise<TestApp> {
  const now = options.now ?? NOW
  const today = indiaToday(now)
  const db = await createTestDb()
  await seedDemo(db.owner, today)
  await db.app.execute(sql`select refresh_stay_index(${today})`)
  const config: ApiConfig = {
    databaseUrl: db.appUrl,
    redisUrl: options.redisUrl ?? REDIS_URL,
    redisPrefix: `easybook-test-${randomUUID()}`,
    port: 0,
    host: '127.0.0.1',
  }
  const api = await createApi(config, { clock: { now: () => now }, logger: false })
  await api.init()
  await api.getHttpAdapter().getInstance().ready()
  return {
    api,
    db,
    config,
    async get(path) {
      const response = await api.inject({ method: 'GET', url: path })
      return { status: response.statusCode, body: response.json(), headers: response.headers }
    },
    async close() {
      await api.close()
      await db.close()
      if (!options.redisUrl) await deleteKeys(config.redisPrefix)
    },
  }
}

/** Removes only the keys this test made. */
async function deleteKeys(prefix: string) {
  const redis = new Redis(REDIS_URL)
  for await (const keys of redis.scanStream({ match: `${prefix}:*`, count: 500 })) {
    if (keys.length > 0) await redis.del(...keys)
  }
  await redis.quit()
}
