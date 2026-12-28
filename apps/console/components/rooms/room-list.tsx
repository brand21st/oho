import type { OwnerProperty } from '@easybook/contracts/console'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { text } from '@/lib/text'
import { usePanel } from '@/lib/use-panel'

export function RoomList({ property }: { property: OwnerProperty }) {
  const { link } = usePanel()
  return (
    <section aria-labelledby="rooms-title" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="rooms-title" className="text-2xl font-bold">
          {text.rooms.roomsTitle}
        </h2>
        <Button asChild>
          <Link href={link('room', 'new')} scroll={false}>
            <Plus aria-hidden="true" className="size-5" />
            {text.rooms.addRoom}
          </Link>
        </Button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {property.units.map(({ id, name, active }) => {
          const types = property.listings.filter((listing) => listing.unitIds.includes(id))
          const isLost = active && types.length === 0
          return (
            <li key={id}>
              <Link
                href={link('room', id)}
                scroll={false}
                className={cn(
                  'flex h-full min-h-14 items-center gap-3 rounded-lg border p-3 hover:bg-wash',
                  isLost ? 'border-marigold bg-gold-wash' : 'border-mist bg-white',
                )}
              >
                <span className="min-w-12 flex-none rounded-md bg-wash px-2 py-1 text-center font-display font-bold">
                  {name}
                </span>
                <span className="min-w-0 text-sm break-words text-leaf">
                  {!active && `${text.rooms.roomOff}. `}
                  {isLost ? text.rooms.noType : types.map((type) => type.name).join(', ')}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
