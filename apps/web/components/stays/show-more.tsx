'use client'

import { text } from '@/lib/text'
import { useFilters } from './filter-context'

export function ShowMore({ page, className }: { page: number; className: string }) {
  const { apply, loading } = useFilters()
  return (
    <button
      type="button"
      aria-disabled={loading}
      onClick={() => !loading && apply({ page })}
      className={className}
    >
      {text.results.more}
    </button>
  )
}
