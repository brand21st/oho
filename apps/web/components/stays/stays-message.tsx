import Link from 'next/link'
import { text } from '@/lib/text'
import { RetryButton } from './retry-button'

export const actionClass =
  'mt-5 inline-flex min-h-12 items-center rounded-md bg-ink px-6 font-semibold text-paper hover:bg-ink-deep'

export function StaysEmpty() {
  return (
    <div className="py-16" role="status">
      <p className="font-display text-2xl font-semibold">{text.results.emptyTitle}</p>
      <p className="mt-2 max-w-[50ch] text-leaf">{text.results.emptyBody}</p>
      <Link href="/stays" className={actionClass}>
        {text.results.clear}
      </Link>
    </div>
  )
}

export function StaysError({ retry }: { retry?: () => void }) {
  return (
    <div className="py-16" role="alert">
      <p className="font-display text-2xl font-semibold">{text.results.errorTitle}</p>
      <p className="mt-2 max-w-[50ch] text-leaf">{text.results.errorBody}</p>
      <RetryButton retry={retry} className={actionClass} />
    </div>
  )
}
