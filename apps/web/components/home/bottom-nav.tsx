'use client'

import { Heart, Search } from 'lucide-react'
import Link from 'next/link'
import { useKeptStays } from '@/lib/kept-stays'
import { text } from '@/lib/text'

/** Phones and tablets: the two places people go back and forth between, under the thumb. */
export function BottomNav({ here }: { here: 'explore' | 'saved' }) {
  const saved = useKeptStays('saved').length
  return (
    <nav
      aria-label={text.nav.label}
      className="fixed inset-x-0 bottom-0 z-20 flex justify-center gap-6 border-t border-mist bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {(
        [
          ['explore', '/', Search, text.nav.explore],
          ['saved', '/saved', Heart, text.saved.title],
        ] as const
      ).map(([key, href, Icon, name]) => (
        <Link
          key={key}
          href={href}
          aria-current={key === here ? 'page' : undefined}
          className="relative grid min-h-15 w-24 place-content-center justify-items-center gap-0.5 text-xs font-medium text-leaf aria-[current]:text-ink"
        >
          <Icon className="size-6" strokeWidth={key === here ? 2.5 : 1.75} aria-hidden="true" />
          {name}
          {key === 'saved' && saved > 0 && (
            <span className="absolute top-1.5 right-6 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-marigold px-1 text-[0.6875rem] font-semibold text-ink-deep">
              {saved}
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}
