import { indiaToday } from '@easybook/domain'
import { ChevronLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { DemoStrip } from '@/components/demo-strip'
import { SaveButton } from '@/components/stays/save-button'
import { ShareButton } from '@/components/stays/share-button'
import { getStay } from '@/lib/api'
import { photoRows, tourSections } from '@/lib/photo-tour'
import { parseSearch, stayPath } from '@/lib/search'
import { fill, text } from '@/lib/text'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
const loadStay = cache(getStay)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stay = await loadStay((await params).slug)
  if (!stay) return {}
  // Search engines should send people to the stay itself.
  return { title: fill(text.stay.photosTitle, { name: stay.name }), robots: { index: false } }
}

/** Every photo of a stay, by space. */
export default async function PhotosPage({ params, searchParams }: Props) {
  const stay = await loadStay((await params).slug)
  if (!stay) notFound()
  const { slug, name, kind, city, state, photos } = stay
  const search = parseSearch(await searchParams, indiaToday(new Date()))
  const sections = tourSections(stay)
  const several = sections.length > 1
  const titleOf = (space: string | null) =>
    space ?? (several ? text.stay.morePhotos : text.stay.allPhotos)

  return (
    <>
      {stay.isDemo && <DemoStrip />}
      <header className="sticky top-0 z-10 border-b border-mist bg-white">
        <div className="mx-auto flex max-w-[76rem] items-center justify-between gap-2 px-2 py-2 sm:px-8">
          <Link
            href={stayPath(slug, search)}
            aria-label={fill(text.stay.photosBack, { name })}
            className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-mist"
          >
            <ChevronLeft className="size-6" aria-hidden="true" />
          </Link>
          <div className="flex items-center">
            <ShareButton path={stayPath(slug, {})} title={name} />
            <SaveButton
              words
              stay={{ slug, name, kind, city, state, photos: photos.slice(0, 1) }}
            />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-8">
        <h1 className="mt-6 text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
          {fill(text.stay.photosTitle, { name })}
        </h1>
        {several && (
          <nav aria-label={text.stay.spaces} className="mt-5 max-sm:-mx-4">
            <ul className="flex gap-3 overflow-x-auto p-1 max-sm:px-4">
              {sections.map((section, n) => (
                <li key={section.photos[0]?.index} className="w-28 shrink-0 sm:w-32">
                  <a href={`#space-${n}`} className="group block rounded-xl">
                    <span className="relative block aspect-[3/2] overflow-hidden rounded-xl bg-mist">
                      {section.photos[0] && (
                        <Image
                          src={section.photos[0].path}
                          alt=""
                          fill
                          sizes="128px"
                          className="object-cover"
                        />
                      )}
                    </span>
                    <span className="mt-1.5 block text-sm font-medium break-words group-hover:underline">
                      {titleOf(section.name)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {sections.map((section, n) => (
          <section
            key={section.photos[0]?.index}
            id={`space-${n}`}
            aria-labelledby={`space-${n}-name`}
            className="mt-10 grid gap-x-10 gap-y-4 sm:mt-12 lg:grid-cols-[1fr_2fr]"
          >
            <div>
              <h2
                id={`space-${n}-name`}
                className="text-xl font-semibold tracking-tight break-words sm:text-[1.375rem]"
              >
                {titleOf(section.name)}
              </h2>
              {section.details && <p className="mt-1 text-leaf">{section.details}</p>}
            </div>
            <div className="grid min-w-0 gap-2">
              {photoRows(section.photos).map((row) => (
                <div key={row[0]?.index} className="flex gap-2">
                  {row.map((photo) => (
                    // Widths in step with the shapes give a row one height without cropping.
                    <div
                      key={photo.index}
                      id={`photo-${photo.index}`}
                      className="relative overflow-hidden rounded-xl bg-mist"
                      style={{
                        flex: `${photo.width / photo.height} 1 0`,
                        aspectRatio: `${photo.width} / ${photo.height}`,
                      }}
                    >
                      <Image
                        src={photo.path}
                        alt={photo.alt}
                        fill
                        preload={n === 0 && photo === section.photos[0]}
                        sizes={
                          row.length > 1
                            ? '(min-width: 1024px) 304px, 48vw'
                            : '(min-width: 1024px) 616px, 94vw'
                        }
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}
      </main>
    </>
  )
}
