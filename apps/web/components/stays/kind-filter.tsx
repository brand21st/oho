import { PROPERTY_KINDS } from '@easybook/contracts'
import Link from 'next/link'
import { type Search, searchQuery } from '@/lib/search'
import { text } from '@/lib/text'

export function KindFilter({ search }: { search: Search }) {
  return (
    <nav aria-label={text.kinds.label} className="-mx-1">
      <ul className="flex flex-wrap">
        {[null, ...PROPERTY_KINDS].map((kind) => {
          const active = search.kind === kind
          return (
            <li key={kind ?? 'all'}>
              <Link
                href={`/${searchQuery({ ...search, kind })}`}
                scroll={false}
                aria-current={active ? 'true' : undefined}
                className={`mx-1 inline-flex min-h-11 items-center border-b-[3px] px-2 font-medium ${
                  active
                    ? 'border-marigold text-ink'
                    : 'border-transparent text-leaf hover:border-mist hover:text-ink'
                }`}
              >
                {kind ? text.kinds[kind] : text.kinds.all}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
