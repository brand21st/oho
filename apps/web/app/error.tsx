'use client'

import { StaysError } from '@/components/stays/stays-message'

export default function ErrorPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-8">
      <StaysError />
    </main>
  )
}
