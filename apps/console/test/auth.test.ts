import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, expect, test, vi } from 'vitest'
import { developmentAuth } from '@/lib/auth/development'
import { missingSignIn } from '@/lib/auth/settings'
import { supabaseAuth } from '@/lib/auth/supabase'
import { AuthError, safePath } from '@/lib/auth/types'

afterEach(() => vi.unstubAllGlobals())

const client = (methods: object) =>
  supabaseAuth({ auth: methods } as unknown as Pick<SupabaseClient, 'auth'>)
const failing = (error: object) => async () => ({ data: { session: null }, error })

test.each([
  [{ code: 'invalid_credentials' }, 'wrong_details'],
  [{ code: 'email_not_confirmed' }, 'not_confirmed'],
  [{ code: 'weak_password' }, 'weak_password'],
  [{ code: 'over_request_rate_limit' }, 'too_many'],
  [{ name: 'AuthRetryableFetchError' }, 'offline'],
  [{ code: 'something_new' }, 'unknown'],
])('a Supabase problem %o becomes %s', async (error, problem) => {
  const auth = client({ signInWithPassword: failing(error) })
  await expect(auth.signIn('a@x.in', 'password')).rejects.toEqual(new AuthError(problem as never))
})

test('an old or used reset link says so', async () => {
  const auth = client({ updateUser: failing({ name: 'AuthSessionMissingError' }) })
  await expect(auth.setPassword('new password')).rejects.toMatchObject({ problem: 'link_expired' })
})

test('asking for a reset link never tells whether the email has an account', async () => {
  vi.stubGlobal('window', { location: { origin: 'https://app.test' } })
  const ask = vi.fn(async (_email: string, _options: object) => ({ error: null as object | null }))
  const auth = client({ resetPasswordForEmail: ask })
  await auth.sendReset('known@x.in')
  expect(ask).toHaveBeenCalledWith('known@x.in', { redirectTo: 'https://app.test/reset-password' })
  ask.mockResolvedValue({ error: { code: 'over_email_send_rate_limit' } })
  await expect(auth.sendReset('known@x.in')).resolves.toBeUndefined()
  ask.mockResolvedValue({ error: { name: 'AuthRetryableFetchError' } })
  await expect(auth.sendReset('known@x.in')).rejects.toMatchObject({ problem: 'offline' })
})

test('signing up says when the email must be confirmed, and returns inside this app', async () => {
  vi.stubGlobal('window', { location: { origin: 'https://app.test' } })
  const signUp = vi.fn(async () => ({ data: { session: null }, error: null }))
  expect(await client({ signUp }).signUp('a@x.in', 'password', '//evil.test')).toBe('confirm_email')
  expect(signUp).toHaveBeenCalledWith(
    expect.objectContaining({ options: { emailRedirectTo: 'https://app.test/' } }),
  )
})

test.each([
  ['/join/x', '/join/x'],
  ['/app/1/rooms?edit=2', '/app/1/rooms?edit=2'],
  ['https://evil.test', '/'],
  ['//evil.test', '/'],
  ['/\\evil.test', '/'],
  ['/\t/evil.test', '/'],
  ['/.//evil.test', '/'],
  ['/x/..//evil.test', '/'],
  [null, '/'],
])('after signing in, %j leads to %s', (given, path) => {
  expect(safePath(given)).toBe(path)
})

test('a sign-in that ran out is told apart from signing out, also in other tabs', async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  })
  type Listener = (event: string, session: object | null) => void
  const tabs: Listener[] = []
  const tell = (event: string, session: object | null) => {
    for (const listener of tabs) listener(event, session)
  }
  const open = () =>
    client({
      onAuthStateChange(listener: Listener) {
        tabs.push(listener)
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signOut: async () => tell('SIGNED_OUT', null),
    })
  const [one, two] = [open(), open()]
  const seen = vi.fn()
  two.onChange(seen)
  const session = { access_token: 't', user: { email: 'a@x.in' } }
  tell('SIGNED_IN', session)
  tell('SIGNED_OUT', null)
  tell('SIGNED_IN', session)
  await one.signOut()
  const person = { accessToken: 't', email: 'a@x.in' }
  expect(seen.mock.calls).toEqual([
    [person, false],
    [null, true],
    [person, false],
    [null, false],
  ])
})

test('the development sign-in lasts until it runs out or someone signs out', async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  })
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
  let expiresAt = new Date(Date.now() + 1000).toISOString()
  vi.stubGlobal('fetch', async () => Response.json({ accessToken: 'token', expiresAt }))
  const auth = developmentAuth()
  const seen = vi.fn()
  auth.onChange(seen)
  await expect(auth.signIn('a@x.in', 'short')).rejects.toMatchObject({ problem: 'wrong_details' })
  await auth.signIn('a@x.in', 'long enough')
  expect(await auth.session()).toEqual({ accessToken: 'token', email: 'a@x.in' })
  await auth.signOut()
  expect(seen.mock.calls).toEqual([
    [{ accessToken: 'token', email: 'a@x.in' }, false],
    [null, false],
  ])
  expiresAt = new Date(Date.now() - 1000).toISOString()
  await auth.signIn('a@x.in', 'long enough')
  expect(await auth.session()).toBeNull()
})

test('a build without any sign-in names what is missing', () => {
  expect(missingSignIn({ NEXT_PUBLIC_SUPABASE_URL: 'https://x' })).toContain(
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  )
  expect(missingSignIn({ NEXT_PUBLIC_DEV_SIGN_IN: '1' })).toBeNull()
  expect(
    missingSignIn({ NEXT_PUBLIC_SUPABASE_URL: 'x', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'y' }),
  ).toBeNull()
})
