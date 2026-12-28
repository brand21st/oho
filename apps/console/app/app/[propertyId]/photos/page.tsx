'use client'

import { MAX_MAIN_PHOTOS, type OwnerPhoto } from '@easybook/contracts/photos'
import { ExternalLink, Plus } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { NotAvailable } from '@/components/not-available'
import { AddPhotos } from '@/components/photos/add-photos'
import { MainPhotos } from '@/components/photos/main-photos'
import { PhotoPanel } from '@/components/photos/photo-panel'
import { SpaceForm } from '@/components/photos/space-form'
import { SpaceSection } from '@/components/photos/space-section'
import { Button } from '@/components/ui/button'
import { Panel } from '@/components/ui/panel'
import { Loading, LoadProblem, Notice } from '@/components/ui/state'
import { movePhoto } from '@/lib/arrange'
import { useBoard } from '@/lib/board'
import { useProperty, usePropertyDetail } from '@/lib/property'
import { fill, text } from '@/lib/text'
import type { UploadItem } from '@/lib/uploads'
import { usePanel } from '@/lib/use-panel'
import { useUploads } from '@/lib/use-uploads'

export default function PhotosPage() {
  const { can } = useProperty()
  return can('property.edit') ? <Photos /> : <NotAvailable />
}

function Photos() {
  const { data: board, error, refetch, arrange, refresh, saving } = useBoard()
  const detail = usePropertyDetail().data
  const { items, add, retry, dismiss } = useUploads()
  const { open, link, close } = usePanel()
  const [refused, setRefused] = useState<string[]>([])
  if (!board) return error ? <LoadProblem error={error} retry={refetch} /> : <Loading />

  // One that is still being sent shows as an upload, if it comes from this device.
  const photos = board.photos.filter((photo) => photo.status !== 'uploading')
  const isEmpty = photos.length === 0 && board.spaces.length === 0 && items.length === 0
  const addTo = (spaceId: string | null) => (files: File[]) => setRefused(add(files, spaceId))
  const sending = items.filter((item) => item.state !== 'failed').length
  const main = board.main.flatMap((id) => photos.find((photo) => photo.id === id) ?? [])
  // A space can be deleted, here or on another device, while photos for it are on their way.
  const placeOf = (item: UploadItem) =>
    board.spaces.some((space) => space.id === item.spaceId) ? item.spaceId : null
  const section = (id: string | null) => ({
    photos: photos.filter((photo) => photo.spaceId === id),
    uploads: items.filter((item) => placeOf(item) === id),
    main: board.main,
    onAdd: addTo(id),
    onRetry: retry,
    onDismiss: dismiss,
    onDropPhoto: (photoId: string, before: OwnerPhoto | null) =>
      arrange((now) => {
        const list = (id ? now.spaces.find((s) => s.id === id)?.photos : now.unsorted) ?? []
        const index = before ? list.indexOf(before.id) : list.length
        return movePhoto(now, { photoId, to: { spaceId: id, index } })
      }),
  })
  const space = board.spaces.find((item) => item.id === open('space'))
  const chosen = photos.find((photo) => photo.id === open('photo'))

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-6 lg:px-6">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">{text.photos.title}</h1>
          {detail?.status === 'published' && (
            <Button asChild>
              <a href={`/guest/${detail.slug}`} target="_blank" rel="noreferrer">
                {text.photos.guest}
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            </Button>
          )}
        </div>
        {detail && detail.status !== 'published' && (
          <p className="text-leaf">{text.photos.guestLater}</p>
        )}
        <p role="status" className={sending ? 'font-semibold' : 'sr-only'}>
          {sending ? fill(text.photos.status, { n: sending }) : ''}
        </p>
        {refused.length > 0 && (
          <Notice>
            <div role="alert">
              <p>{text.photos.notUsed}</p>
              <ul className="font-normal break-words">
                {refused.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </Notice>
        )}
        {!isEmpty && (
          <div className="flex flex-wrap items-center gap-2">
            <AddPhotos onFiles={addTo(null)} variant="main" />
            <Button asChild>
              <Link href={link('space', 'new')} scroll={false}>
                <Plus aria-hidden="true" className="size-5" />
                {text.photos.addSpace}
              </Link>
            </Button>
            <span className="text-sm text-leaf">{text.photos.formats}</span>
          </div>
        )}
      </div>

      {isEmpty && (
        <section className="grid justify-items-start gap-3 rounded-xl border border-mist bg-white p-6">
          <h2 className="text-2xl font-bold">{text.photos.firstTitle}</h2>
          <p className="max-w-prose text-leaf">{text.photos.firstBody}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <AddPhotos onFiles={addTo(null)} variant="main" />
            <Button asChild>
              <Link href={link('space', 'new')} scroll={false}>
                {text.photos.addSpace}
              </Link>
            </Button>
          </div>
          <p className="text-sm text-leaf">{text.photos.formats}</p>
        </section>
      )}
      {photos.length > 0 && (
        <MainPhotos photos={main} max={MAX_MAIN_PHOTOS} arrange={arrange} saving={saving} />
      )}
      {board.spaces.map((item, i) => (
        <SpaceSection
          key={item.id}
          {...section(item.id)}
          space={item}
          isFirst={i === 0}
          isLast={i === board.spaces.length - 1}
          arrange={arrange}
          saving={saving}
        />
      ))}
      {(photos.some((p) => !p.spaceId) || items.some((item) => !placeOf(item))) && (
        <SpaceSection {...section(null)} arrange={arrange} saving={saving} />
      )}

      {(space || open('space') === 'new') && (
        <Panel
          key={space?.id ?? 'new'}
          title={space ? fill(text.photos.editSpace, { name: space.name }) : text.photos.newSpace}
          onClose={close}
        >
          <SpaceForm
            space={space}
            onDone={async () => {
              await refresh()
              close()
            }}
          />
        </Panel>
      )}
      {chosen && (
        <Panel key={chosen.id} title={text.photos.photoPanel} onClose={close}>
          <PhotoPanel
            photo={chosen}
            board={{ ...board, photos }}
            arrange={arrange}
            saving={saving}
            onDone={async () => {
              await refresh()
              close()
            }}
          />
        </Panel>
      )}
    </div>
  )
}
