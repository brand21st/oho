import { MetaError, WhatsAppError } from './errors.js'
import { isWhatsAppUserId } from './identity.js'
import { parseMediaUrl } from './media-url.js'
import { isE164 } from './phone.js'
import type { MetaSendComponent } from './template.js'

type Fetch = typeof fetch
type Json = Record<string, unknown>

const CALL_TIMEOUT_MS = 20_000
const DOWNLOAD_TIMEOUT_MS = 60_000
const MAX_REDIRECTS = 3
// Meta's media server answers with an error or a web page to clients it does not know.
const DOWNLOAD_USER_AGENT = 'curl/7.64.1'

interface GraphRequest {
  fetch: Fetch
  version: string
  path: string
  query?: Record<string, string>
  body?: Json
  method?: 'GET' | 'POST'
  token?: string
  // Never shown in an error, even if Meta repeats them.
  secrets: string[]
}

function checkVersion(version: string): string {
  if (!/^v\d{1,3}\.\d$/.test(version)) throw new Error('Meta version must look like v23.0')
  return version
}

function hideSecrets(text: string, secrets: string[]): string {
  return secrets
    .flatMap((secret) => [secret, encodeURIComponent(secret)])
    .reduce((result, secret) => (secret ? result.replaceAll(secret, '[hidden]') : result), text)
}

// Failures before a connection exists, so Meta cannot have received anything.
const NOT_CONNECTED = [
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'UND_ERR_CONNECT_TIMEOUT',
]

// The original error is dropped because its text can contain the address, with secrets in it.
function noAnswer(error: unknown, isPost = false, response?: Response): MetaError {
  const { name, cause } = error instanceof Error ? error : new Error()
  const code = (cause as { code?: unknown } | undefined)?.code
  const detail = name === 'TimeoutError' ? 'timed out' : typeof code === 'string' ? code : 'network'
  return new MetaError(`Meta did not answer (${detail})`, {
    httpStatus: response?.status ?? 0,
    // Once Meta has accepted a POST, repeating it would do it twice.
    retryable: !(isPost && response?.ok),
    maybeSent: isPost && !NOT_CONNECTED.includes(String(code)),
  })
}

const asObject = (value: unknown): Json =>
  typeof value === 'object' && value !== null ? (value as Json) : {}
const asNumber = (value: unknown) => (typeof value === 'number' ? value : undefined)
const asText = (value: unknown) => (typeof value === 'string' ? value : undefined)

function parseJson(text: string): Json | null {
  try {
    return asObject(JSON.parse(text))
  } catch {
    return null
  }
}

function toMetaError(
  httpStatus: number,
  body: Json | null,
  { method, secrets }: GraphRequest,
): MetaError {
  const error = asObject(body?.error)
  const details = asText(asObject(error.error_data).details)
  const said = [asText(error.message), details].filter(Boolean).join(': ')
  return new MetaError(hideSecrets(said || `Meta answered with status ${httpStatus}`, secrets), {
    httpStatus,
    code: asNumber(error.code),
    subcode: asNumber(error.error_subcode),
    traceId: asText(error.fbtrace_id),
    retryable: error.is_transient === true ? true : undefined,
    // A server in between answered, not Meta's API itself.
    maybeSent: method === 'POST' && httpStatus >= 500 && error.code === undefined,
  })
}

