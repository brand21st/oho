'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, Suspense, useState } from 'react'
import { Toaster } from 'sonner'
import { KeepSending, SessionProvider } from '@/components/session'
import { Loading } from '@/components/ui/state'
import { ApiError } from '@/lib/api'

export function Providers({ children }: { children: ReactNode }) {
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            // An answer from the API stays the same when asked again. Only a lost one is retried.
            retry: (times, error) =>
              times < 2 && error instanceof ApiError && error.code === 'OFFLINE',
            networkMode: 'always',
          },
        },
      }),
  )
  return (
    <QueryClientProvider client={queries}>
      <KeepSending />
      <SessionProvider>
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </SessionProvider>
      <Toaster
        position="bottom-center"
        toastOptions={{
          style: {
            background: 'var(--color-ink-deep)',
            color: 'var(--color-white)',
            border: 0,
            fontFamily: 'var(--font-sans)',
            fontSize: '1rem',
          },
        }}
        mobileOffset={{ bottom: 88 }}
      />
    </QueryClientProvider>
  )
}
