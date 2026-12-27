import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Inject, type OnApplicationBootstrap } from '@nestjs/common'
import type { Job, Queue } from 'bullmq'
import { BOOKINGS_QUEUE, EXPIRE_JOB, type ExpireJob, scheduleSweep } from './bookings.queue.js'
import { LifecycleService } from './lifecycle.service.js'

const SWEEP_LIMIT = 500

/** Ends holds and requests that ran out. */
@Processor(BOOKINGS_QUEUE)
export class BookingsProcessor extends WorkerHost implements OnApplicationBootstrap {
  constructor(
    @Inject(LifecycleService) private readonly lifecycle: LifecycleService,
    @InjectQueue(BOOKINGS_QUEUE) private readonly queue: Queue,
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await scheduleSweep(this.queue)
  }

  process(job: Job): Promise<number> {
    if (job.name !== EXPIRE_JOB) return this.lifecycle.expireDue(SWEEP_LIMIT)
    const { tenantId, propertyId } = job.data as ExpireJob
    return this.lifecycle.expireProperty(tenantId, propertyId)
  }
}
