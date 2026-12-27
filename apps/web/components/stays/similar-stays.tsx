import 'server-only'
import { getSimilarStays } from '@/lib/api'
import { type Search, searchQuery, stayPath } from '@/lib/search'
import { serverText } from '@/lib/server-text'
import { PriceProvider } from './live-price'
import { StayRow } from './stay-row'
import { StayTile } from './stay-tile'

/** Other stays for the same dates and guests. Left out when there are none or they cannot be loaded. */
export async function SimilarStays(props: {
  slug: string
  plan: Pick<Search, 'guests' | 'checkIn' | 'checkOut'>
}) {
  const { slug, plan } = props
  const query = searchQuery(plan)
  const stays = await getSimilarStays(slug, query)
  if (stays.length === 0) return null
  return (
    <div className="mt-12">
      <PriceProvider url={`/api/public/stays/prices${query}`} idField="slug">
        {/* A new plan starts a new row: at its beginning, and with arrows only if they are needed. */}
        <StayRow key={query} title={serverText.stay.similar}>
          {stays.map((stay) => (
            <li key={stay.slug} className="snap-start">
              <StayTile stay={stay} href={stayPath(stay.slug, plan)} />
            </li>
          ))}
        </StayRow>
      </PriceProvider>
    </div>
  )
}
