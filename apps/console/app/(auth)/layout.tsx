import type { ReactNode } from 'react'
import { Brand } from '@/components/brand'
import { auth } from '@/lib/auth'
import { text } from '@/lib/text'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {auth.kind === 'development' && (
        <p className="bg-ink-deep px-5 py-2 text-center text-sm text-white">
          {text.auth.development}
        </p>
      )}
      <main className="mx-auto grid max-w-md gap-6 px-5 py-8 sm:py-16">
        <Brand />
        {children}
      </main>
    </>
  )
}
