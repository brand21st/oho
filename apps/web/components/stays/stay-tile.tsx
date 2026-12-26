'use client'

import Image from 'next/image'
import Link from 'next/link'
import { nightsText } from '@/lib/dates'
import type { TileStay } from '@/lib/kept-stays'
import { placeText } from '@/lib/stay-text'
import { fill, formatPaise, text } from '@/lib/text'
import { offerOf, percentOff, usePrice } from './live-price'
import { SaveButton } from './save-button'

const SIZES = '(min-width: 1280px) 210px, (min-width: 640px) 30vw, 44vw'

/** A photo, a heart and three short lines. The whole card is one link. */
export function StayTile(props: {
  stay: TileStay
  href: string
  eager?: boolean
  heading?: 'h2' | 'h3'
}) {
  const { stay, href, eager, heading: Heading = 'h3' } = props
  const [cover] = stay.photos
  return (
    <article className="group relative">
      <div className="relative aspect-[20/19] overflow-hidden rounded-[1.25rem] bg-mist">
        {cover && (
          <Image
            src={cover.path}
            alt={cover.alt}
            fill
            sizes={SIZES}
            preload={eager}
            className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
          />
        )}
      </div>
      <Heading className="mt-2.5 truncate font-sans text-[0.9375rem] leading-5 font-semibold">
        <Link
          href={href}
          prefetch={false}
          className="after:absolute after:inset-0 after:rounded-[1.25rem]"
        >
          {stay.name}
        </Link>
      </Heading>
      <p className="truncate text-sm leading-5 text-leaf">
        {placeText({ ...stay, state: stay.city })}
      </p>
      <TilePrice stay={stay} />
      <div className="absolute top-0.5 right-0.5">
        <SaveButton stay={stay} />
      </div>
    </article>
  )
}

/** The badge comes along, because how much a stay saves is only known with its price. */
function TilePrice({ stay }: { stay: TileStay }) {
  const price = usePrice(stay.slug)
  const loaded = typeof price === 'object' ? price : null
  const offer = loaded && offerOf(loaded)
  const dated = loaded?.dated
  const badge = offer
    ? fill(text.price.off, { percent: percentOff(offer) })
    : stay.hasOffer
      ? text.price.offer
      : stay.trending && text.card.trending
  return (
    <>
      {badge && (
        <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-xs leading-4 font-semibold shadow-sm">
          {badge}
        </span>
      )}
      <p className="h-5 truncate text-sm leading-5 tabular-nums">
        {price === 'loading' ? (
          <span
            role="img"
            aria-label={text.price.loading}
            className="mt-1 block h-3.5 w-28 rounded-sm bg-mist motion-safe:animate-pulse"
          />
        ) : !loaded ? (
          <span className="text-leaf">{text.price.failed}</span>
        ) : dated ? (
          fill(text.price.total, {
            price: formatPaise(dated.totalPaise),
            nights: nightsText(dated.nights),
          })
        ) : offer ? (
          <>
            <span className="font-semibold">{formatPaise(offer.paise)}</span>
            <span className="sr-only"> {text.price.usually}</span>{' '}
            <s className="text-leaf">{formatPaise(offer.usualPaise)}</s> {text.price.taxes}
          </>
        ) : (
          fill(text.price.from, { price: formatPaise(loaded.fromPaise) })
        )}
      </p>
    </>
  )
}
