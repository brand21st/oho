'use client'

import type { OwnerProperty } from '@easybook/contracts/console'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { NotAvailable } from '@/components/not-available'
import { DatePriceForm } from '@/components/rooms/date-price-form'
import { DatePrices } from '@/components/rooms/date-prices'
import { RoomForm } from '@/components/rooms/room-form'
import { RoomList } from '@/components/rooms/room-list'
import { TypeCard } from '@/components/rooms/type-card'
import { NewTypeForm, RatesForm, TypeForm } from '@/components/rooms/type-forms'
import { Button } from '@/components/ui/button'
import { Panel } from '@/components/ui/panel'
import { Loading, LoadProblem } from '@/components/ui/state'
import { useProperty, usePropertyDetail } from '@/lib/property'
import { fill, text } from '@/lib/text'
import { usePanel } from '@/lib/use-panel'

export default function RoomsPage() {
  const { can } = useProperty()
  const { data, error, refetch } = usePropertyDetail()
  const { link } = usePanel()
  if (!can('property.edit')) return <NotAvailable />
  if (!data) return error ? <LoadProblem error={error} retry={refetch} /> : <Loading />
  const priced = data.listings.filter((listing) => listing.active && listing.rates)
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-6 lg:px-6">
      <section className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">{text.rooms.title}</h1>
          <Button asChild variant="main">
            <Link href={link('edit', 'new')} scroll={false}>
              <Plus aria-hidden="true" className="size-5" />
              {text.rooms.addType}
            </Link>
          </Button>
        </div>
        <p className="text-leaf">
          {text.rates.note} {text.rates.newOnly}
        </p>
        {data.listings.length === 0 && <p>{text.rooms.noTypes}</p>}
        <ul className="grid gap-3">
          {data.listings.map((listing) => (
            <li key={listing.id}>
              <TypeCard listing={listing} units={data.units} />
            </li>
          ))}
        </ul>
      </section>
      {priced.length > 0 && <DatePrices listings={priced} />}
      <RoomList property={data} />
      <Panels property={data} />
    </div>
  )
}

function Panels({ property }: { property: OwnerProperty }) {
  const { open, close, move } = usePanel()
  const queries = useQueryClient()
  const { listings, units } = property
  const refresh = () => queries.refetchQueries({ queryKey: ['property', property.id] })
  async function done() {
    await refresh()
    toast(text.common.saved)
    close()
  }
  const find = (name: string) => listings.find((listing) => listing.id === open(name))
  const edited = find('edit')
  const priced = find('prices')
  const dated = find('dates')
  const room = units.find((unit) => unit.id === open('room'))

  if (open('edit') === 'new') {
    return (
      <Panel key="new" title={text.rooms.newType} onClose={close}>
        <NewTypeForm
          onDone={async (id) => {
            await refresh()
            move('prices', id)
          }}
        />
      </Panel>
    )
  }
  if (edited) {
    return (
      <Panel key={edited.id} title={edited.name} onClose={close}>
        <TypeForm listing={edited} units={units} onDone={done} />
      </Panel>
    )
  }
  if (priced) {
    const title = fill(text.rooms.pricesOf, { name: priced.name })
    return (
      <Panel key={priced.id} title={title} onClose={close}>
        <RatesForm listing={priced} onDone={done} />
      </Panel>
    )
  }
  if (dated) {
    return (
      <Panel key={dated.id} title={text.dates.panel} onClose={close}>
        <DatePriceForm
          listing={dated}
          onDone={async () => {
            await queries.refetchQueries({ queryKey: ['date-prices', dated.id] })
            await done()
          }}
        />
      </Panel>
    )
  }
  if (room || open('room') === 'new') {
    return (
      <Panel
        key={room?.id ?? 'new'}
        title={room ? fill(text.rooms.editType, { name: room.name }) : text.rooms.newRoom}
        onClose={close}
      >
        <RoomForm room={room} property={property} onDone={done} />
      </Panel>
    )
  }
  return null
}
