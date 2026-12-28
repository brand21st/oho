'use client'

import type { OwnerPhoto } from '@easybook/contracts/photos'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { PhotoImage } from '@/components/photos/photo-image'
import { Button } from '@/components/ui/button'
import { setMain } from '@/lib/arrange'
import type { useBoard } from '@/lib/board'
import { fill, text } from '@/lib/text'

export type Arrange = ReturnType<typeof useBoard>['arrange']

export function MainPhotos({
  photos,
  max,
  arrange,
  saving,
}: {
  photos: OwnerPhoto[]
  max: number
  arrange: Arrange
  saving: boolean
}) {
  const move = (id: string, index: number | null) => arrange((now) => setMain(now, id, index))
  return (
    <section aria-labelledby="main-photos" className="grid gap-3">
      <div>
        <h2 id="main-photos" className="text-2xl font-bold">
          {text.photos.mainTitle}{' '}
          <span className="font-sans text-base font-normal text-leaf">
            {fill(text.photos.mainCount, { n: photos.length, max })}
          </span>
        </h2>
        <p className="text-leaf">
          {photos.length > 0 ? text.photos.mainBody : text.photos.mainNone}
        </p>
      </div>
      {photos.length > 0 && (
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {photos.map((photo, i) => (
            <li key={photo.id} className="rounded-xl border border-mist bg-white p-1.5">
              <div className="relative">
                <PhotoImage photo={photo} />
                <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-ink font-bold text-white">
                  {i + 1}
                </span>
              </div>
              <div className="flex justify-between">
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={fill(text.photos.mainEarlier, { n: i + 1 })}
                  disabled={i === 0}
                  aria-disabled={saving}
                  className="disabled:bg-transparent disabled:opacity-40"
                  onClick={() => move(photo.id, i - 1)}
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={fill(text.photos.mainRemove, { n: i + 1 })}
                  aria-disabled={saving}
                  onClick={() => move(photo.id, null)}
                >
                  <X aria-hidden="true" />
                </Button>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={fill(text.photos.mainLater, { n: i + 1 })}
                  disabled={i === photos.length - 1}
                  aria-disabled={saving}
                  className="disabled:bg-transparent disabled:opacity-40"
                  onClick={() => move(photo.id, i + 1)}
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
