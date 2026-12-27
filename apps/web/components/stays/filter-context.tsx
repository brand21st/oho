'use client'

import { useRouter } from 'next/navigation'
import { createContext, type ReactNode, useContext, useOptimistic, useTransition } from 'react'
import { type Search, staysPath } from '@/lib/search'

interface Filters {
  /** What the visitor chose, already before its stays arrive. */
  search: Search
  loading: boolean
  apply(change: Partial<Search>): void
}
const FilterContext = createContext<Filters | null>(null)

/** The address holds the filters, so links can be shared and Back undoes one choice at a time. */
export function FilterProvider({ search, children }: { search: Search; children: ReactNode }) {
  const router = useRouter()
  const [chosen, setChosen] = useOptimistic(search)
  const [loading, startLoading] = useTransition()

  const apply = (change: Partial<Search>) => {
    const next = { ...chosen, page: 1, ...change }
    startLoading(() => {
      setChosen(next)
      router.push(staysPath(next), { scroll: false })
    })
  }
  return <FilterContext value={{ search: chosen, loading, apply }}>{children}</FilterContext>
}

export function useFilters(): Filters {
  const filters = useContext(FilterContext)
  if (!filters) throw new Error('useFilters needs a FilterProvider')
  return filters
}

/** Dims the stays while new ones load, so a choice always gets an answer at once. */
export function Results({ children }: { children: ReactNode }) {
  const { loading } = useFilters()
  return (
    <div
      aria-busy={loading}
      className={`motion-safe:transition-opacity motion-safe:duration-200 ${loading ? 'opacity-45' : ''}`}
    >
      {children}
    </div>
  )
}
