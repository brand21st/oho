'use client'

import { STAY_CATEGORIES, type StayCategory } from '@easybook/contracts'
import { LayoutGrid } from 'lucide-react'
import Image from 'next/image'
import Link, { useLinkStatus } from 'next/link'
import { staysPath } from '@/lib/search'
import { text } from '@/lib/text'

const PHOTOS: Record<StayCategory, string> = {
  sea_view: '/demo/goa-beach-huts.jpg',
  mountain_view: '/demo/manali-green-windows.jpg',
  water_view: '/demo/alappuzha-water-cottages.jpg',
  pool: '/demo/rishikesh-forest-pool.jpg',
  heritage: '/demo/jaipur-painted-courtyard.jpg',
  garden: '/demo/common-garden-walk.jpg',
}

/** Round photos like a row of stories. Each one opens the stays that have it. */
export function CategoryRow() {
  return (
    <nav aria-label={text.categories.label} className="-mx-4 mt-6 sm:mx-0 sm:mt-8">
      <ul className="story-row relative gap-3 px-4 py-2 sm:gap-6 sm:px-1">
        {[null, ...STAY_CATEGORIES].map((category) => (
          <li key={category ?? 'all'} className="shrink-0">
            <Link
              href={staysPath({ amenity: category ? [category] : [] })}
              className="group flex w-18 flex-col items-center gap-1.5 rounded-lg text-center sm:w-24"
            >
              <span className="relative grid size-18 place-items-center motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-active:scale-95 sm:size-23">
                <Ring />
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
              </span>
              <span className="text-sm leading-tight font-medium text-leaf group-hover:text-ink">
                {category ? text.categories[category] : text.categories.all}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Breaks into turning dashes while its stays load, as a story does. */
function Ring() {
  const { pending } = useLinkStatus()
  return (
    <svg
      viewBox="0 0 100 100"
      className={`absolute inset-0 size-full text-marigold ${pending ? 'story-loading' : ''}`}
      aria-hidden="true"
    >
      <circle cx="50" cy="50" r="47.5" fill="none" stroke="currentColor" strokeWidth={3} />
    </svg>
  )
}
