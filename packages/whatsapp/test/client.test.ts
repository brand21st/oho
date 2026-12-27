import { describe, expect, it, vi } from 'vitest'
import { exchangeSignupCode, MetaClient, MetaError, parseMediaUrl } from '../src/index.js'

const TOKEN = 'EAAsecretTOKEN1234567890abcdef'
const FROM = '106540352242922'
const TO = '+919847012345'
const CDN = 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1'

type Reply = Response | Error
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const sent = () => json({ messages: [{ id: 'wamid.1' }] })
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } })

function setup(...replies: Reply[]) {
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const reply = replies.shift()
    if (!reply) throw new Error('unexpected request')
    if (reply instanceof Error) throw reply
    return reply
  })
  const client = new MetaClient({ accessToken: TOKEN, version: 'v23.0', fetch })
  const call = (i = 0) => {
    const [url, init] = fetch.mock.calls[i] ?? []
    return {
      url: decodeURIComponent(String(url)),
      method: init?.method ?? 'GET',
      auth: new Headers(init?.headers).get('authorization'),
      init,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    }
  }
  return { client, fetch, call }
}

async function failure(promise: Promise<unknown>): Promise<MetaError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(MetaError)
  return error as MetaError
}

describe('sending', () => {
  it('sends text to a phone number', async () => {
    const { client, call } = setup(sent())
    await expect(client.sendText({ from: FROM, to: TO, body: 'Hello' })).resolves.toEqual({
      messageId: 'wamid.1',
    })
    expect(call()).toMatchObject({
      url: `https://graph.facebook.com/v23.0/${FROM}/messages`,
      method: 'POST',
      auth: `Bearer ${TOKEN}`,
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '919847012345',
        type: 'text',
        text: { body: 'Hello' },
      },
    })
  })

  it('sends to a user ID in its own field', async () => {
    const { client, call } = setup(sent())
    await client.sendText({ from: FROM, to: 'US.13491208655302741918', body: 'Hello' })
    expect(call().body).toMatchObject({ recipient: 'US.13491208655302741918' })
    expect(call().body).not.toHaveProperty('to')
  })

  it('sends a template, leaving out empty components', async () => {
    const { client, call } = setup(sent(), sent())
    const components = [
      { type: 'body' as const, parameters: [{ type: 'text' as const, text: 'Anu' }] },
    ]
    const template = { from: FROM, to: TO, name: 'booking_confirmed', language: 'en' }
    await client.sendTemplate({ ...template, components })
    await client.sendTemplate({ ...template, components: [] })
    expect(call(0).body.template).toEqual({
      name: 'booking_confirmed',
      language: { code: 'en' },
      components,
    })
    expect(call(1).body.template).toEqual({ name: 'booking_confirmed', language: { code: 'en' } })
  })

  it('sends a link button', async () => {
    const { client, call } = setup(sent())
    await client.sendLinkButton({
      from: FROM,
      to: TO,
      body: 'Book here',
      label: ' Book now ',
      url: 'https://x.test/b',
    })
    expect(call().body.interactive).toEqual({
      type: 'cta_url',
      body: { text: 'Book here' },
      action: {
        name: 'cta_url',
        parameters: { display_text: 'Book now', url: 'https://x.test/b' },
      },
    })
  })

  it('refuses bad input before calling Meta', async () => {
    const { client, fetch } = setup()
    const button = { from: FROM, to: TO, body: 'x', label: 'Book', url: 'https://x.test' }
    for (const attempt of [
      () => client.sendText({ from: '../me', to: TO, body: 'x' }),
      () => client.sendText({ from: FROM, to: '98470 12345', body: 'x' }),
      () => client.sendText({ from: FROM, to: '9847012345', body: 'x' }),
      () => client.sendText({ from: FROM, to: TO, body: ' ' }),
      () => client.sendText({ from: FROM, to: TO, body: 'x'.repeat(4097) }),
      () => client.sendLinkButton({ ...button, body: 'x'.repeat(1025) }),
      () => client.sendLinkButton({ ...button, label: '' }),
      () => client.sendLinkButton({ ...button, label: 'x'.repeat(21) }),
      () => client.sendLinkButton({ ...button, url: 'javascript:alert(1)' }),
      () => client.sendLinkButton({ ...button, url: 'x.test' }),
      () => client.phoneInfo('1?fields=x'),
      () => client.showTyping({ from: '../me', inboundMessageId: 'wamid.in' }),
      () => client.subscribeApp('../me'),
      () => client.requestContactSync('../me'),
      () => client.hasPaymentMethod('../me'),
      () => client.downloadMedia('me/accounts', 100),
    ]) {
      await expect(attempt()).rejects.toThrow(expect.objectContaining({ name: 'WhatsAppError' }))
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows typing for the message being answered', async () => {
    const { client, call } = setup(json({ success: true }))
    await client.showTyping({ from: FROM, inboundMessageId: 'wamid.in' })
    expect(call().body).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.in',
      typing_indicator: { type: 'text' },
    })
  })
})

