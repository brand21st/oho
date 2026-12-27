import type { SupabaseClient, AuthError as SupabaseError } from '@supabase/supabase-js'
import { type AuthClient, AuthError, type AuthProblem, type Session, safePath } from './types'

const PROBLEMS: Record<string, AuthProblem> = {
  invalid_credentials: 'wrong_details',
  email_address_invalid: 'wrong_details',
  validation_failed: 'wrong_details',
  email_not_confirmed: 'not_confirmed',
  weak_password: 'weak_password',
  same_password: 'weak_password',
  otp_expired: 'link_expired',
  session_not_found: 'link_expired',
  session_expired: 'link_expired',
  over_request_rate_limit: 'too_many',
  over_email_send_rate_limit: 'too_many',
}
export function problemOf({ name, code }: Pick<SupabaseError, 'name' | 'code'>): AuthProblem {
  if (name === 'AuthRetryableFetchError') return 'offline'
  if (name === 'AuthSessionMissingError') return 'link_expired'
  return PROBLEMS[code ?? ''] ?? 'unknown'
}
const check = (error: SupabaseError | null) => {
  if (error) throw new AuthError(problemOf(error))
}
const sessionOf = (
  session: { access_token: string; user: { email?: string } } | null,
): Session | null =>
  session && { accessToken: session.access_token, email: session.user.email ?? '' }

/** Tells other tabs that a sign-in ended because someone signed out. */
const SIGNED_OUT = 'easybook.signed-out'

export function supabaseAuth({ auth }: Pick<SupabaseClient, 'auth'>): AuthClient {
  const here = (path: string) => window.location.origin + path
  return {
    kind: 'supabase',
    async session(fresh = false) {
      const { data } = fresh ? await auth.refreshSession() : await auth.getSession()
      return sessionOf(data.session)
    },
    onChange(listener) {
      const { data } = auth.onAuthStateChange((event, session) => {
        if (session) localStorage.removeItem(SIGNED_OUT)
        const ranOut = event === 'SIGNED_OUT' && !localStorage.getItem(SIGNED_OUT)
        listener(sessionOf(session), ranOut)
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      check((await auth.signInWithPassword({ email, password })).error)
    },
    async signUp(email, password, returnTo) {
      const options = { emailRedirectTo: here(safePath(returnTo)) }
      const { data, error } = await auth.signUp({ email, password, options })
      check(error)
      return data.session ? 'signed_in' : 'confirm_email'
    },
    /** Says nothing about whether the email has an account, also when asked too often. */
    async sendReset(email) {
      const { error } = await auth.resetPasswordForEmail(email, {
        redirectTo: here('/reset-password'),
      })
      if (error && problemOf(error) === 'offline') throw new AuthError('offline')
    },
    async setPassword(password) {
      check((await auth.updateUser({ password })).error)
    },
    async signOut() {
      localStorage.setItem(SIGNED_OUT, '1')
      await auth.signOut({ scope: 'local' })
    },
  }
}
