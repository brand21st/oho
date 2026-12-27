import { AppError } from '@easybook/contracts'
import rateLimit from '@fastify/rate-limit'
import { type NestFastifyApplication, RouteConfig } from '@nestjs/platform-fastify'
import type { Redis } from 'ioredis'
import { CACHE_REDIS } from './tokens.js'

/** How often one visitor's address may ask for this, counted across every copy of the API. */
export const LimitPerMinute = (max: number) =>
  RouteConfig({ rateLimit: { max, timeWindow: 60_000 } })

/** Must run before the routes are made. Only routes with `LimitPerMinute` are limited. */
export async function addRateLimits(api: NestFastifyApplication): Promise<void> {
  await api.register(rateLimit, {
    global: false,
    redis: api.get<Redis>(CACHE_REDIS),
    nameSpace: 'limit:',
    skipOnError: true, // without Redis, guests can still book
    errorResponseBuilder: () =>
      new AppError('RATE_LIMITED', 'Too many tries. Wait a minute, then try again'),
  })
}
