'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { useSession } from '@/components/session'
import { TextField } from '@/components/ui/form'
import { MIN_PASSWORD, safePath } from '@/lib/auth'
import { text } from '@/lib/text'

export const linkClass =
  'inline-flex min-h-11 items-center font-semibold underline underline-offset-4'

/** Where to go after signing in. Leaves at once for someone who is signed in already. */
export function useReturn(): { next: string; query: string } {
  const next = safePath(useSearchParams().get('next'))
  const session = useSession()
  const router = useRouter()
  useEffect(() => {
    if (session) router.replace(next)
  }, [session, next, router])
  return { next, query: next === '/' ? '' : `?next=${encodeURIComponent(next)}` }
}

export function EmailField() {
  return <TextField label={text.auth.email} name="email" type="email" autoComplete="email" />
}

export function PasswordField({ isNew = false }: { isNew?: boolean }) {
  return (
    <TextField
      label={isNew ? text.auth.newPassword : text.auth.password}
      name="password"
      type="password"
      hint={isNew ? text.auth.passwordHint : undefined}
      title={text.auth.weak_password}
      pattern={isNew ? `.{${MIN_PASSWORD},}` : undefined}
      autoComplete={isNew ? 'new-password' : 'current-password'}
    />
  )
}