describe('account', () => {
  it('reads the number', async () => {
    const { client, call } = setup(
      json({
        display_phone_number: '+91 98470 12345',
        verified_name: 'Sea View',
        is_on_biz_app: true,
      }),
      json({ display_phone_number: '+91 98470 12345' }),
    )
    await expect(client.phoneInfo(FROM)).resolves.toEqual({
      displayNumber: '+91 98470 12345',
      verifiedName: 'Sea View',
      onBusinessApp: true,
    })
    expect(call().url).toBe(
      `https://graph.facebook.com/v23.0/${FROM}?fields=display_phone_number,verified_name,is_on_biz_app`,
    )
    await failure(setup(json({})).client.phoneInfo(FROM))
    await expect(client.phoneInfo(FROM)).resolves.toMatchObject({
      verifiedName: '',
      onBusinessApp: false,
    })
  })

  it('subscribes to webhooks, and fails if Meta says it did not work', async () => {
    const { client, call } = setup(json({ success: true }), json({ success: false }))
    await client.subscribeApp('123')
    expect(call()).toMatchObject({
      url: 'https://graph.facebook.com/v23.0/123/subscribed_apps',
      method: 'POST',
    })
    await failure(client.subscribeApp('123'))
  })

  it('asks for the contact list', async () => {
    const { client, call } = setup(json({ request_id: 'r' }))
    await client.requestContactSync(FROM)
    expect(call()).toMatchObject({
      url: `https://graph.facebook.com/v23.0/${FROM}/smb_app_data`,
      method: 'POST',
      body: { messaging_product: 'whatsapp', sync_type: 'smb_app_state_sync' },
    })
  })

  it('tells apart a payment method, none, and no answer', async () => {
    const hidden = json({ error: { message: 'Does not exist', code: 100, error_subcode: 33 } }, 400)
    const denied = json({ error: { message: 'No permission', code: 200 } }, 403)
    const { client } = setup(
      json({ id: '1', primary_funding_id: '55' }),
      json({ id: '1' }),
      json({ id: '1', primary_funding_id: '0' }),
      denied,
      hidden,
      json({ error: { message: 'Expired', code: 190 } }, 401),
    )
    await expect(client.hasPaymentMethod('1')).resolves.toBe(true)
    await expect(client.hasPaymentMethod('1')).resolves.toBe(false)
    await expect(client.hasPaymentMethod('1')).resolves.toBe(false)
    await expect(client.hasPaymentMethod('1')).resolves.toBeNull()
    await expect(client.hasPaymentMethod('1')).resolves.toBeNull()
    expect((await failure(client.hasPaymentMethod('1'))).reason).toBe('token')
  })
})

