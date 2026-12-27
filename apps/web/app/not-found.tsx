import Link from 'next/link'
import { BrandLink } from '@/components/brand-link'
import { actionClass } from '@/components/stays/stays-message'
import { serverText } from '@/lib/server-text'

export default function NotFound() {
  return (
    <>
      <header className="border-b border-mist bg-white px-4 py-3 sm:px-8">
        <BrandLink />
      </header>
      <main className="px-4 py-20 sm:px-8">
        <h1 className="text-4xl font-bold tracking-tight">{serverText.notFound.title}</h1>
        <p className="mt-3 text-lg text-leaf">{serverText.notFound.body}</p>
        <Link href="/stays" className={actionClass}>
          {serverText.notFound.action}
        </Link>
      </main>
    </>
  )
}
