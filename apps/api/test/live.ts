import type { INestApplicationContext } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { vi } from 'vitest'
import { createWorker } from '../src/worker-app.js'
import type { TestApp } from './helpers.js'

export const startWorker = (app: TestApp): Promise<INestApplicationContext> =>
  createWorker(app.config, app.options)

export interface Stream {
  status: number
  headers: Headers
  /** Everything received so far, as sent. */
  text(): string
  events(): Array<Record<string, unknown>>
  /** Resolves when the server ends the stream. */
  ended: Promise<void>
  close(): void
}

/** Opens a live stream over a real connection. */
export async function openStream(url: string, token?: string): Promise<Stream> {
  const stop = new AbortController()
  const response = await fetch(url, {
    signal: stop.signal,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  })
  let text = ''
  const ended = (async () => {
    const decoder = new TextDecoder()
    for await (const chunk of response.body ?? []) text += decoder.decode(chunk, { stream: true })
  })().catch(() => {}) // closed by the test
  return {
    status: response.status,
    headers: response.headers,
    text: () => text,
    events: () => [...text.matchAll(/^data: (.*)$/gm)].map((match) => JSON.parse(match[1] ?? '')),
    ended,
    close: () => stop.abort(),
  }
}

export const waiting = async (app: TestApp): Promise<number> => {
  const rows = await app.db.owner.execute<{ count: number }>(
    sql`select count(*)::int as count from outbox where published_at is null`,
  )
  return rows[0]?.count ?? 0
}

export const soon = <T>(check: () => T | Promise<T>, timeout = 5000) =>
  vi.waitFor(check, { timeout, interval: 20 })
