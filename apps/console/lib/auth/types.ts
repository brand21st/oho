export interface Session {
  accessToken: string
  email: string
}
export type AuthProblem =
  | 'wrong_details'
  | 'not_confirmed'
  | 'weak_password'
  | 'link_expired'
  | 'too_many'
  | 'offline'
  | 'unknown'

export class AuthError extends Error {
  override readonly name = 'AuthError'
  constructor(readonly problem: AuthProblem) {
    super(problem)
  }
}

export interface AuthClient {
  kind: 'supabase' | 'development'
  /** Refreshed when needed, and always with `fresh`. */
  session(fresh?: boolean): Promise<Session | null>
  /** Also called for changes in other tabs. Returns a way to stop. */
  onChange(listener: (session: Session | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, returnTo: string): Promise<'signed_in' | 'confirm_email'>
  sendReset(email: string): Promise<void>
  setPassword(password: string): Promise<void>
  /** On this device only. */
  signOut(): Promise<void>
}

export const MIN_PASSWORD = 8

const APP = 'http://app.invalid'
/** Only addresses inside this app, so a link cannot send someone elsewhere after they sign in. */
export function safePath(path: string | null): string {
  if (!path?.startsWith('/')) return '/'
  try {
    const url = new URL(path, APP)
    return url.origin === APP ? url.pathname + url.search : '/'
  } catch {
    return '/'
  }
}
