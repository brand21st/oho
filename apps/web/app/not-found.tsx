import Link from 'next/link'
import { BrandLink } from '@/components/brand-link'
import { actionClass } from '@/components/stays/stays-message'
import { text } from '@/lib/text'

export default function NotFound() {
  return (
    <>
      <header className="on-ink bg-ink px-4 py-3 text-paper sm:px-8">
        <BrandLink />
      </header>
      <main className="px-4 py-20 sm:px-8">
        <h1 className="text-4xl font-bold tracking-tight">{text.notFound.title}</h1>
        <p className="mt-3 text-lg text-leaf">{text.notFound.body}</p>
        <Link href="/stays" className={actionClass}>
          {text.notFound.action}
        </Link>
      </main>
    </>
  )
}
