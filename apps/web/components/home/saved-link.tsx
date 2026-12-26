'use client'

import { Heart } from 'lucide-react'
import Link from 'next/link'
import { useKeptStays } from '@/lib/kept-stays'
import { fill, text } from '@/lib/text'

/** Wide screens only; phones have it in the bar at the bottom. */
export function SavedLink() {
  const saved = useKeptStays('saved').length
  return (
    <Link
      href="/saved"
      className="inline-flex min-h-11 shrink-0 items-center gap-2 justify-self-end rounded-full px-4 font-medium [grid-area:saved] hover:bg-mist max-lg:hidden"
    >
      <Heart className="size-5" aria-hidden="true" />
      {saved > 0 ? fill(text.saved.count, { count: saved }) : text.saved.title}
    </Link>
  )
}
