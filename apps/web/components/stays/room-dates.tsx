'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useOptimistic, useRef, useState, useTransition } from 'react'
import type { StayDates } from '@/lib/dates'
import { searchQuery, stayPath, USUAL_GUESTS } from '@/lib/search'
import { text } from '@/lib/text'
import { DatePicker } from './date-picker'
import { GuestCount } from './guest-count'
import { LowestPrice, PriceProvider } from './live-price'

interface Plan {
  dates: StayDates | null
  guests: number | null
}

/**
 * A stay's page below its photos: `about`, a card with the lowest price, dates and guests, and the
 * rooms as `children`. The card stays beside the text on wide screens. Phones have it right above the
 * rooms, and a bar with the price that leads there. Dates and guests live in the address.
 */
export function RoomDates(props: {
  slug: string
  today: string
  plan: Plan
  about: ReactNode
  children: ReactNode
}) {
  const { slug, today, about, children } = props
  const router = useRouter()
  const [plan, setPlan] = useOptimistic(props.plan)
  const [, startChange] = useTransition()
  const [atRooms, setAtRooms] = useState(false)
  const card = useRef<HTMLElement>(null)
  const { dates, guests } = plan

  // The bar goes once the visitor has reached the card above the rooms, or is past it.
  useEffect(() => {
    if (!card.current) return
    const seen = new IntersectionObserver(
      ([entry]) => entry && setAtRooms(entry.isIntersecting || entry.boundingClientRect.bottom < 0),
      { rootMargin: '0px 0px -240px' },
    )
    seen.observe(card.current)
    return () => seen.disconnect()
  }, [])

  const change = (part: Partial<Plan>) => {
    const next = { ...plan, ...part }
    startChange(() => {
      setPlan(next)
      router.replace(stayPath(slug, { ...next.dates, guests: next.guests ?? USUAL_GUESTS }), {
        scroll: false,
      })
    })
  }
  const query = dates ? searchQuery({ ...dates, guests: guests ?? USUAL_GUESTS }) : ''
  const button =
    'items-center justify-center rounded-full bg-marigold px-7 font-semibold text-ink-deep hover:bg-ink hover:text-paper'

  return (
    <PriceProvider
      url={`/api/public/stays/${encodeURIComponent(slug)}/prices${query}`}
      idField="listingId"
    >
      <div className="mt-8 grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_22rem] lg:grid-rows-[auto_1fr] lg:gap-y-10">
        <div>{about}</div>
        <aside
          ref={card}
          aria-label={text.stay.plan}
          className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
        >
          <div className="rounded-[1.25rem] border border-mist bg-white p-5 shadow-[0_6px_20px_-4px_rgb(11_39_29/0.18)] lg:sticky lg:top-6">
            <LowestPrice dated={dates !== null} />
            <div className="mt-4 flex flex-wrap rounded-2xl border border-leaf lg:flex-col">
              <DatePicker
                today={today}
                value={dates}
                onChange={(next) => change({ dates: next })}
                className="min-w-40 grow rounded-2xl px-4 pt-2 pb-1 hover:bg-mist"
              />
              <GuestCount
                guests={guests ?? USUAL_GUESTS}
                onChange={(count) => change({ guests: count })}
                className="border-mist px-4 pt-2 pb-1 max-lg:border-l lg:border-t"
              />
            </div>
            <a href="#rooms" className={`mt-4 hidden min-h-13 text-lg lg:flex ${button}`}>
              {text.stay.seeRooms}
            </a>
            <p className="mt-4 text-sm text-leaf">
              <strong className="font-semibold text-ink">{text.stay.soonTitle}.</strong>{' '}
              {text.stay.soonBody}
            </p>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
      <div
        className={`fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-4 border-t border-mist bg-white px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] motion-safe:transition-[translate,visibility] motion-safe:duration-300 max-sm:[&_.saving]:hidden sm:px-8 lg:hidden ${atRooms ? 'invisible translate-y-full' : ''}`}
      >
        <LowestPrice dated={dates !== null} />
        <a href="#rooms" className={`inline-flex min-h-12 shrink-0 ${button}`}>
          {text.stay.seeRooms}
        </a>
      </div>
    </PriceProvider>
  )
}
