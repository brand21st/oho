import {
  type AuthClient,
  AuthError,
  MIN_PASSWORD,
  type Session,
  type SessionListener,
} from './types'

const KEY = 'easybook.development-session'

/** For work on this computer: any password works. The API refuses it in production. */
export function developmentAuth(): AuthClient {
  const listeners = new Set<SessionListener>()

  function read(): Session | null {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      return saved && Date.parse(saved.expiresAt) > Date.now()
        ? { accessToken: saved.accessToken, email: saved.email }
        : null
    } catch {
      return null
    }
  }
  function tell(listener: SessionListener) {
    const session = read()
    listener(session, !session && localStorage.getItem(KEY) !== null)
  }
  const changed = () => listeners.forEach(tell)
  async function signIn(email: string, password: string) {
    if (password.length < MIN_PASSWORD) throw new AuthError('wrong_details')
    const response = await fetch('/api/dev/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => {
      throw new AuthError('offline')
    })
    if (!response.ok) throw new AuthError(response.status === 422 ? 'wrong_details' : 'unknown')
    localStorage.setItem(KEY, JSON.stringify({ ...(await response.json()), email }))
    changed()
  }
  return {
    kind: 'development',
    session: async () => read(),
    onChange(listener) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === KEY || event.key === null) tell(listener)
      }
      listeners.add(listener)
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', onStorage)
      }
    },
    signIn,
    async signUp(email, password) {
      if (password.length < MIN_PASSWORD) throw new AuthError('weak_password')
      await signIn(email, password)
      return 'signed_in'
    },
    sendReset: async () => {},
    async setPassword(password) {
      if (password.length < MIN_PASSWORD) throw new AuthError('weak_password')
      if (!read()) throw new AuthError('link_expired')
    },
    async signOut() {
      localStorage.removeItem(KEY)
      changed()
    },
  }
}
