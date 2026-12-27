import 'server-only'
import type { StaySummary } from '@easybook/contracts'
import { MapPin } from 'lucide-react'
import { serverText } from '@/lib/server-text'
import { fill } from '@/lib/text'
import { townGuide } from '@/lib/town-guide'

/** Places worth a visit in the town of a stay. Nothing is sent to Google until a link is pressed. */
export function TownPlaces(props: Pick<StaySummary, 'city' | 'state'> & { titleClass: string }) {
  const { city, state, titleClass } = props
  const places = townGuide(city, state)
  if (places.length === 0) return null
  return (
    <section aria-labelledby="places" className="mt-10">
      <h2 id="places" className={titleClass}>
        {fill(serverText.places.title, { city })}
      </h2>
      <p className="text-sm text-leaf">{serverText.places.note}</p>
      <ul className="mt-3 -ml-3 grid gap-x-4 sm:grid-cols-2">
        {places.map(({ name, about, href }) => (
          <li key={name}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full gap-3 rounded-2xl p-3 hover:bg-mist"
            >
              <MapPin className="mt-0.5 size-5 shrink-0 text-leaf" aria-hidden="true" />
              <span>
                <span className="block font-semibold group-hover:underline">{name}</span>
                <span className="block text-leaf">{about}</span>
                <span className="sr-only"> {serverText.places.newTab}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
