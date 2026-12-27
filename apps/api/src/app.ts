import 'reflect-metadata'
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '@easybook/contracts/photos'
import { type DynamicModule, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { createRemoteJWKSet } from 'jose'
import type { ApiConfig } from './common/config.js'
import { ErrorFilter } from './common/error.filter.js'
import { HealthController } from './common/health.controller.js'
import { queueConnection } from './common/redis.js'
import { KEY_SET } from './common/tokens.js'
import { type AppOptions, CoreModule } from './core.module.js'
import { AuthGuard } from './identity/auth.guard.js'
import { TenantsController } from './identity/tenants.controller.js'
import { LocalStoreController } from './photos/local-store.controller.js'
import { PhotosController } from './photos/photos.controller.js'
import { photosQueue } from './photos/photos.queue.js'
import { PhotosService } from './photos/photos.service.js'
import { PropertiesController } from './properties/properties.controller.js'
import { PropertiesService } from './properties/properties.service.js'
import { DemandService } from './stays/demand.service.js'
import { StaysController } from './stays/stays.controller.js'
import { StaysService } from './stays/stays.service.js'

@Module({})
class ApiModule {
  static register(config: ApiConfig, options: AppOptions): DynamicModule {
    return {
      module: ApiModule,
      imports: [
        CoreModule.register(config, options),
        // A request must fail at once when Redis is down, not wait for it.
        photosQueue(options.photoRetryMs, {
          prefix: config.redisPrefix,
          connection: {
            ...queueConnection(config.redisUrl),
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
          },
          skipWaitingForReady: true,
          // The check runs before the connection is open, and one failure would last until a restart.
          skipVersionCheck: true,
        }),
      ],
      controllers: [
        HealthController,
        StaysController,
        TenantsController,
        PropertiesController,
        PhotosController,
        ...(config.photoStore.kind === 'local' ? [LocalStoreController] : []),
      ],
      providers: [
        {
          provide: KEY_SET,
          useFactory: () => options.keySet ?? createRemoteJWKSet(new URL(config.supabaseJwksUrl)),
        },
        AuthGuard,
        StaysService,
        DemandService,
        PropertiesService,
        PhotosService,
      ],
    }
  }
}

export async function createApi(
  config: ApiConfig,
  options: AppOptions = {},
): Promise<NestFastifyApplication> {
  const api = await NestFactory.create<NestFastifyApplication>(
    ApiModule.register(config, options),
    // Visitors' addresses come through our own proxies, which are on private networks.
    new FastifyAdapter({ trustProxy: 'loopback, uniquelocal' }),
    { logger: options.logger },
  )
  if (config.photoStore.kind === 'local') {
    for (const type of PHOTO_TYPES) api.useBodyParser(type, { bodyLimit: MAX_PHOTO_BYTES })
  }
  api.useGlobalFilters(new ErrorFilter())
  api.enableShutdownHooks()
  return api
}
