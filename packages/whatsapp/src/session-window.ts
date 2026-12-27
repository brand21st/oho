const WINDOW_MS = 24 * 60 * 60 * 1000

// Free-form messages are allowed for 24 hours after the guest's last message. After that Meta
// accepts only approved templates.
export function replyWindowEndsAt(lastInboundAt: Date): Date {
  return new Date(lastInboundAt.getTime() + WINDOW_MS)
}

export function isReplyWindowOpen(lastInboundAt: Date | null, now: Date): boolean {
  return lastInboundAt !== null && now < replyWindowEndsAt(lastInboundAt)
}
