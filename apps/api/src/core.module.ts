import { type DynamicModule, type LoggerService, Module } from '@nestjs/common'
import type { JWTVerifyGetKey } from 'jose'
import { CLOCK, type Clock, systemClock } from './common/clock.js'
import type { ApiConfig } from './common/config.js'
import { DatabaseShutdown, DB, databaseProvider } from './common/database.js'
import { createFastRedis } from './common/redis.js'
import { CACHE_REDIS, CONFIG } from './common/tokens.js'
import { EventPublisher, RedisPublisher } from './events/publisher.js'
import { StaysCache } from './stays/stays.cache.js'

export interface AppOptions {
  clock?: Clock
  logger?: false | LoggerService
  /** The keys that sign logins, when they are not read from Supabase. */
  keySet?: JWTVerifyGetKey
}

/** Connections shared by the API and the worker. */
@Module({})
export class CoreModule {
  static register(config: ApiConfig, options: AppOptions): DynamicModule {
    return {
      module: CoreModule,
      global: true,
      providers: [
        databaseProvider(config.databaseUrl),
        DatabaseShutdown,
        { provide: CONFIG, useValue: config },
        { provide: CLOCK, useValue: options.clock ?? systemClock },
        {
          provide: CACHE_REDIS,
          useFactory: () => createFastRedis(config.redisUrl, `${config.redisPrefix}:`),
        },
        StaysCache,
        { provide: EventPublisher, useClass: RedisPublisher },
      ],
      exports: [CONFIG, DB, CLOCK, CACHE_REDIS, StaysCache, EventPublisher],
    }
  }
}
