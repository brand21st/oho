export type MessageStatus = 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed'

const ORDER = ['queued', 'sending', 'sent', 'delivered', 'read']

// Meta sends statuses more than once and in any order. A status may only move forward, and a
// message that was delivered can no longer fail.
export function canApplyStatus(current: MessageStatus | null, incoming: string): boolean {
  if (incoming !== 'failed' && !ORDER.includes(incoming)) return false
  if (current === null) return true
  if (current === 'failed') return false
  if (incoming === 'failed') return ORDER.indexOf(current) < ORDER.indexOf('delivered')
  return ORDER.indexOf(incoming) > ORDER.indexOf(current)
}
