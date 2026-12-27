import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

// `all` maps a key ID to 64 hex characters. New values use `current`; keep older keys in `all`
// until everything written with them has been encrypted again.
export type SecretKeys = { current: string; all: Record<string, string> }

const KEY_ID = /^[A-Za-z0-9_-]{1,32}$/
const KEY = /^[0-9a-fA-F]{64}$/
// keyId:iv:ciphertext:tag. Only lowercase hex, so every value has exactly one spelling.
const VALUE = /^([A-Za-z0-9_-]{1,32}):([0-9a-f]{24}):((?:[0-9a-f]{2})*):([0-9a-f]{32})$/

function keyFor(keys: SecretKeys, id: string): Buffer {
  const hex = KEY_ID.test(id) && Object.hasOwn(keys.all, id) ? keys.all[id] : undefined
  if (hex === undefined) throw new Error(`Encryption key "${id}" is not configured`)
  if (!KEY.test(hex)) throw new Error(`Encryption key "${id}" must be 64 hex characters`)
  return Buffer.from(hex, 'hex')
}

export function encryptSecret(text: string, keys: SecretKeys): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFor(keys, keys.current), iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return [keys.current, ...[iv, body, cipher.getAuthTag()].map((b) => b.toString('hex'))].join(':')
}

export function decryptSecret(value: string, keys: SecretKeys): string {
  const [, id, iv, body, tag] = VALUE.exec(value) ?? []
  if (id === undefined || iv === undefined || body === undefined || tag === undefined) {
    throw new Error('Encrypted value has an unknown format')
  }
  const decipher = createDecipheriv('aes-256-gcm', keyFor(keys, id), Buffer.from(iv, 'hex'), {
    authTagLength: 16,
  })
  decipher.setAuthTag(Buffer.from(tag, 'hex'))
  try {
    return Buffer.concat([decipher.update(body, 'hex'), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('Encrypted value was changed, or its key is wrong')
  }
}
