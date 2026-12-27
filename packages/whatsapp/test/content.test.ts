import { describe, expect, it } from 'vitest'
import { readMessageContent } from '../src/index.js'

const base = { type: 'other', text: null, mediaId: null, mimeType: null, errorCode: null }

describe('readMessageContent', () => {
  it('reads text', () => {
    expect(readMessageContent({ type: 'text', text: { body: 'Room for 2?' } })).toEqual({
      ...base,
      type: 'text',
      text: 'Room for 2?',
    })
  })

  it('reads the button or list item a guest chose as text', () => {
    for (const message of [
      { type: 'button', button: { text: 'Yes' } },
      { type: 'interactive', interactive: { button_reply: { title: 'Yes' } } },
      { type: 'interactive', interactive: { list_reply: { title: 'Yes' } } },
    ]) {
      expect(readMessageContent(message)).toEqual({ ...base, type: 'text', text: 'Yes' })
    }
  })

  it('reads media with its caption or file name', () => {
    expect(
      readMessageContent({
        type: 'image',
        image: { id: '123', caption: 'my ID', mime_type: 'image/jpeg' },
      }),
    ).toEqual({ ...base, type: 'media', text: 'my ID', mediaId: '123', mimeType: 'image/jpeg' })
    expect(
      readMessageContent({ type: 'document', document: { id: '9', filename: 'ticket.pdf' } }),
    ).toMatchObject({ type: 'media', text: 'ticket.pdf', mediaId: '9' })
    expect(readMessageContent({ type: 'sticker', sticker: { id: '7' } })).toMatchObject({
      type: 'media',
      mediaId: '7',
    })
  })

  it('describes places, contacts and other types', () => {
    expect(
      readMessageContent({ type: 'location', location: { name: 'Beach', address: 'Kovalam' } }),
    ).toMatchObject({ type: 'other', text: 'Beach, Kovalam' })
    expect(
      readMessageContent({ type: 'location', location: { latitude: 8.4, longitude: 0 } }),
    ).toMatchObject({ text: '8.4, 0' })
    expect(
      readMessageContent({ type: 'contacts', contacts: [{ name: { formatted_name: 'Anu' } }] }),
    ).toMatchObject({ type: 'other', text: 'Contact: Anu' })
    expect(readMessageContent({ type: 'order' })).toEqual({ ...base, text: '[order]' })
  })

  it('does not call an unknown interactive message unreadable', () => {
    expect(readMessageContent({ type: 'interactive', interactive: {} })).toEqual({
      ...base,
      text: '[interactive]',
    })
  })

  it('marks messages that cannot be read', () => {
    const unread = { ...base, type: 'unsupported' }
    expect(readMessageContent({ type: 'unsupported', errors: [{ code: 131060 }] })).toEqual({
      ...unread,
      errorCode: 131060,
    })
    expect(readMessageContent({ type: 'text', errors: [{ code: 131060 }] })).toMatchObject({
      type: 'unsupported',
      errorCode: 131060,
    })
    for (const message of [
      {},
      { type: 'text' },
      { type: 'text', text: { body: '  ' } },
      { type: 'image' },
      { type: 'image', image: { caption: 'no file' } },
    ]) {
      expect(readMessageContent(message)).toEqual(unread)
    }
  })

  it('returns null for reactions, edits and deletions', () => {
    for (const type of ['reaction', 'edit', 'revoke']) {
      expect(readMessageContent({ type })).toBeNull()
    }
  })
})
