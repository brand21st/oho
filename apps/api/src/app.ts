import 'reflect-metadata'
import { type DynamicModule, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import type { ApiConfig } from './common/config.js'
import { ErrorFilter } from './common/error.filter.js'
import { HealthController } from './common/health.controller.js'
import { type AppOptions, CoreModule } from './core.module.js'
import { DemandService } from './stays/demand.service.js'
import { StaysController } from './stays/stays.controller.js'
import { StaysService } from './stays/stays.service.js'

@Module({})
class ApiModule {
  static register(config: ApiConfig, options: AppOptions): DynamicModule {
    return {
      module: ApiModule,
      imports: [CoreModule.register(config, options)],
      controllers: [HealthController, StaysController],
      providers: [StaysService, DemandService],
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
  api.useGlobalFilters(new ErrorFilter())
  api.enableShutdownHooks()
  return api
}