describe('errors', () => {
  const send = (reply: Reply) => {
    const { client } = setup(reply)
    return failure(client.sendText({ from: FROM, to: TO, body: 'private words' }))
  }
  const meta = (code: number, status: number, extra = {}) =>
    json({ error: { message: `(#${code}) Problem`, code, ...extra } }, status)

  it('keeps what Meta said', async () => {
    const error = await send(
      meta(131026, 400, {
        error_subcode: 7,
        fbtrace_id: 'T1',
        error_data: { details: 'Not on WhatsApp' },
      }),
    )
    expect(error).toMatchObject({
      httpStatus: 400,
      code: 131026,
      subcode: 7,
      traceId: 'T1',
      reason: 'recipient',
      retryable: false,
    })
    expect(error.message).toContain('Not on WhatsApp')
  })

  it.each([
    ['429', new Response('', { status: 429 })],
    ['500', new Response('<html>', { status: 500 })],
    ['no connection', new TypeError('fetch failed')],
    ['a timeout', new DOMException('timed out', 'TimeoutError')],
    ['a rate limit sent as 400', meta(130429, 400)],
    ['a temporary error', meta(131000, 500)],
    ['a new error Meta calls temporary', meta(999999, 400, { is_transient: true })],
  ])('may be retried: %s', async (_name, reply) => {
    expect((await send(reply)).retryable).toBe(true)
  })

  it.each([
    ['invalid number', meta(131026, 400), 'recipient'],
    ['paused template', meta(132015, 400), 'template'],
    ['paused template sent as 500', meta(132015, 500), 'template'],
    ['expired token', meta(190, 401), 'token'],
    ['no permission', meta(10, 403), 'permission'],
    ['closed reply window', meta(131047, 400), 'window_closed'],
    ['no payment method', meta(131042, 400), 'payment'],
    ['blocked account', meta(131031, 403), 'account_blocked'],
    ['bad request', meta(100, 400), 'invalid_request'],
    ['a redirect', redirect('https://attacker.test'), 'unknown'],
  ])('is not retried: %s', async (_name, reply, reason) => {
    expect(await send(reply)).toMatchObject({ retryable: false, reason })
  })

  it('does not suggest sending again once Meta accepted the message', async () => {
    expect((await send(json({}))).retryable).toBe(false)
    expect((await send(new Response('not json'))).retryable).toBe(false)
    const broken = new ReadableStream({
      pull(controller) {
        controller.error(new Error('connection lost'))
      },
    })
    expect(await send(new Response(broken))).toMatchObject({ httpStatus: 200, retryable: false })
  })

  it('says when a message may have gone out although the send failed', async () => {
    const lost = (code: string) => new TypeError('fetch failed', { cause: { code } })
    const maybe = [
      lost('UND_ERR_SOCKET'),
      lost('ECONNRESET'),
      new DOMException('timed out', 'TimeoutError'),
      new Response('<html>', { status: 502 }),
      json({}),
    ]
    for (const reply of maybe) expect((await send(reply)).maybeSent).toBe(true)

    const never = [
      lost('ECONNREFUSED'),
      lost('ENOTFOUND'),
      lost('UND_ERR_CONNECT_TIMEOUT'),
      meta(131026, 400),
      meta(131000, 500),
      new Response('', { status: 429 }),
    ]
    for (const reply of never) expect((await send(reply)).maybeSent).toBe(false)

    const { client } = setup(lost('ECONNRESET'))
    expect((await failure(client.phoneInfo(FROM))).maybeSent).toBe(false)
  })

  it('never follows a redirect and always has a time limit', async () => {
    const { client, fetch, call } = setup(sent(), json({ access_token: TOKEN }))
    await client.sendText({ from: FROM, to: TO, body: 'x' })
    await exchangeSignupCode({ code: 'c', appId: '1', appSecret: 's', version: 'v23.0', fetch })
    for (const i of [0, 1]) {
      expect(call(i).init?.redirect).toBe('manual')
      expect(call(i).init?.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('never shows the access token, even when Meta repeats it', async () => {
    const repeated = json(
      {
        error: {
          message: `Malformed access token ${TOKEN}`,
          code: 190,
          error_data: { details: `${encodeURIComponent(TOKEN)} Bearer ${TOKEN}` },
        },
      },
      401,
    )
    for (const reply of [repeated, new TypeError(`failed with ${TOKEN}`)]) {
      const error = await send(reply)
      const everything = [
        error.message,
        error.stack,
        JSON.stringify(error),
        String(error.cause),
      ].join()
      expect(everything).not.toContain(TOKEN)
      expect(everything).not.toContain('private words')
    }
    expect(JSON.stringify(setup().client)).not.toContain(TOKEN)
  })

  it('refuses an empty token or a wrong version', () => {
    expect(() => new MetaClient({ accessToken: '', version: 'v23.0' })).toThrow()
    for (const accessToken of [`${TOKEN}\n`, `${TOKEN} x`, 'ടോക്കൺ']) {
      expect(() => new MetaClient({ accessToken, version: 'v23.0' })).toThrow(/access token/)
    }
    expect(() => new MetaClient({ accessToken: TOKEN, version: '23' })).toThrow()
    expect(() => new MetaClient({ accessToken: TOKEN, version: 'v23.0/../x' })).toThrow()
  })
})

describe('downloadMedia', () => {
  const info = (extra = {}) => json({ url: CDN, mime_type: 'image/jpeg', file_size: 3, ...extra })

  it('downloads a file from Meta', async () => {
    const { client, call } = setup(
      info(),
      new Response('abc', { headers: { 'content-type': 'image/png' } }),
    )
    const file = await client.downloadMedia('123', 10)
    expect(file.body.toString()).toBe('abc')
    expect(file.contentType).toBe('image/png')
    expect(call(0).url).toBe('https://graph.facebook.com/v23.0/123')
    expect(call(1)).toMatchObject({
      url: CDN,
      auth: `Bearer ${TOKEN}`,
      init: { redirect: 'manual' },
    })
    expect(call(1).init?.signal).toBeInstanceOf(AbortSignal)
    expect(new Headers(call(1).init?.headers).get('user-agent')).toMatch(/^curl/)
    await failure(setup(json({})).client.downloadMedia('123', 10))
  })

  it.each([
    'https://attacker.test/collect',
    'https://fbsbx.com.attacker.test/x',
    'https://evilfbsbx.com/x',
    'http://lookaside.fbsbx.com/x',
    'https://user:pass@lookaside.fbsbx.com/x',
    'https://lookaside.fbsbx.com:8443/x',
    'https://169.254.169.254/x',
    'not a link',
  ])('refuses %s before sending the token', async (url) => {
    const { client, fetch } = setup(info({ url }))
    await expect(client.downloadMedia('123', 10)).rejects.toThrow(
      expect.objectContaining({ code: 'UNSAFE_MEDIA_LINK' }),
    )
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('checks every redirect', async () => {
    const ok = setup(info(), redirect('https://scontent.xx.fbcdn.net/v/1'), new Response('ok'))
    expect((await ok.client.downloadMedia('123', 10)).body.toString()).toBe('ok')

    const bad = setup(info(), redirect('/next'), redirect('https://attacker.test/collect'))
    await expect(bad.client.downloadMedia('123', 10)).rejects.toThrow(
      expect.objectContaining({ code: 'UNSAFE_MEDIA_LINK' }),
    )
    expect(bad.fetch).toHaveBeenCalledTimes(3)

    const hop = () => redirect('https://lookaside.fbsbx.com/next')
    const loop = setup(info(), hop(), hop(), hop(), hop(), hop())
    await failure(loop.client.downloadMedia('123', 10))
    expect(loop.fetch).toHaveBeenCalledTimes(5)
  })

  it('stops at the size limit, whatever size Meta claims', async () => {
    const tooLarge = expect.objectContaining({ code: 'MEDIA_TOO_LARGE' })
    const claimed = setup(info({ file_size: '11' }))
    await expect(claimed.client.downloadMedia('123', 10)).rejects.toThrow(tooLarge)
    expect(claimed.fetch).toHaveBeenCalledTimes(1)

    const header = setup(info(), new Response('abc', { headers: { 'content-length': '999' } }))
    await expect(header.client.downloadMedia('123', 10)).rejects.toThrow(tooLarge)

    const silent = setup(info({ file_size: undefined }), new Response('x'.repeat(11)))
    await expect(silent.client.downloadMedia('123', 10)).rejects.toThrow(tooLarge)

    const exact = setup(info(), new Response('x'.repeat(10)))
    expect((await exact.client.downloadMedia('123', 10)).body.length).toBe(10)
    await expect(setup().client.downloadMedia('123', Number.NaN)).rejects.toThrow(RangeError)
  })

  it('treats a web page, a server error or a lost connection as worth trying again', async () => {
    const page = new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
    for (const reply of [page, new Response('', { status: 500 }), new TypeError('fetch failed')]) {
      const { client } = setup(info(), reply)
      expect((await failure(client.downloadMedia('123', 10))).retryable).toBe(true)
    }
    const { client } = setup(info(), new Response('', { status: 404 }))
    expect((await failure(client.downloadMedia('123', 10))).retryable).toBe(false)
  })
})

it('parseMediaUrl resolves a relative redirect and ignores letter case', () => {
  expect(parseMediaUrl('/other', CDN).href).toBe('https://lookaside.fbsbx.com/other')
  expect(parseMediaUrl('https://MMG.WHATSAPP.NET/x').hostname).toBe('mmg.whatsapp.net')
})

describe('exchangeSignupCode', () => {
  const input = { code: 'one-time-code', appId: '42', appSecret: 'app-s3cret/+', version: 'v23.0' }

  it('returns the access token', async () => {
    const { fetch } = setup(json({ access_token: TOKEN }))
    await expect(exchangeSignupCode({ ...input, fetch })).resolves.toBe(TOKEN)
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.origin + url.pathname).toBe('https://graph.facebook.com/v23.0/oauth/access_token')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: '42',
      client_secret: input.appSecret,
      code: input.code,
    })
  })

  it('fails without showing the secret or the code', async () => {
    const said = `Bad ${input.appSecret} ${encodeURIComponent(input.appSecret)} ${input.code}`
    for (const reply of [
      json({ error: { message: said, code: 100 } }, 400),
      new TypeError(said),
      json({}),
    ]) {
      const { fetch } = setup(reply)
      const error = await failure(exchangeSignupCode({ ...input, fetch }))
      for (const secret of [input.appSecret, encodeURIComponent(input.appSecret), input.code]) {
        expect(`${error.stack}${JSON.stringify(error)}`).not.toContain(secret)
      }
    }
  })
})
