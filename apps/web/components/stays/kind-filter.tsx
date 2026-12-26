import { PROPERTY_KINDS } from '@easybook/contracts'
import Link from 'next/link'
import { staysPath } from '@/lib/search'
import { text } from '@/lib/text'

/** Shortcuts from the home page to one type of stay. */
export function KindLinks() {
  return (
    <nav aria-label={text.kinds.label} className="-mx-2">
      <ul className="flex flex-wrap gap-x-2">
        {PROPERTY_KINDS.map((kind) => (
          <li key={kind}>
            <Link
              href={staysPath({ kind: [kind] })}
              className="inline-flex min-h-11 items-center border-b-[3px] border-transparent px-2 font-medium text-leaf hover:border-marigold hover:text-ink"
            >
              {text.kinds[kind]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
