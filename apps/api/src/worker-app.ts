import 'reflect-metadata'
import { BullModule } from '@nestjs/bullmq'
import { type DynamicModule, type INestApplicationContext, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { BOOKING_SERVICES } from './bookings/booking.providers.js'
import { BookingsProcessor } from './bookings/bookings.processor.js'
import { BOOKINGS_QUEUE } from './bookings/bookings.queue.js'
import type { ApiConfig } from './common/config.js'
import { queueConnection } from './common/redis.js'
import { type AppOptions, CoreModule } from './core.module.js'
import { OutboxLoop } from './events/outbox.loop.js'
import { OutboxService } from './events/outbox.service.js'
import { PhotoProcessor } from './photos/photo.processor.js'
import { photosQueue } from './photos/photos.queue.js'
import { StaysProcessor } from './stays/stays.processor.js'
import { STAYS_QUEUE } from './stays/stays.queue.js'

@Module({})
class WorkerModule {
  static register(config: ApiConfig, options: AppOptions): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        CoreModule.register(config, options),
        BullModule.forRoot({
          connection: queueConnection(config.redisUrl),
          prefix: config.redisPrefix,
        }),
        BullModule.registerQueue({ name: STAYS_QUEUE }, { name: BOOKINGS_QUEUE }),
        photosQueue(options.photoRetryMs),
      ],
      providers: [
        StaysProcessor,
        PhotoProcessor,
        ...BOOKING_SERVICES,
        BookingsProcessor,
        OutboxService,
        OutboxLoop,
      ],
    }
  }
}

export async function createWorker(
  config: ApiConfig,
  options: AppOptions = {},
): Promise<INestApplicationContext> {
  const worker = await NestFactory.createApplicationContext(
    WorkerModule.register(config, options),
    { logger: options.logger },
  )
  worker.enableShutdownHooks()
  return worker
}
