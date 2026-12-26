'use client'

import { PROPERTY_KINDS, type StayCard } from '@easybook/contracts'
import { type TileStay, useKeptStays } from '@/lib/kept-stays'
import { type Search, searchQuery, stayPath, staysPath } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { PriceProvider } from '../stays/live-price'
import { StayRow } from '../stays/stay-row'
import { StayTile } from '../stays/stay-tile'
import { useHomeKind } from './home-kind'

export interface FeedRow {
  title: string
  note?: string
  /** The same stays on the results page. */
  search: Partial<Search>
  stays: StayCard[]
}

const EAGER = 3 // photos of the first row that load at once

/** Rows of stays. A row without the chosen type of stay disappears. */
export function HomeFeed({ rows }: { rows: FeedRow[] }) {
  const { kind } = useHomeKind()
  const recent = useKeptStays('recent')
  const shown = rows
    .map((row) => ({ ...row, stays: row.stays.filter((stay) => !kind || stay.kind === kind) }))
    .filter((row) => row.stays.length > 0)

  return (
    <div id="stays" className="grid grid-cols-1 gap-7 sm:gap-9">
      <p className="sr-only" role="status">
        {kind && fill(text.home.showing, { kind: text.kinds[kind] })}
      </p>
      {shown.map((row, index) => {
        const { title, note, search, stays } = row
        const list = (
          <StayRow
            title={title}
            note={note}
            href={staysPath({ ...search, kind: kind ? [kind] : [] })}
          >
            <Tiles stays={stays} search={search} eager={index === 0} />
          </StayRow>
        )
        if (!search.checkIn) return <div key={title}>{list}</div>
        const { guests, checkIn, checkOut } = search
        return (
          <PriceProvider
            key={title}
            url={`/api/public/stays/prices${searchQuery({ guests, checkIn, checkOut })}`}
            idField="slug"
          >
            {list}
          </PriceProvider>
        )
      })}
      {recent.length > 0 && (
        <StayRow title={text.home.recent}>
          <Tiles stays={recent} search={{}} />
        </StayRow>
      )}
    </div>
  )
}

function Tiles(props: { stays: TileStay[]; search: Partial<Search>; eager?: boolean }) {
  return props.stays.map((stay, n) => (
    <li key={stay.slug} className="snap-start">
      <StayTile
        stay={stay}
        href={stayPath(stay.slug, props.search)}
        eager={props.eager && n < EAGER}
      />
    </li>
  ))
}

export const KINDS = [null, ...PROPERTY_KINDS]
