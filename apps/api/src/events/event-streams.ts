import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { CLOCK, type Clock } from '../common/clock.js'
import { EventPublisher, type LiveEvent, propertyChannel } from './publisher.js'

const KEEP_ALIVE_MS = 25_000 // Cloudflare closes a connection that is silent for 100 seconds
const MAX_TIMER_MS = 2 ** 31 - 1
const MAX_WAITING_BYTES = 256 * 1024
const HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store',
  'x-accel-buffering': 'no',
}

interface StreamOptions {
  propertyId: string
  /** What this visitor may know about an event, or nothing. */
  view: (event: LiveEvent) => Partial<LiveEvent> | undefined
  /** When the login ends, and the stream with it. */
  until?: Date
}

/** Connections that stay open and receive events as they happen (server-sent events). */
@Injectable()
export class EventStreams implements OnModuleDestroy {
  private readonly open = new Set<() => void>()

  constructor(
    @Inject(EventPublisher) private readonly publisher: EventPublisher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    // Browsers connect again by themselves, and then load what they missed.
    publisher.onGap(() => this.closeAll())
  }

  /** Open streams would otherwise keep the server from stopping. */
  onModuleDestroy() {
    this.closeAll()
  }

  async start(reply: FastifyReply, { propertyId, view, until }: StreamOptions): Promise<void> {
    const { raw } = reply
    // Fastify answers HEAD here too. It asks for the headers only, so there is nothing to keep open.
    if (reply.request.method === 'HEAD') {
      reply.headers(HEADERS).send()
      return
    }
    const send = (event: LiveEvent) => {
      const data = view(event)
      if (!data) return
      if (raw.writableLength > MAX_WAITING_BYTES)
        raw.destroy() // it stopped reading
      else raw.write(`id: ${event.id}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    const pending: LiveEvent[] = []
    let deliver = (event: LiveEvent) => {
      pending.push(event)
    }
    const unsubscribe = await this.publisher.subscribe(propertyChannel(propertyId), (event) =>
      deliver(event),
    )
    reply.hijack()
    if (raw.destroyed) return unsubscribe() // the visitor left while we were subscribing

    raw.writeHead(200, HEADERS)
    raw.write(': connected\n\n')
    for (const event of pending) send(event)
    deliver = send

    const end = () => raw.end()
    const keepAlive = setInterval(() => raw.write(': still here\n\n'), KEEP_ALIVE_MS)
    const left = until ? until.getTime() - this.clock.now().getTime() : MAX_TIMER_MS
    const expiry = setTimeout(end, Math.min(left, MAX_TIMER_MS))
    this.open.add(end)
    raw.on('error', () => {}) // the visitor left; 'close' follows
    raw.once('close', () => {
      clearInterval(keepAlive)
      clearTimeout(expiry)
      this.open.delete(end)
      void unsubscribe()
    })
  }

  private closeAll() {
    for (const end of this.open) end()
  }
}
