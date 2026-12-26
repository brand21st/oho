'use client'

import type { FilterCounts } from '@easybook/contracts'
import { SlidersHorizontal, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { filterCount } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { useFilters } from './filter-context'
import { ClearFilters, FilterPanel } from './filter-panel'

/** Phones and tablets: a button that stays in reach, and the filters on a sheet of their own. */
export function FilterSheet({ counts, total }: { counts: FilterCounts; total: number }) {
  const { search, loading } = useFilters()
  const sheet = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const title = useId()
  const on = filterCount(search)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => {
          flushSync(() => setOpen(true))
          sheet.current?.showModal()
        }}
        className="filter-button fixed bottom-5 left-1/2 z-20 inline-flex min-h-13 -translate-x-1/2 items-center gap-2.5 rounded-full bg-ink px-6 text-lg font-semibold text-paper shadow-[0_10px_30px_-8px_rgb(11_39_29/0.6)]"
      >
        <SlidersHorizontal className="size-5" aria-hidden="true" />
        {on > 0 ? fill(text.filters.titleCount, { count: on }) : text.filters.title}
      </button>
      <dialog
        ref={sheet}
        aria-labelledby={title}
        onClose={() => setOpen(false)}
        className="filter-sheet"
      >
        {open && (
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-2 border-b border-mist py-2 pr-2 pl-5">
              <h2 id={title} className="grow text-2xl font-semibold tracking-tight">
                {text.filters.title}
              </h2>
              <ClearFilters />
              <button
                type="button"
                aria-label={text.filters.close}
                onClick={() => sheet.current?.close()}
                className="grid size-11 place-items-center rounded-full hover:bg-mist"
              >
                <X className="size-6" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 grow overflow-y-auto overscroll-contain px-5">
              <FilterPanel counts={counts} />
            </div>
            <div className="border-t border-mist p-3">
              <button
                type="button"
                onClick={() => sheet.current?.close()}
                className={`min-h-13 w-full rounded-md bg-ink text-lg font-semibold text-paper motion-safe:transition-opacity ${loading ? 'opacity-70' : ''}`}
              >
                {fill(total === 1 ? text.filters.showOne : text.filters.show, { count: total })}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
