'use client'

import type { OwnerPhoto, OwnerSpace } from '@easybook/contracts/photos'
import { ArrowDown, ArrowUp, Star } from 'lucide-react'
import Link from 'next/link'
import { type DragEvent, useState } from 'react'
import { AddPhotos } from '@/components/photos/add-photos'
import type { Arrange } from '@/components/photos/main-photos'
import { PhotoImage } from '@/components/photos/photo-image'
import { Button } from '@/components/ui/button'
import { moveSpace } from '@/lib/arrange'
import { cn } from '@/lib/cn'
import { fill, text } from '@/lib/text'
import type { UploadItem } from '@/lib/uploads'
import { usePanel } from '@/lib/use-panel'

const PHOTO = 'application/x-easybook-photo'

export function SpaceSection({
  space,
  photos,
  uploads,
  main,
  isFirst = true,
  isLast = true,
  saving,
  arrange,
  onAdd,
  onRetry,
  onDismiss,
  onDropPhoto,
}: {
  /** Without one, these are the photos that are not in a space. */
  space?: OwnerSpace
  photos: OwnerPhoto[]
  uploads: UploadItem[]
  main: string[]
  isFirst?: boolean
  isLast?: boolean
  saving: boolean
  arrange: Arrange
  onAdd: (files: File[]) => void
  onRetry: (id: string) => void
  onDismiss: (id: string) => void
  /** Puts a dragged photo in the place of this one, or last. */
  onDropPhoto: (photoId: string, before: OwnerPhoto | null) => void
}) {
  const { link } = usePanel()
  const [target, setTarget] = useState<string | null>(null)
  const name = space?.name ?? text.photos.unsorted
  const place = (photo: OwnerPhoto | null) => ({
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes(PHOTO)) return
      event.preventDefault()
      event.stopPropagation()
      setTarget(photo?.id ?? 'end')
    },
    onDragLeave: () => setTarget(null),
    onDrop(event: DragEvent) {
      event.preventDefault()
      event.stopPropagation()
      setTarget(null)
      const id = event.dataTransfer.getData(PHOTO)
      if (id && id !== photo?.id) onDropPhoto(id, photo)
    },
  })
  return (
    <section
      aria-label={name}
      {...place(null)}
      className={cn(
        'grid gap-3 rounded-xl outline-offset-8',
        target === 'end' && 'outline-2 outline-marigold',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold break-words">{name}</h2>
          {space?.details && <p className="break-words text-leaf">{space.details}</p>}
        </div>
        {space && (
          <div className="flex gap-1">
            <AddPhotos onFiles={onAdd} to={name} />
            <Button asChild>
              <Link
                href={link('space', space.id)}
                scroll={false}
                aria-label={fill(text.photos.editSpace, { name })}
              >
                {text.photos.edit}
              </Link>
            </Button>
            {!(isFirst && isLast) && (
              <>
                <Button
                  size="icon"
                  aria-label={fill(text.photos.up, { name })}
                  disabled={isFirst}
                  aria-disabled={saving}
                  onClick={() => arrange((now) => moveSpace(now, space.id, -1))}
                >
                  <ArrowUp aria-hidden="true" className="size-5" />
                </Button>
                <Button
                  size="icon"
                  aria-label={fill(text.photos.down, { name })}
                  disabled={isLast}
                  aria-disabled={saving}
                  onClick={() => arrange((now) => moveSpace(now, space.id, 1))}
                >
                  <ArrowDown aria-hidden="true" className="size-5" />
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {photos.length === 0 && uploads.length === 0 && (
        <p className="text-leaf">{text.photos.emptySpace}</p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo, i) => (
          <li key={photo.id} {...place(photo)}>
            <Link
              href={link('photo', photo.id)}
              scroll={false}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(PHOTO, photo.id)
                event.dataTransfer.effectAllowed = 'move'
              }}
              aria-label={fill(text.photos.described, {
                name: fill(text.photos.photo, { n: i + 1, space: name }),
                description: statusText(photo) || photo.description || text.photos.noDescription,
              })}
              className={cn(
                'relative block rounded-lg outline-offset-4',
                target === photo.id && 'outline-2 outline-marigold',
              )}
            >
              <PhotoImage photo={photo} />
              {main.includes(photo.id) && (
                <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-ink text-marigold">
                  <Star aria-hidden="true" className="size-4 fill-current" />
                </span>
              )}
              {statusText(photo) && (
                <span className="absolute inset-0 grid place-items-center p-2 text-center text-sm font-semibold">
                  {statusText(photo)}
                </span>
              )}
            </Link>
          </li>
        ))}
        {uploads.map((item) => (
          <li key={item.id}>
            <UploadTile item={item} onRetry={onRetry} onDismiss={onDismiss} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function statusText({ status, failure }: OwnerPhoto): string {
  if (status === 'processing') return text.photos.preparing
  return status === 'failed' ? text.photos[failure ?? 'failed'] : ''
}

function UploadTile({
  item,
  onRetry,
  onDismiss,
}: {
  item: UploadItem
  onRetry: (id: string) => void
  onDismiss: (id: string) => void
}) {
  const { id, state, preview, progress, problem } = item
  const part = Math.round(progress * 100)
  return (
    <div className="overflow-hidden rounded-lg border border-mist bg-white">
      {/* biome-ignore lint/performance/noImgElement: a file on this device, not yet on a server */}
      <img src={preview} alt="" className="aspect-4/3 w-full object-cover opacity-60" />
      {state === 'failed' ? (
        <div className="grid gap-1 p-2">
          <p className="text-sm font-semibold text-alert">{problem}</p>
          <Button onClick={() => onRetry(id)}>{text.common.tryAgain}</Button>
          <Button variant="quiet" onClick={() => onDismiss(id)}>
            {text.photos.dismiss}
          </Button>
        </div>
      ) : (
        <div className="grid gap-1 p-2 text-sm">
          <span>
            {state === 'sending' ? fill(text.photos.sendingPart, { part }) : text.photos[state]}
          </span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-mist">
            <span className="block h-full bg-ink" style={{ width: `${part}%` }} />
          </span>
        </div>
      )}
    </div>
  )
}
