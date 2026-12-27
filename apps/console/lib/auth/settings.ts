/** A build without a way to sign in would be useless, so it stops and says what is missing. */
export function missingSignIn(env: Record<string, string | undefined>): string | null {
  if (env.NEXT_PUBLIC_DEV_SIGN_IN === '1') return null
  const missing = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].filter(
    (name) => !env[name],
  )
  if (missing.length === 0) return null
  return `The console has no sign-in. Set ${missing.join(' and ')}. On this computer only, NEXT_PUBLIC_DEV_SIGN_IN=1 also works.`
}
