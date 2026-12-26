import { BRAND, PROPERTY_KINDS, STAY_CATEGORIES } from '@easybook/contracts'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { staysPath } from '@/lib/search'
import { serverText } from '@/lib/server-text'
import { fill, text } from '@/lib/text'

const COLUMNS = [
  {
    title: serverText.footer.explore,
    links: [
      { name: text.stay.back, href: '/stays' },
      { name: text.offers.title, href: staysPath({ offer: true }) },
      { name: text.trending.title, href: staysPath({ trending: true }) },
      { name: text.saved.title, href: '/saved' },
    ],
  },
  {
    title: text.kinds.label,
    links: PROPERTY_KINDS.map((kind) => ({
      name: text.kinds[kind],
      href: staysPath({ kind: [kind] }),
    })),
  },
  {
    title: text.categories.label,
    links: STAY_CATEGORIES.map((category) => ({
      name: text.categories[category],
      href: staysPath({ amenity: [category] }),
    })),
  },
]

/** `children` go above the links. */
export function SiteFooter({ today, children }: { today: string; children?: ReactNode }) {
  return (
    <footer className="bg-mist max-lg:pb-20">
      <div className="mx-auto max-w-[90rem] px-4 pt-10 sm:px-8">
        {children}
        <div
          className={`grid grid-cols-2 gap-8 md:grid-cols-3 ${children ? 'mt-10 border-t border-leaf/30 py-10' : 'pb-10'}`}
        >
          {COLUMNS.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <h2 className="font-sans font-semibold">{title}</h2>
              <ul className="mt-1.5">
                {links.map(({ name, href }) => (
                  <li key={name}>
                    <Link
                      href={href}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center hover:underline pointer-fine:min-h-9"
                    >
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-wrap justify-between gap-x-8 gap-y-1 border-t border-leaf/30 py-6 text-sm">
          <p>{fill(serverText.footer.rights, { year: today.slice(0, 4), brand: BRAND.name })}</p>
          <p>{serverText.footer.locale}</p>
        </div>
      </div>
    </footer>
  )
}
