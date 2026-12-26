'use client'

import Link from 'next/link'
import { useKeptStays } from '@/lib/kept-stays'
import { text } from '@/lib/text'
import { StayTile } from './stay-tile'
import { actionClass } from './stays-message'

export function SavedList() {
  const saved = useKeptStays('saved')
  if (saved.length === 0) {
    return (
      <div className="py-10">
        <p className="max-w-[50ch] text-lg text-leaf">{text.saved.empty}</p>
        <Link href="/" className={actionClass}>
          {text.saved.browse}
        </Link>
      </div>
    )
  }
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-7 py-6 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
      {saved.map((stay) => (
        <li key={stay.slug} className="min-w-0">
          <StayTile heading="h2" stay={stay} href={`/stays/${stay.slug}`} />
        </li>
      ))}
    </ul>
  )
}
