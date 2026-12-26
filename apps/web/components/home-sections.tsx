import type { StayCard } from '@easybook/contracts'
import Link from 'next/link'
import { staysPath } from '@/lib/search'
import { text } from '@/lib/text'

export function WhyBook() {
  return (
    <section aria-labelledby="why" className="bg-mist">
      <div className="mx-auto max-w-[90rem] px-4 py-14 sm:px-8 sm:py-20">
        <h2 id="why" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {text.why.title}
        </h2>
        <ul className="mt-8 grid gap-8 md:grid-cols-3 md:gap-12">
          {text.why.points.map((point) => (
            <li key={point.title}>
              <h3 className="text-xl font-semibold tracking-tight">{point.title}</h3>
              <p className="mt-2 max-w-[42ch]">{point.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** Every place on EasyBook as a link to its stays. */
export function PlaceList({ stays }: { stays: StayCard[] }) {
  const places = [...Map.groupBy(stays, (stay) => stay.city)]
    .map(([city, found]) => ({ city, count: found.length }))
    .sort((a, b) => a.city.localeCompare(b.city))
  return (
    <section aria-labelledby="places" className="mx-auto max-w-[90rem] px-4 py-14 sm:px-8 sm:py-20">
      <h2 id="places" className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {text.places.title}
      </h2>
      <ul className="mt-6 flex flex-wrap gap-x-7 gap-y-1 font-display text-[clamp(1.75rem,4vw,3.25rem)] leading-tight font-semibold tracking-tight">
        {places.map(({ city, count }) => (
          <li key={city}>
            <Link href={staysPath({ city: [city] })} className="place-link">
              {city}
              <span className="ml-1 align-super font-sans text-base font-medium tracking-normal text-leaf">
                {count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