async function callGraph(request: GraphRequest): Promise<Json> {
  const { method = 'GET', token, body } = request
  const url = new URL(`https://graph.facebook.com/${request.version}/${request.path}`)
  for (const [key, value] of Object.entries(request.query ?? {})) url.searchParams.set(key, value)

  let response: Response | undefined
  let text: string
  try {
    response = await request.fetch(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
    text = await response.text()
  } catch (error) {
    throw noAnswer(error, method === 'POST', response)
  }
  const json = parseJson(text)
  if (!response.ok) throw toMetaError(response.status, json, request)
  if (!json) throw unexpectedAnswer(method === 'POST')
  return json
}

function unexpectedAnswer(maybeSent = false): MetaError {
  return new MetaError('Meta sent an answer that could not be read', {
    httpStatus: 200,
    retryable: false,
    maybeSent,
  })
}

// IDs become part of the address, so nothing but digits may pass.
function metaId(value: string): string {
  if (!/^\d{1,32}$/.test(value)) throw new WhatsAppError('INVALID_ID', 'A Meta ID must be a number')
  return value
}

function recipient(to: string): Json {
  if (isWhatsAppUserId(to)) return { recipient: to }
  if (isE164(to)) return { recipient_type: 'individual', to: to.slice(1) }
  throw new WhatsAppError(
    'INVALID_RECIPIENT',
    'Send to a phone number like +919847012345 or a WhatsApp user ID',
  )
}

function checkText(text: string, maxLength: number): string {
  if (!text.trim() || text.length > maxLength) {
    throw new WhatsAppError('INVALID_TEXT', `Message text must have 1 to ${maxLength} characters`)
  }
  return text
}

async function readLimited(response: Response, maxBytes: number): Promise<Buffer> {
  const tooLarge = () =>
    new WhatsAppError('MEDIA_TOO_LARGE', `The file is larger than ${maxBytes} bytes`)
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw tooLarge()
  }
  const chunks: Uint8Array[] = []
  let total = 0
  // Leaving the loop early also stops the download.
  for await (const chunk of response.body ?? []) {
    total += chunk.byteLength
    if (total > maxBytes) throw tooLarge()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, total)
}

export interface MetaClientOptions {
  accessToken: string
  version: string
  fetch?: Fetch
}

export class MetaClient {
  // Private, so that logging a client does not show the token.
  readonly #token: string
  readonly #version: string
  readonly #fetch: Fetch

  constructor(options: MetaClientOptions) {
    if (!/^[\x21-\x7e]+$/.test(options.accessToken)) {
      throw new Error('The Meta access token is empty or has characters it cannot have')
    }
    this.#token = options.accessToken
    this.#version = checkVersion(options.version)
    this.#fetch = options.fetch ?? fetch
  }

