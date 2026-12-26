import type { StayCard } from '@easybook/contracts'
import { TrendingUp } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { ViewTransition } from 'react'
import { highlightsText, placeText } from '@/lib/stay-text'
import { fill, text } from '@/lib/text'
import { CardPhotos } from './card-photos'
import { LivePrice, OfferBadge } from './live-price'

/** A stay in the results, with every photo to swipe through. */
export function StayCardView({ stay, eager }: { stay: StayCard; eager: boolean }) {
  const href = `/stays/${stay.slug}`
  return (
    <ViewTransition default="stay-card">
      <article className="card-timeline">
        <div className="relative">
          <ViewTransition name={`stay-${stay.slug}`} share="stay-photo" default="none">
            <CardPhotos photos={stay.photos} name={stay.name} href={href} eager={eager} />
          </ViewTransition>
          <CardTags stay={stay} />
        </div>
        <CardText stay={stay} href={href} />
      </article>
    </ViewTransition>
  )
}

/** The same stay inside a sideways row. One photo, because a swipe here moves the row. */
export function RowCard({ stay }: { stay: StayCard }) {
  const href = `/stays/${stay.slug}`
  const [cover] = stay.photos
  return (
    <article className="row-timeline w-[74vw] max-w-72 shrink-0 snap-start">
      <div className="relative">
        <Link
          href={href}
          tabIndex={-1}
          prefetch={false}
          className="relative block aspect-[4/5] overflow-hidden rounded-md bg-mist"
        >
          {cover && (
            <Image
              src={cover.path}
              alt={cover.alt}
              fill
              sizes="(min-width: 390px) 288px, 74vw"
              className="photo-drift object-cover"
            />
          )}
        </Link>
        <CardTags stay={stay} />
      </div>
      <CardText stay={stay} href={href} />
    </article>
  )
}

function CardTags({ stay }: { stay: StayCard }) {
  return (
    <>
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-1.5">
        {stay.hasOffer && <OfferBadge id={stay.slug} />}
        {stay.trending && (
          <span className="photo-badge bg-white text-ink">
            <TrendingUp className="size-4" aria-hidden="true" />
            {text.card.trending}
          </span>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-3 -left-1.5">
        <LivePrice id={stay.slug} />
      </div>
    </>
  )
}

function CardText({ stay, href }: { stay: StayCard; href: string }) {
  return (
    <>
      <h3 className="mt-3 text-xl leading-tight font-semibold tracking-tight">
        <Link
          href={href}
          className="decoration-marigold decoration-[3px] underline-offset-4 hover:underline"
        >
          {stay.name}
        </Link>
      </h3>
      <p className="mt-1">{placeText(stay)}</p>
      <p className="opacity-80">{highlightsText(stay)}</p>
      <p className="opacity-80">{fill(text.card.sleeps, { count: stay.maxGuests })}</p>
    </>
  )
}
