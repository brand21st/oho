'use client'

import type { Me } from '@easybook/contracts/console'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { Loading, LoadProblem } from '@/components/ui/state'
import { api } from '@/lib/api'
import { auth, type Session } from '@/lib/auth'
import { uploads } from '@/lib/use-uploads'

/** Undefined until the device has said whether someone is signed in. */
const SessionContext = createContext<Session | null | undefined>(undefined)
const MeContext = createContext<Me | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>()
  const queries = useQueryClient()
  const person = useRef<string | null>(null)
  useEffect(() => {
    const change = (next: Session | null, ranOut = false) => {
      // The page stays, so that nothing typed is lost. Saving says to sign in again.
      if (ranOut && person.current !== null) return
      const email = next?.email ?? null
      // Nobody may see what the last person had open.
      if (person.current !== null && person.current !== email) {
        queries.clear()
        uploads.clear()
      }
      person.current = email
      setSession(next)
    }
    auth.session().then(
      (session) => change(session),
      () => change(null),
    )
    return auth.onChange(change)
  }, [queries])
  return <SessionContext value={session}>{children}</SessionContext>
}

/** Photos go on being sent on every screen, but not after the tab is closed. */
export function KeepSending() {
  const queries = useQueryClient()
  useEffect(() => {
    uploads.onArrived = (id) => queries.refetchQueries({ queryKey: ['photos', id] })
    const ask = (event: BeforeUnloadEvent) => {
      if (uploads.isBusy()) event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [queries])
  return null
}
export const useSession = () => useContext(SessionContext)

/** Shows its content only to someone who is signed in. Others return here after signing in. */
export function SignedIn({ children }: { children: ReactNode }) {
  const session = useSession()
  const router = useRouter()
  const path = usePathname()
  const search = useSearchParams().toString()
  const wasSignedIn = useRef(false)
  useEffect(() => {
    if (session) wasSignedIn.current = true
    if (session !== null) return
    // After signing out, the next person starts at the beginning.
    const here = search ? `${path}?${search}` : path
    const next = wasSignedIn.current || here === '/' ? '' : `?next=${encodeURIComponent(here)}`
    router.replace(`/sign-in${next}`)
  }, [session, router, path, search])
  if (!session) return <Loading />
  return <WithMe key={session.email}>{children}</WithMe>
}

function WithMe({ children }: { children: ReactNode }) {
  const { data, error, refetch } = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('me') })
  if (data) return <MeContext value={data}>{children}</MeContext>
  return error ? <LoadProblem error={error} retry={refetch} /> : <Loading />
}

export function useMe(): Me {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe needs SignedIn around it')
  return me
}
