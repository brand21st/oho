import type { StayCard } from '@easybook/contracts'
import Link from 'next/link'
import { placeText } from '@/lib/stay-text'
import { fill, text } from '@/lib/text'
import { CardPhotos } from './card-photos'
import { LivePrice } from './live-price'

export function StayCardView({ stay, eager }: { stay: StayCard; eager: boolean }) {
  const href = `/stays/${stay.slug}`
  return (
    <article>
      <div className="relative">
        <CardPhotos photos={stay.photos} name={stay.name} href={href} eager={eager} />
        <div className="pointer-events-none absolute bottom-3 -left-1.5">
          <LivePrice id={stay.slug} />
        </div>
      </div>
      <h3 className="mt-3 text-xl leading-tight font-semibold tracking-tight">
        <Link
          href={href}
          className="decoration-marigold decoration-[3px] underline-offset-4 hover:underline"
        >
          {stay.name}
        </Link>
      </h3>
      <p className="mt-1">{placeText(stay)}</p>
      <p className="text-leaf">{fill(text.card.sleeps, { count: stay.maxGuests })}</p>
    </article>
  )
}
