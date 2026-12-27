'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { text } from '@/lib/text'

/** `retry` comes from Next's error page, which stays up until it is called. */
export function RetryButton(props: { className: string; retry?: () => void }) {
  const router = useRouter()
  const [trying, startTrying] = useTransition()
  return (
    <button
      type="button"
      className={props.className}
      aria-disabled={trying}
      onClick={() => startTrying(() => (props.retry ? props.retry() : router.refresh()))}
    >
      {text.results.retry}
    </button>
  )
}
