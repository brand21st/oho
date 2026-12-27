'use client'

import type { OwnerListing } from '@easybook/contracts/console'
import type { Rates } from '@easybook/contracts/schemas'
import { indiaToday } from '@easybook/domain'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { controlClass } from '@/components/ui/form'
import { Loading, LoadProblem } from '@/components/ui/state'
import { cn } from '@/lib/cn'
import { type DatePrice, monthNights, moveMonth, nightlyPaise, weekdayOf } from '@/lib/date-prices'
import { formatPaise } from '@/lib/money'
import { useProperty } from '@/lib/property'
import { WEEKDAYS } from '@/lib/rates'
import { text } from '@/lib/text'
import { usePanel } from '@/lib/use-panel'

const monthName = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayName = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' })
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]

export function DatePrices({ listings }: { listings: OwnerListing[] }) {
  const { send } = useProperty()
  const { link } = usePanel()
  const id = useId()
  const thisMonth = indiaToday(new Date()).slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [chosen, setChosen] = useState('')
  const listing = listings.find((item) => item.id === chosen) ?? listings[0]
  const range = `from=${month}-01&to=${moveMonth(month, 1)}-01`
  const { data, error, refetch } = useQuery({
    queryKey: ['date-prices', listing?.id, month],
    queryFn: () => send<DatePrice[]>(`listings/${listing?.id}/rate-overrides?${range}`),
  })
  if (!listing?.rates) return null
  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="text-2xl font-bold">
            {text.dates.title}
          </h2>
          <p className="text-leaf">{text.dates.body}</p>
        </div>
        <Button asChild>
          <Link href={link('dates', listing.id)} scroll={false}>
            {text.dates.set}
          </Link>
        </Button>
      </div>
      <div className="grid gap-4 rounded-xl border border-mist bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="grid min-w-0 flex-1 basis-52 gap-1">
            <span className="text-sm font-semibold">{text.dates.roomType}</span>
            <select
              value={listing.id}
              onChange={({ target }) => setChosen(target.value)}
              className={controlClass}
            >
              {listings.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-1 basis-64 items-center justify-between gap-2 self-end">
            <Button
              size="icon"
              aria-label={text.dates.previous}
              disabled={month <= thisMonth}
              onClick={() => setMonth(moveMonth(month, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <h3 aria-live="polite" className="font-bold">
              {monthName.format(new Date(`${month}-01`))}
            </h3>
            <Button
              size="icon"
              aria-label={text.dates.next}
              onClick={() => setMonth(moveMonth(month, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
        {data ? (
          <Month listingId={listing.id} rates={listing.rates} month={month} special={data} />
        ) : error ? (
          <LoadProblem error={error} retry={refetch} />
        ) : (
          <Loading />
        )}
      </div>
    </section>
  )
}

function Month({
  listingId,
  rates,
  month,
  special,
}: {
  listingId: string
  rates: Rates
  month: string
  special: DatePrice[]
}) {
  const { link } = usePanel()
  const today = indiaToday(new Date())
  const nights = monthNights(month)
  const blanks = (weekdayOf(`${month}-01`) + 6) % 7
  return (
    <>
      <div className="grid grid-cols-7 gap-1">
        {MONDAY_FIRST.map((day) => (
          <span key={day} aria-hidden="true" className="text-center text-sm text-leaf">
            {WEEKDAYS[day]?.slice(0, 3)}
          </span>
        ))}
        {nights.map((night, i) => {
          const isSpecial = special.some((price) => price.night === night)
          const price = formatPaise(nightlyPaise(rates, special, night))
          const place = i === 0 ? { gridColumnStart: blanks + 1 } : undefined
          const look = cn(
            'grid min-h-13 content-center rounded-md border px-0.5 text-center leading-tight',
            isSpecial ? 'border-marigold bg-gold-wash font-bold' : 'border-mist',
          )
          const inside = (
            <>
              <span className="text-sm">{i + 1}</span>
              <span className="truncate text-xs sm:text-sm">{price.slice(1)}</span>
            </>
          )
          if (night < today) {
            return (
              <span key={night} style={place} className={cn(look, 'bg-paper text-leaf')}>
                {inside}
              </span>
            )
          }
          const name = `${dayName.format(new Date(night))}, ${price}`
          return (
            <Link
              key={night}
              href={`${link('dates', listingId)}&night=${night}`}
              scroll={false}
              style={place}
              aria-label={isSpecial ? `${name}, ${text.dates.special}` : name}
              className={cn(look, 'hover:border-ink')}
            >
              {inside}
            </Link>
          )
        })}
      </div>
      <p className="flex items-center gap-2 text-sm text-leaf">
        <span className="size-4 rounded border border-marigold bg-gold-wash" />
        {text.dates.key}
      </p>
    </>
  )
}
