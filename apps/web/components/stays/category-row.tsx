'use client'

import { STAY_CATEGORIES, type StayCategory } from '@easybook/contracts'
import { Check, LayoutGrid } from 'lucide-react'
import Image from 'next/image'
import Link, { useLinkStatus } from 'next/link'
import { useLayoutEffect, useRef } from 'react'
import { type Search, searchQuery } from '@/lib/search'
import { text } from '@/lib/text'

const PHOTOS: Record<StayCategory, string> = {
  sea_view: '/demo/goa-beach-huts.jpg',
  mountain_view: '/demo/manali-green-windows.jpg',
  water_view: '/demo/alappuzha-water-cottages.jpg',
  pool: '/demo/rishikesh-forest-pool.jpg',
  heritage: '/demo/jaipur-painted-courtyard.jpg',
  garden: '/demo/common-garden-walk.jpg',
}

/** Round photos like a row of stories. Each one filters the list and keeps the rest of the search. */
export function CategoryRow({ search }: { search: Search }) {
  const row = useRef<HTMLUListElement>(null)

  // On a phone the chosen circle can be past the edge when someone opens a shared link.
  useLayoutEffect(() => {
    const list = row.current
    const chosen = list?.querySelector('[aria-current]')?.parentElement
    if (!list || !chosen) return
    const left = chosen.offsetLeft - (list.clientWidth - chosen.clientWidth) / 2
    list.scrollTo({ left, behavior: 'instant' })
  }, [])

  return (
    <nav aria-label={text.categories.label} className="-mx-4 mt-6 sm:mx-0 sm:mt-8">
      <ul ref={row} className="story-row relative gap-3 px-4 py-2 sm:gap-6 sm:px-1">
        {[null, ...STAY_CATEGORIES].map((category) => {
          const active = search.category === category
          return (
            <li key={category ?? 'all'} className="shrink-0">
              <Link
                href={`/${searchQuery({ ...search, category })}`}
                scroll={false}
                aria-current={active ? 'true' : undefined}
                className="group flex w-18 flex-col items-center gap-1.5 rounded-lg text-center sm:w-24"
              >
                <span className="relative grid size-18 place-items-center motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-active:scale-95 sm:size-23">
                  <Ring active={active} />
                  <span className="relative grid size-15 place-items-center overflow-hidden rounded-full bg-ink text-paper sm:size-20">
                    {category ? (
                      <Image
                        src={PHOTOS[category]}
                        alt=""
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    ) : (
                      <LayoutGrid className="size-6" aria-hidden="true" />
                    )}
                  </span>
                  {active && (
                    <span className="absolute right-0 bottom-0 grid size-6 place-items-center rounded-full border-2 border-paper bg-ink text-paper">
                      <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span
                  className={`text-sm leading-tight ${active ? 'font-semibold text-ink' : 'font-medium text-leaf group-hover:text-ink'}`}
                >
                  {category ? text.categories[category] : text.categories.all}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** Breaks into turning dashes while its stays load, as a story does. */
function Ring({ active }: { active: boolean }) {
  const { pending } = useLinkStatus()
  return (
    <svg
      viewBox="0 0 100 100"
      className={`absolute inset-0 size-full ${active ? 'text-ink' : 'text-marigold'} ${pending ? 'story-loading' : ''}`}
      aria-hidden="true"
    >
      <circle
        cx="50"
        cy="50"
        r="47.5"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 5 : 3}
      />
    </svg>
  )
}
