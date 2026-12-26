import { type DynamicModule, Module } from '@nestjs/common'
import { CLOCK, type Clock, systemClock } from './common/clock.js'
import type { ApiConfig } from './common/config.js'
import { DatabaseShutdown, DB, databaseProvider } from './common/database.js'
import { createCacheRedis } from './common/redis.js'
import { CACHE_REDIS } from './common/tokens.js'
import { StaysCache } from './stays/stays.cache.js'

export interface AppOptions {
  clock?: Clock
  logger?: false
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
        { provide: CLOCK, useValue: options.clock ?? systemClock },
        {
          provide: CACHE_REDIS,
          useFactory: () => createCacheRedis(config.redisUrl, config.redisPrefix),
        },
        StaysCache,
      ],
      exports: [DB, CLOCK, CACHE_REDIS, StaysCache],
    }
  }
}
