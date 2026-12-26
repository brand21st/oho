'use client'

import { daysBetween } from '@easybook/domain'
import { useRouter } from 'next/navigation'
import { type ReactNode, useOptimistic, useTransition } from 'react'
import { nightsText, type StayDates } from '@/lib/dates'
import { searchQuery, stayPath, USUAL_GUESTS } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { DatePicker } from './date-picker'
import { GuestCount } from './guest-count'
import { PriceProvider } from './live-price'

interface Plan {
  dates: StayDates | null
  guests: number | null
}

/** Dates and guests above the rooms of one stay. They live in the address, like the search. */
export function RoomDates(props: { slug: string; today: string; plan: Plan; children: ReactNode }) {
  const { slug, today, children } = props
  const router = useRouter()
  const [plan, setPlan] = useOptimistic(props.plan)
  const [, startChange] = useTransition()
  const { dates, guests } = plan

  const change = (part: Partial<Plan>) => {
    const next = { ...plan, ...part }
    startChange(() => {
      setPlan(next)
      router.replace(stayPath(slug, { ...next.dates, guests: next.guests ?? USUAL_GUESTS }), {
        scroll: false,
      })
    })
  }
  const nights = dates && nightsText(daysBetween(dates.checkIn, dates.checkOut))
  const query = dates ? searchQuery({ ...dates, guests: guests ?? USUAL_GUESTS }) : ''

  return (
    <>
      <div className="mt-4 flex w-fit max-w-full flex-wrap rounded-md border border-leaf bg-white">
        <DatePicker
          today={today}
          value={dates}
          onChange={(next) => change({ dates: next })}
          className="min-w-44 grow rounded-md px-5 pt-2 pb-1 hover:bg-mist"
        />
        <GuestCount
          guests={guests ?? USUAL_GUESTS}
          onChange={(count) => change({ guests: count })}
          className="border-l border-mist px-5 pt-2 pb-1"
        />
      </div>
      <p className="mt-3 text-leaf">
        {nights ? fill(text.stay.roomsNoteDates, { nights }) : text.stay.roomsNote}
      </p>
      <PriceProvider
        url={`/api/public/stays/${encodeURIComponent(slug)}/prices${query}`}
        idField="listingId"
      >
        {children}
      </PriceProvider>
    </>
  )
}