  // Needed outside the 24-hour reply window. Build `components` with buildSendComponents.
  async sendTemplate(input: {
    from: string
    to: string
    name: string
    language: string
    components: MetaSendComponent[]
  }): Promise<{ messageId: string }> {
    return this.#send(input, 'template', {
      name: input.name,
      language: { code: input.language },
      ...(input.components.length ? { components: input.components } : {}),
    })
  }

  // Only inside the 24-hour reply window, like sendLinkButton.
  async sendText(input: {
    from: string
    to: string
    body: string
  }): Promise<{ messageId: string }> {
    return this.#send(input, 'text', { body: checkText(input.body, 4096) })
  }

  async sendLinkButton(input: {
    from: string
    to: string
    body: string
    label: string
    url: string
  }): Promise<{ messageId: string }> {
    const label = input.label.trim()
    const protocol = URL.parse(input.url)?.protocol
    if (!label || label.length > 20 || (protocol !== 'https:' && protocol !== 'http:')) {
      throw new WhatsAppError(
        'INVALID_BUTTON',
        'A button needs a label of 1 to 20 characters and a web link',
      )
    }
    return this.#send(input, 'interactive', {
      type: 'cta_url',
      body: { text: checkText(input.body, 1024) },
      action: { name: 'cta_url', parameters: { display_text: label, url: input.url } },
    })
  }

  // Marks the guest's message as read and shows "typing" until a reply is sent, 25 seconds at most.
  async showTyping(input: { from: string; inboundMessageId: string }): Promise<void> {
    await this.#post(`${metaId(input.from)}/messages`, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: input.inboundMessageId,
      typing_indicator: { type: 'text' },
    })
  }

  async phoneInfo(
    phoneNumberId: string,
  ): Promise<{ displayNumber: string; verifiedName: string; onBusinessApp: boolean }> {
    const data = await this.#get(
      metaId(phoneNumberId),
      'display_phone_number,verified_name,is_on_biz_app',
    )
    const displayNumber = asText(data.display_phone_number)
    if (!displayNumber) throw unexpectedAnswer()
    return {
      displayNumber,
      verifiedName: asText(data.verified_name) ?? '',
      onBusinessApp: data.is_on_biz_app === true,
    }
  }

  // Makes Meta send this account's webhooks to our app. Safe to repeat.
  async subscribeApp(wabaId: string): Promise<void> {
    const data = await this.#post(`${metaId(wabaId)}/subscribed_apps`)
    if (data.success === false) throw unexpectedAnswer()
  }

  // Asks for the contacts of a number that is also used in the WhatsApp Business app. They arrive
  // as webhooks.
  async requestContactSync(phoneNumberId: string): Promise<void> {
    await this.#post(`${metaId(phoneNumberId)}/smb_app_data`, {
      messaging_product: 'whatsapp',
      sync_type: 'smb_app_state_sync',
    })
  }

  // Null when Meta does not let us see it.
  async hasPaymentMethod(wabaId: string): Promise<boolean | null> {
    try {
      const { primary_funding_id: id } = await this.#get(metaId(wabaId), 'primary_funding_id')
      return Boolean(id) && id !== '0'
    } catch (error) {
      if (
        error instanceof MetaError &&
        ['permission', 'not_found', 'invalid_request'].includes(error.reason)
      ) {
        return null
      }
      throw error
    }
  }

  async downloadMedia(
    mediaId: string,
    maxBytes: number,
  ): Promise<{ body: Buffer; contentType: string }> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
      throw new RangeError('maxBytes must be a positive whole number')
    }
    const info = await this.#get(metaId(mediaId))
    if (Number(info.file_size) > maxBytes) {
      throw new WhatsAppError('MEDIA_TOO_LARGE', `The file is larger than ${maxBytes} bytes`)
    }
    const link = asText(info.url)
    if (!link) throw unexpectedAnswer()
    const url = parseMediaUrl(link)
    try {
      const response = await this.#fetchMedia(url)
      return {
        body: await readLimited(response, maxBytes),
        contentType:
          response.headers.get('content-type') ??
          asText(info.mime_type) ??
          'application/octet-stream',
      }
    } catch (error) {
      if (error instanceof MetaError || error instanceof WhatsAppError) throw error
      throw noAnswer(error)
    }
  }

  // Follows redirects itself, so that each one is checked before it receives the token.
  async #fetchMedia(start: URL): Promise<Response> {
    const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
    let url = start
    for (let redirects = 0; ; redirects++) {
      const response = await this.#fetch(url, {
        headers: { Authorization: `Bearer ${this.#token}`, 'User-Agent': DOWNLOAD_USER_AGENT },
        redirect: 'manual',
        signal,
      })
      const isPage = response.headers.get('content-type')?.includes('text/html') ?? false
      if (response.ok && !isPage) return response
      await response.body?.cancel()
      const location = response.headers.get('location')
      const isRedirect = response.status >= 300 && response.status < 400 && location
      if (!isRedirect || redirects >= MAX_REDIRECTS) {
        throw new MetaError(`Media download failed with status ${response.status}`, {
          httpStatus: response.status,
          retryable: response.ok ? true : undefined,
        })
      }
      url = parseMediaUrl(location, url.href)
    }
  }

  async #send(
    input: { from: string; to: string },
    type: string,
    payload: Json,
  ): Promise<{ messageId: string }> {
    const data = await this.#post(`${metaId(input.from)}/messages`, {
      messaging_product: 'whatsapp',
      ...recipient(input.to),
      type,
      [type]: payload,
    })
    const messageId = Array.isArray(data.messages) ? asText(asObject(data.messages[0]).id) : null
    if (!messageId) throw unexpectedAnswer(true)
    return { messageId }
  }

  #get(path: string, fields?: string): Promise<Json> {
    return this.#call({ path, ...(fields ? { query: { fields } } : {}) })
  }

  #post(path: string, body?: Json): Promise<Json> {
    return this.#call({ path, method: 'POST', ...(body ? { body } : {}) })
  }

  #call(request: Pick<GraphRequest, 'path' | 'query' | 'body' | 'method'>): Promise<Json> {
    return callGraph({
      ...request,
      fetch: this.#fetch,
      version: this.#version,
      token: this.#token,
      secrets: [this.#token],
    })
  }
}

// Turns the one-time code from Facebook's signup window into the owner's access token.
export async function exchangeSignupCode(input: {
  code: string
  appId: string
  appSecret: string
  version: string
  fetch?: Fetch
}): Promise<string> {
  const data = await callGraph({
    fetch: input.fetch ?? fetch,
    version: checkVersion(input.version),
    path: 'oauth/access_token',
    query: { client_id: input.appId, client_secret: input.appSecret, code: input.code },
    secrets: [input.appSecret, input.code],
  })
  const token = asText(data.access_token)
  if (!token) throw unexpectedAnswer()
  return token
}
