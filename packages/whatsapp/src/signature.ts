import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// Meta's webhook bodies are at most 3 MB. Use this as the route's body limit.
export const MAX_WEBHOOK_BODY_BYTES = 4 * 1024 * 1024

// Checks the "x-hub-signature-256" header. Pass the body exactly as received, before parsing it.
export function verifySignature(
  rawBody: string | Uint8Array,
  header: string | null,
  appSecret: string,
): boolean {
  if (!appSecret.trim()) throw new Error('The Meta app secret is empty')
  if (!header?.startsWith('sha256=')) return false
  const expected = Buffer.from(
    `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`,
  )
  const received = Buffer.from(header)
  return received.length === expected.length && timingSafeEqual(received, expected)
}

// Compares the token Meta sends when a webhook address is first set up.
export function tokensMatch(expected: string, received: string): boolean {
  if (!expected) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(expected), digest(received))
}
