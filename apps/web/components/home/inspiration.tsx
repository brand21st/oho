'use client'

import Link from 'next/link'
import { type KeyboardEvent, useId, useState } from 'react'
import { text } from '@/lib/text'

export interface InspirationTab {
  title: string
  links: { href: string; name: string; note: string }[]
}

/** Every place on EasyBook, by what people go there for. All links are in the page for search engines. */
export function Inspiration({ tabs }: { tabs: InspirationTab[] }) {
  const id = useId()
  const [open, setOpen] = useState(0)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (open + step + tabs.length) % tabs.length
    setOpen(next)
    event.currentTarget.querySelectorAll('button')[next]?.focus()
  }

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-[1.375rem] font-semibold tracking-tight">
        {text.inspiration.title}
      </h2>
      <div
        role="tablist"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="scroll-row mt-2 gap-6 border-b border-leaf/30"
      >
        {tabs.map((tab, n) => (
          <button
            key={tab.title}
            type="button"
            role="tab"
            id={`${id}-tab-${n}`}
            aria-controls={`${id}-panel-${n}`}
            aria-selected={open === n}
            tabIndex={open === n ? 0 : -1}
            onClick={() => setOpen(n)}
            className="min-h-11 shrink-0 border-b-2 border-transparent font-medium text-leaf hover:text-ink aria-selected:border-ink aria-selected:text-ink"
          >
            {tab.title}
          </button>
        ))}
      </div>
      {tabs.map((tab, n) => (
        <div
          key={tab.title}
          role="tabpanel"
          id={`${id}-panel-${n}`}
          aria-labelledby={`${id}-tab-${n}`}
          hidden={open !== n}
        >
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2 pt-5 sm:grid-cols-3 lg:grid-cols-6">
            {tab.links.map(({ href, name, note }) => (
              <li key={name}>
                <Link href={href} prefetch={false} className="group block py-1.5">
                  <span className="block font-medium group-hover:underline">{name}</span>
                  <span className="block text-sm text-leaf">{note}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
