interface WebhookMedia {
  id?: string
  caption?: string
  filename?: string
  mime_type?: string
}

// An entry of `messages` or `message_echoes` in a webhook. Only the fields read here.
export interface WebhookMessage {
  type?: string
  text?: { body?: string }
  button?: { text?: string }
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } }
  image?: WebhookMedia
  video?: WebhookMedia
  audio?: WebhookMedia
  document?: WebhookMedia
  sticker?: WebhookMedia
  location?: { latitude?: number; longitude?: number; name?: string; address?: string }
  contacts?: { name?: { formatted_name?: string } }[]
  errors?: { code?: number }[]
}

export interface MessageContent {
  // 'unsupported' means WhatsApp did not pass on what the guest wrote.
  type: 'text' | 'media' | 'other' | 'unsupported'
  text: string | null
  mediaId: string | null
  mimeType: string | null
  errorCode: number | null
}

const EMPTY = { text: null, mediaId: null, mimeType: null, errorCode: null }

function describeLocation(location: WebhookMessage['location']): string {
  const label = [location?.name, location?.address].filter(Boolean).join(', ')
  if (label) return label
  const { latitude, longitude } = location ?? {}
  return latitude === undefined || longitude === undefined
    ? '[location]'
    : `${latitude}, ${longitude}`
}

function describeContacts(contacts: WebhookMessage['contacts']): string {
  const names = contacts?.map((contact) => contact.name?.formatted_name).filter(Boolean) ?? []
  return names.length ? `Contact: ${names.join(', ')}` : '[contacts]'
}

// Returns null for reactions, edits and deletions, which are not new messages.
export function readMessageContent(message: WebhookMessage): MessageContent | null {
  const unsupported = (): MessageContent => ({
    ...EMPTY,
    type: 'unsupported',
    errorCode: message.errors?.[0]?.code ?? null,
  })
  const text = (value: string | undefined): MessageContent =>
    value?.trim() ? { ...EMPTY, type: 'text', text: value } : unsupported()

  switch (message.type) {
    case 'reaction':
    case 'edit':
    case 'revoke':
      return null
    case undefined:
    case 'unsupported':
    case 'errors':
      return unsupported()
    case 'text':
      return text(message.text?.body)
    case 'button':
      return text(message.button?.text)
    case 'interactive': {
      const { button_reply, list_reply } = message.interactive ?? {}
      const choice = button_reply?.title ?? list_reply?.title
      return choice ? text(choice) : { ...EMPTY, type: 'other', text: '[interactive]' }
    }
    case 'image':
    case 'video':
    case 'audio':
    case 'document':
    case 'sticker': {
      const media = message[message.type]
      if (!media?.id) return unsupported()
      return {
        ...EMPTY,
        type: 'media',
        text: media.caption ?? media.filename ?? null,
        mediaId: media.id,
        mimeType: media.mime_type ?? null,
      }
    }
    case 'location':
      return { ...EMPTY, type: 'other', text: describeLocation(message.location) }
    case 'contacts':
      return { ...EMPTY, type: 'other', text: describeContacts(message.contacts) }
    default:
      return { ...EMPTY, type: 'other', text: `[${message.type}]` }
  }
}
