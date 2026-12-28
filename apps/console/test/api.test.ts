import { afterEach, expect, test, vi } from 'vitest'
import { createApi } from '@/lib/api'

afterEach(() => vi.unstubAllGlobals())

const answers = (...list: (Response | Error)[]) => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => {
    const next = list.shift()
    if (!next || next instanceof Error) throw next ?? new Error('Asked too often')
    return next
  })
  vi.stubGlobal('fetch', send)
  return send
}
const session = vi.fn(async (fresh?: boolean) => ({
  accessToken: fresh ? 'new' : 'old',
  email: 'a@x.in',
}))
const api = createApi({ session })
const refused = () =>
  Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }, { status: 401 })
const tokens = (send: ReturnType<typeof answers>) =>
  send.mock.calls.map(([, init]) => (init.headers as Record<string, string>).authorization)

test('sends the login, the business and the values', async () => {
  const send = answers(Response.json({ id: 1 }))
  const options = { method: 'POST', body: { name: 'A' }, businessId: 'b1' } as const
  expect(await api('properties', options)).toEqual({ id: 1 })
  expect(send).toHaveBeenCalledWith('/api/properties', {
    method: 'POST',
    headers: {
      authorization: 'Bearer old',
      'x-tenant-id': 'b1',
      'content-type': 'application/json',
    },
    body: '{"name":"A"}',
  })
})

test('an answer without content is fine', async () => {
  answers(new Response(null, { status: 204 }))
  expect(await api('photos/1', { method: 'DELETE' })).toBeUndefined()
})

test('a refused request keeps its code, message and details', async () => {
  const error = { code: 'VALIDATION_FAILED', message: 'Check', details: [{ field: 'name' }] }
  answers(Response.json({ error }, { status: 422 }))
  await expect(api('me')).rejects.toMatchObject({ status: 422, ...error })
})

test('no connection, or no API behind the website, is OFFLINE', async () => {
  answers(new Error('down'), new Response('Internal Server Error', { status: 500 }))
  await expect(api('me')).rejects.toMatchObject({ code: 'OFFLINE' })
  await expect(api('me')).rejects.toMatchObject({ code: 'OFFLINE', status: 500 })
})

test('an old login is renewed once, never twice', async () => {
  const good = answers(refused(), Response.json({ ok: true }))
  expect(await api('me')).toEqual({ ok: true })
  expect(tokens(good)).toEqual(['Bearer old', 'Bearer new'])
  const bad = answers(refused(), refused())
  await expect(api('me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  expect(bad).toHaveBeenCalledTimes(2)
})
