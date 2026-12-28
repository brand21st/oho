import type { OwnerListing, OwnerUnit } from '@easybook/contracts/console'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/state'
import { formatPaise } from '@/lib/money'
import { weekendName } from '@/lib/rates'
import { count, fill, text } from '@/lib/text'
import { usePanel } from '@/lib/use-panel'

export function TypeCard({ listing, units }: { listing: OwnerListing; units: OwnerUnit[] }) {
  const { link } = usePanel()
  const { id, name, rates, active, allocationMode, unitIds } = listing
  const rooms = units.filter((unit) => unitIds.includes(unit.id))
  const facts = [
    count(rooms.length, text.rooms.room, text.rooms.rooms),
    allocationMode === 'all' && text.rooms.together,
    rates &&
      fill(rates.maxAdults > rates.includedAdults ? text.rooms.upTo : text.rooms.sleeps, {
        n: rates.includedAdults,
        max: rates.maxAdults,
      }),
  ].filter(Boolean)
  const prices: [string, string][] = rates
    ? [
        [text.rooms.normal, formatPaise(rates.basePaise)],
        ...(rates.weekendPaise
          ? [[weekendName(rates.weekendDays), formatPaise(rates.weekendPaise)] as [string, string]]
          : []),
        ...(rates.extraAdultPaise
          ? [[text.rooms.extraAdult, formatPaise(rates.extraAdultPaise)] as [string, string]]
          : []),
        ...(rates.extraChildPaise
          ? [[text.rooms.child, formatPaise(rates.extraChildPaise)] as [string, string]]
          : []),
        ...(rates.minNights > 1
          ? [
              [text.rooms.minNights, fill(text.rooms.nights, { n: rates.minNights })] as [
                string,
                string,
              ],
            ]
          : []),
      ]
    : []
  return (
    <article className="grid gap-3 rounded-xl border border-mist bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold break-words">{name}</h2>
          <p className="text-leaf">{facts.join(' · ')}</p>
        </div>
        <div className="flex gap-2">
          <Button asChild>
            <Link
              href={link('edit', id)}
              scroll={false}
              aria-label={fill(text.rooms.editType, { name })}
            >
              {text.rooms.edit}
            </Link>
          </Button>
          <Button asChild variant={rates ? 'plain' : 'main'}>
            <Link href={link('prices', id)} scroll={false}>
              {rates ? text.rooms.changePrices : text.rooms.setPrices}
              <span className="sr-only">: {name}</span>
            </Link>
          </Button>
        </div>
      </div>
      {!active && <p className="font-medium text-leaf">{text.rooms.off}</p>}
      {active && !rates && <Notice>{text.rooms.noPrice}</Notice>}
      {prices.length > 0 && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {prices.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-leaf">{label}</dt>
              <dd className="text-lg font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-sm break-words text-leaf">{rooms.map((room) => room.name).join(', ')}</p>
    </article>
  )
}
