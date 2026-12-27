import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { DevSignIn } from '../src/identity/dev-sign-in.js'
import { signToken, startTestApp, type TestApp } from './helpers.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp({ demo: false, devSignIn: true })
})
afterAll(() => app?.close())

const signIn = (email: string) => app.send('POST', '/api/dev/sign-in', { body: { email } })

test('is not there unless it is turned on', async () => {
  const normal = await startTestApp({ demo: false })
  const { status } = await normal.send('POST', '/api/dev/sign-in', { body: { email: 'a@x.in' } })
  await normal.close()
  expect(status).toBe(404)
})

test('an email is one person, however it is typed', async () => {
  const first = await signIn('A@x.in')
  expect(first.status).toBe(200)
  const token = first.body.accessToken
  expect((await app.send('GET', '/api/me', { token })).body.email).toBe('a@x.in')
  await app.send('POST', '/api/tenants', { token, body: { name: 'Mine' } })
  const again = (await signIn(' a@x.in')).body.accessToken
  const other = (await signIn('b@x.in')).body.accessToken
  const total = async (t: string) =>
    (await app.send('GET', '/api/me', { token: t })).body.businesses.length
  expect([await total(again), await total(other)]).toEqual([1, 0])
  expect(new Date(first.body.expiresAt).getTime() - app.now().getTime()).toBe(12 * 3_600_000)
})

test('refuses keys that are not its own, and things that are not emails', async () => {
  expect((await app.send('GET', '/api/me', { token: await signToken('x') })).status).toBe(401)
  const stranger = await (await DevSignIn.create()).sign('a@x.in', app.now())
  expect((await app.send('GET', '/api/me', { token: stranger.accessToken })).status).toBe(401)
  expect((await signIn('nobody')).status).toBe(422)
})

test('with a key file, people stay signed in after a restart', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'easybook-key-'))
  const file = join(folder, 'new', 'key.json')
  const first = await DevSignIn.create(file)
  const second = await DevSignIn.create(file)
  const { accessToken } = await first.sign('a@x.in', new Date())
  const [head] = accessToken.split('.')
  const header = JSON.parse(Buffer.from(head as string, 'base64url').toString())
  await expect(second.keySet(header, { payload: '', signature: '' })).resolves.toBeDefined()
  await expect(
    (await DevSignIn.create()).keySet(header, { payload: '', signature: '' }),
  ).rejects.toThrow()
  await rm(folder, { recursive: true })
})
