import { setTimeout as sleep } from 'node:timers/promises'
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common'
import { describeError } from '../common/describe-error.js'
import { OutboxService } from './outbox.service.js'

const BATCH = 100
const PAUSE_MS = 250

/** Keeps sending new events for as long as the worker runs. */
@Injectable()
export class OutboxLoop implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Events')
  private readonly stopping = new AbortController()
  private running?: Promise<void>

  constructor(@Inject(OutboxService) private readonly outbox: OutboxService) {}

  onApplicationBootstrap() {
    this.running = this.run(this.stopping.signal)
  }

  async onModuleDestroy() {
    this.stopping.abort()
    await this.running
  }

  private async run(signal: AbortSignal) {
    let isFailing = false
    while (!signal.aborted) {
      let sent = 0
      try {
        sent = await this.outbox.publishPending(BATCH)
        if (isFailing) this.logger.log('Sending events again')
        isFailing = false
      } catch (error) {
        // Said once, not four times a second for as long as Redis is down.
        if (!isFailing) this.logger.error(`Events are waiting: ${describeError(error)}`)
        isFailing = true
      }
      if (sent < BATCH) await sleep(PAUSE_MS, undefined, { signal }).catch(() => {})
    }
  }
}
