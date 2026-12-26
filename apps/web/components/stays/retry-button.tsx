'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { text } from '@/lib/text'

export function RetryButton({ className }: { className: string }) {
  const router = useRouter()
  const [trying, startTrying] = useTransition()
  return (
    <button
      type="button"
      className={className}
      aria-disabled={trying}
      onClick={() => startTrying(() => router.refresh())}
    >
      {text.results.retry}
    </button>
  )
}
