import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { seedDemo } from '@easybook/db'
import { createTestDb, type TestDb } from '@easybook/db/testing'
import { indiaToday } from '@easybook/domain'
import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import { sql } from 'drizzle-orm'
import { Redis } from 'ioredis'
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload, SignJWT } from 'jose'
import { createApi } from '../src/app.js'
import type { ApiConfig } from '../src/common/config.js'
import type { AppOptions } from '../src/core.module.js'

const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/5'
export const NOW = new Date('2027-01-04T06:00:00Z')

export interface TestApp {
  api: NestFastifyApplication
  db: TestDb
  config: ApiConfig
  // biome-ignore lint/suspicious/noExplicitAny: tests check the shape of each answer
  get(path: string): Promise<{ status: number; body: any; headers: Record<string, unknown> }>
  /** Sends JSON. Each call comes from a new address unless `ip` is given. */
  send(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options?: { token?: string; body?: unknown; ip?: string; headers?: Record<string, string> },
    // biome-ignore lint/suspicious/noExplicitAny: tests check the shape of each answer
  ): Promise<{ status: number; body: any; text: string; headers: Record<string, unknown> }>
  /** Starts listening, for tests that need a real connection. Returns the address. */
  listen(): Promise<string>
  now(): Date
  setNow(now: Date): void
  options: AppOptions
  close(): Promise<void>
}

const ISSUER = 'https://auth.test/auth/v1'
const keys = await generateKeyPair('ES256')
const keySet = createLocalJWKSet({ keys: [{ ...(await exportJWK(keys.publicKey)), alg: 'ES256' }] })
const strangerKeys = await generateKeyPair('ES256')

/** A login token like Supabase's, valid for over a year from NOW so tests can move the clock. */
export function signToken(
  userId: string,
  options: {
    claims?: JWTPayload
    issuer?: string
    audience?: string
    expiresAt?: Date
    stranger?: boolean
  } = {},
): Promise<string> {
  return new SignJWT({ role: 'authenticated', ...options.claims })
    .setProtectedHeader({ alg: 'ES256' })
    .setSubject(userId)
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? 'authenticated')
    .setExpirationTime(options.expiresAt ?? new Date(NOW.getTime() + 400 * 24 * 60 * 60 * 1000))
    .sign(options.stranger ? strangerKeys.privateKey : keys.privateKey)
}

let lastAddress = 0

/** An API with demo stays, unless `demo` is false. Each test app has its own database and Redis prefix. */
export async function startTestApp(
  options: {
    redisUrl?: string
    now?: Date
    demo?: boolean
    port?: number
    devSignIn?: boolean
    logger?: AppOptions['logger']
  } = {},
): Promise<TestApp> {
  let now = options.now ?? NOW
  const today = indiaToday(now)
  const db = await createTestDb()
  if (options.demo !== false) await seedDemo(db.owner, today)
  await db.app.execute(sql`select refresh_stay_index(${today})`)
  const folder = await mkdtemp(join(tmpdir(), 'easybook-photos-'))
  const config: ApiConfig = {
    databaseUrl: db.appUrl,
    redisUrl: options.redisUrl ?? REDIS_URL,
    redisPrefix: `easybook-test-${randomUUID()}`,
    supabaseJwksUrl: 'http://127.0.0.1:9/jwks',
    supabaseIssuer: ISSUER,
    bookingTokenSecret: 'test-secret-for-booking-links-only',
    photoStore: {
      kind: 'local',
      folder,
      secret: 'test-secret-for-uploads',
      url: `http://127.0.0.1:${options.port ?? 4000}`,
    },
    devSignIn: options.devSignIn ?? false,
    port: 0,
    host: '127.0.0.1',
  }
  const appOptions: AppOptions = {
    clock: { now: () => now },
    logger: options.logger ?? false,
    keySet,
  }
  const api = await createApi(config, appOptions)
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
    async send(method, path, { token, body, ip, headers } = {}) {
      lastAddress++
      const response = await api.inject({
        method,
        url: path,
        payload: body as object | undefined,
        headers: {
          'x-forwarded-for': ip ?? `203.0.${lastAddress >> 8}.${lastAddress & 255}`,
          ...(token && { authorization: `Bearer ${token}` }),
          ...headers,
        },
      })
      const text = response.body
      return {
        status: response.statusCode,
        body: text ? JSON.parse(text) : undefined,
        text,
        headers: response.headers,
      }
    },
    listen: () => api.listen(0, '127.0.0.1').then(() => api.getUrl()),
    now: () => now,
    setNow(value) {
      now = value
    },
    options: appOptions,
    async close() {
      await api.close()
      await db.close()
      await rm(folder, { recursive: true, force: true })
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
