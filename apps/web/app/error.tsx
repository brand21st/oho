'use client'

import { StaysError } from '@/components/stays/stays-message'

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-8">
      <StaysError retry={retry} />
    </main>
  )
}
