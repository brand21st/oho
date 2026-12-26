import { BRAND } from '@easybook/contracts'
import Link from 'next/link'

/** `short` leaves only the key tag on phones, where the search needs the room. */
export function BrandLink({ short = false }: { short?: boolean }) {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 min-w-8 items-center gap-2 font-display text-xl font-bold tracking-tight"
    >
      <svg viewBox="0 0 22 14" className="h-4 w-6 text-marigold" aria-hidden="true">
        <path
          d="M7 0h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7A7 7 0 0 1 7 0Zm0 4.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z"
          fill="currentColor"
          fillRule="evenodd"
        />
      </svg>
      <span className={short ? 'max-sm:sr-only' : ''}>{BRAND.name}</span>
    </Link>
  )
}
