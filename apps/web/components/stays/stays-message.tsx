import Link from 'next/link'
import { stayText } from '@/lib/dates'
import { type Search, searchDates, staysPath } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { RetryButton } from './retry-button'

export const actionClass =
  'mt-5 inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-semibold text-paper hover:bg-ink-deep'

export function StaysEmpty({ search, today }: { search?: Search; today: string }) {
  const dates = search && searchDates(search)
  return (
    <div className="py-16" role="status">
      <p className="font-display text-2xl font-semibold">
        {dates ? text.results.emptyDatesTitle : text.results.emptyTitle}
      </p>
      <p className="mt-2 max-w-[50ch] text-leaf">
        {dates
          ? fill(text.results.emptyDatesBody, { dates: stayText(dates, today) })
          : text.results.emptyBody}
      </p>
      <div className="flex flex-wrap items-center gap-x-6">
        {dates && (
          <Link
            href={staysPath({ ...search, checkIn: null, checkOut: null, page: 1 })}
            className={actionClass}
          >
            {text.results.withoutDates}
          </Link>
        )}
        <Link
          href="/stays"
          className={
            dates
              ? 'mt-5 inline-flex min-h-12 items-center font-medium underline underline-offset-4'
              : actionClass
          }
        >
          {text.results.clear}
        </Link>
      </div>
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
