import type { StayCard } from '@easybook/contracts'
import { TrendingUp } from 'lucide-react'
import Link from 'next/link'
import { ViewTransition } from 'react'
import { type Search, stayPath } from '@/lib/search'
import { placeText, rankAmenities } from '@/lib/stay-text'
import { fill, text } from '@/lib/text'
import { AMENITY_ICONS } from './amenity-list'
import { CardPhotos } from './card-photos'
import { ListPrice } from './live-price'

const SHOWN = 4

/** A stay on the results page: photos on the left, what decides a booking on the right. */
export function ListCard(props: { stay: StayCard; search: Search; eager: boolean }) {
  const { stay, search, eager } = props
  const href = stayPath(stay.slug, search)
  const amenities = rankAmenities(stay.amenities)
  return (
    <ViewTransition default="stay-card">
      <article className="grid overflow-hidden rounded-lg border border-mist bg-white sm:grid-cols-[17rem_1fr] xl:grid-cols-[27rem_1fr]">
        <div className="relative">
          <ViewTransition name={`stay-${stay.slug}`} share="stay-photo" default="none">
            <CardPhotos wide photos={stay.photos} name={stay.name} href={href} eager={eager} />
          </ViewTransition>
          {stay.trending && (
            <span className="photo-badge pointer-events-none absolute top-3 left-3 bg-white text-ink">
              <TrendingUp className="size-4" aria-hidden="true" />
              {text.card.trending}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col p-4 sm:px-6 sm:py-5">
          <h2 className="text-2xl leading-tight font-semibold tracking-tight">
            <Link
              href={href}
              className="decoration-marigold decoration-[3px] underline-offset-4 hover:underline"
            >
              {stay.name}
            </Link>
          </h2>
          <p className="mt-1 text-leaf">{placeText(stay)}</p>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
            {amenities.slice(0, SHOWN).map((amenity) => {
              const Icon = AMENITY_ICONS[amenity]
              return (
                <li key={amenity} className="inline-flex items-center gap-2">
                  <Icon className="size-5 shrink-0 text-leaf" aria-hidden="true" />
                  {text.amenity[amenity]}
                </li>
              )
            })}
            {amenities.length > SHOWN && (
              <li className="text-leaf">
                {fill(text.card.more, { count: amenities.length - SHOWN })}
              </li>
            )}
          </ul>
          <p className="mt-3">{fill(text.card.sleeps, { count: stay.maxGuests })}</p>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-5">
            <ListPrice id={stay.slug} hasOffer={stay.hasOffer} dated={search.checkIn !== null} />
            <Link
              href={`${href}#rooms`}
              prefetch={false}
              className="inline-flex min-h-12 items-center rounded-md bg-ink px-6 font-semibold text-paper hover:bg-ink-deep motion-safe:transition-transform motion-safe:active:scale-97 max-sm:w-full max-sm:justify-center"
            >
              {text.card.rooms}
              <span className="sr-only">&nbsp;{fill(text.card.roomsAt, { name: stay.name })}</span>
            </Link>
          </div>
        </div>
      </article>
    </ViewTransition>
  )
}
