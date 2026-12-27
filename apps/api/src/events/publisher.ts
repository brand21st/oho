import type { LocalDate } from '@easybook/domain'
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common'
import type { Redis } from 'ioredis'
import type { ApiConfig } from '../common/config.js'
import { createFastRedis } from '../common/redis.js'
import { CACHE_REDIS, CONFIG } from '../common/tokens.js'

/** Tells open screens that something changed. They then ask for the details they may see. */
export interface LiveEvent {
  id: string
  type: 'booking.changed' | 'inventory.changed' | 'unit.changed'
  propertyId: string
  bookingId?: string
  /** The nights whose free rooms may have changed. `to` is not included. */
  from?: LocalDate
  to?: LocalDate
}
export type LiveListener = (event: LiveEvent) => void

/** Carries events from the worker to every running copy of the API. */
export abstract class EventPublisher {
  abstract publish(channel: string, event: LiveEvent): Promise<void>
  /** Returns a function that stops listening. */
  abstract subscribe(channel: string, listener: LiveListener): Promise<() => Promise<void>>
  /** Calls back when the connection is up again after events may have been missed. */
  abstract onGap(listener: () => void): void
}

export const propertyChannel = (propertyId: string) => `property/${propertyId}`

interface Channel {
  listeners: Set<LiveListener>
  ready: Promise<unknown>
}

@Injectable()
export class RedisPublisher extends EventPublisher implements OnApplicationShutdown {
  private readonly channels = new Map<string, Channel>()
  private readonly gapListeners: Array<() => void> = []
  /** Redis needs a connection of its own for listening. Made when somebody first listens. */
  private subscriber?: Promise<Redis>

  constructor(
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {
    super()
  }

  async publish(channel: string, event: LiveEvent): Promise<void> {
    await this.redis.publish(this.fullName(channel), JSON.stringify(event))
  }

  async subscribe(channel: string, listener: LiveListener): Promise<() => Promise<void>> {
    this.subscriber ??= this.connect()
    const redis = await this.subscriber
    const name = this.fullName(channel)
    let entry = this.channels.get(name)
    if (!entry) {
      entry = { listeners: new Set(), ready: redis.subscribe(name) }
      this.channels.set(name, entry)
    }
    const { listeners, ready } = entry
    listeners.add(listener)
    const stop = async () => {
      if (!listeners.delete(listener) || listeners.size > 0) return
      if (this.channels.get(name)?.listeners !== listeners) return
      this.channels.delete(name)
      await redis.unsubscribe(name).catch(() => {}) // a lost connection listens to nothing
    }
    try {
      await ready
    } catch (error) {
      await stop()
      throw error
    }
    return stop
  }

  onGap(listener: () => void): void {
    this.gapListeners.push(listener)
  }

  async onApplicationShutdown() {
    ;(await this.subscriber)?.disconnect()
  }

  private async connect(): Promise<Redis> {
    const redis = await createFastRedis(this.config.redisUrl)
    redis.on('message', (name: string, message: string) => {
      const event = JSON.parse(message) as LiveEvent
      for (const listener of this.channels.get(name)?.listeners ?? []) listener(event)
    })
    redis.on('ready', () => {
      for (const listener of this.gapListeners) listener()
    })
    return redis
  }

  private fullName(channel: string) {
    return `${this.config.redisPrefix}:events:${channel}`
  }
}
