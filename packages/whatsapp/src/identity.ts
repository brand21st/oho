import { isE164 } from './phone.js'

// Who sent a message. WhatsApp users can hide their number; Meta then sends only a user ID that is
// unique to one business. It may also send both.
export interface InboundIdentity {
  phone: string | null
  waUserId: string | null
  username: string | null
  name: string | null
}

// An entry of `contacts` in a webhook.
export interface WebhookContact {
  profile?: { name?: string; username?: string }
  wa_id?: string
  user_id?: string
}

// The sender's fields on an entry of `messages` in a webhook.
export interface WebhookSender {
  from?: string
  from_user_id?: string
}

// "IN.1349120865530274" or "IN.ENT.1181579921288684". Never confused with a phone number, which
// has no letters or dot.
export function isWhatsAppUserId(value: string | null | undefined): boolean {
  return !!value && /^[A-Za-z]{2}\.(?:ENT\.)?[A-Za-z0-9]{4,128}$/.test(value)
}

// Meta sends phone numbers with the country code but without the "+".
function phoneFromMeta(value: string | undefined): string | null {
  const phone = `+${value?.replace(/^\+/, '') ?? ''}`
  return isE164(phone) ? phone : null
}

const userId = (value: string | undefined) => (value && isWhatsAppUserId(value) ? value : null)

// The message's own fields win over the contact entry's. Both `phone` and `waUserId` are null when
// Meta names no sender; such a message cannot be answered.
export function resolveInboundIdentity(
  message: WebhookSender,
  contact?: WebhookContact,
): InboundIdentity {
  return {
    phone: phoneFromMeta(message.from) ?? phoneFromMeta(contact?.wa_id),
    waUserId: userId(message.from_user_id) ?? userId(contact?.user_id),
    username: contact?.profile?.username?.trim().replace(/^@/, '') || null,
    name: contact?.profile?.name?.trim() || null,
  }
}

// The value to give MetaClient as `to`, or null if the contact cannot be reached.
export function resolveContactSendTarget(contact: {
  phone: string | null
  waUserId: string | null
}): string | null {
  if (contact.phone && isE164(contact.phone)) return contact.phone
  return isWhatsAppUserId(contact.waUserId) ? contact.waUserId : null
}
