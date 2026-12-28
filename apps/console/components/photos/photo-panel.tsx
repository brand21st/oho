'use client'

import { MAX_MAIN_PHOTOS, type OwnerPhoto, type PhotoBoard } from '@easybook/contracts/photos'
import { ArrowLeft, ArrowRight, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { Arrange } from '@/components/photos/main-photos'
import { PhotoImage } from '@/components/photos/photo-image'
import { statusText } from '@/components/photos/space-section'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/ui/confirm'
import { controlClass, Form, Submit, TextField } from '@/components/ui/form'
import { movePhoto, photosIn, setMain } from '@/lib/arrange'
import { messageOf } from '@/lib/problems'
import { useProperty } from '@/lib/property'
import { fill, text } from '@/lib/text'
import { typed } from '@/lib/values'

/** Everything that can be done with one photo, without dragging. */
export function PhotoPanel({
  photo,
  board,
  arrange,
  saving,
  onDone,
}: {
  photo: OwnerPhoto
  board: PhotoBoard
  arrange: Arrange
  saving: boolean
  onDone: () => Promise<unknown>
}) {
  const { send } = useProperty()
  const [asking, setAsking] = useState(false)
  const { id, spaceId } = photo
  const neighbours = board.photos.filter((item) => item.spaceId === spaceId)
  const index = neighbours.findIndex((item) => item.id === id)
  const space = board.spaces.find((item) => item.id === spaceId)?.name ?? text.photos.unsorted
  const isMain = board.main.includes(id)
  const isFull = board.main.length >= MAX_MAIN_PHOTOS

  /** Trades places with the photo that is shown beside it. */
  const step = (by: -1 | 1) =>
    arrange((now) => {
      const beside = neighbours[index + by]
      const to = beside ? photosIn(now, spaceId).indexOf(beside.id) : -1
      return to < 0 ? now : movePhoto(now, { photoId: id, to: { spaceId, index: to } })
    })
  async function again() {
    try {
      await send(`photos/${id}/finish`, { method: 'POST' })
      await onDone()
    } catch (error) {
      toast.error(messageOf(error))
    }
  }

  return (
    <div className="grid gap-6">
      <PhotoImage photo={photo} sizes="(min-width: 40rem) 400px, 100vw" />
      {statusText(photo) && (
        <div role="status" className="grid justify-items-start gap-2 font-semibold">
          {statusText(photo)}
          {photo.status === 'failed' && !photo.failure && (
            <Button onClick={again}>{text.common.tryAgain}</Button>
          )}
        </div>
      )}
      <div className="grid gap-2">
        <p aria-live="polite" className="font-semibold break-words">
          {fill(text.photos.place, { n: index + 1, total: neighbours.length, space })}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={index <= 0} aria-disabled={saving} onClick={() => step(-1)}>
            <ArrowLeft aria-hidden="true" className="size-5" />
            {text.photos.earlier}
          </Button>
          <Button
            disabled={index === neighbours.length - 1}
            aria-disabled={saving}
            onClick={() => step(1)}
          >
            {text.photos.later}
            <ArrowRight aria-hidden="true" className="size-5" />
          </Button>
        </div>
        {board.spaces.length > 0 && (
          <label className="grid gap-1.5">
            <span className="font-semibold">{text.photos.moveTo}</span>
            <select
              value={spaceId ?? ''}
              disabled={saving}
              // Saved at once, so it is not something the panel could lose.
              onInput={(event) => event.stopPropagation()}
              onChange={({ target }) => {
                const to = target.value || null
                arrange((now) =>
                  movePhoto(now, {
                    photoId: id,
                    to: { spaceId: to, index: photosIn(now, to).length },
                  }),
                )
              }}
              className={controlClass}
            >
              {board.spaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              <option value="">{text.photos.unsorted}</option>
            </select>
          </label>
        )}
      </div>
      {photo.status === 'ready' && (
        <div className="grid gap-1.5">
          <Button
            disabled={!isMain && isFull}
            aria-disabled={saving}
            onClick={() => arrange((now) => setMain(now, id, isMain ? null : now.main.length))}
          >
            <Star
              aria-hidden="true"
              className={isMain ? 'size-5 fill-marigold text-marigold' : 'size-5'}
            />
            {isMain ? text.photos.dropMain : text.photos.makeMain}
          </Button>
          {!isMain && isFull && <p className="text-sm text-leaf">{text.photos.mainFull}</p>}
        </div>
      )}
      <Form
        onSave={async (values) => {
          const body = { description: typed(values, 'description') }
          await send(`photos/${id}`, { method: 'PATCH', body })
          toast(text.common.saved)
          await onDone()
        }}
      >
        <TextField
          label={text.photos.description}
          name="description"
          hint={text.photos.descriptionHint}
          optional
          maxLength={200}
          autoComplete="off"
          defaultValue={photo.description}
        />
        <Submit>{text.common.save}</Submit>
      </Form>
      <Button variant="quiet" className="text-alert" onClick={() => setAsking(true)}>
        <Trash2 aria-hidden="true" className="size-5" />
        {text.photos.remove}
      </Button>
      <Confirm
        open={asking}
        title={text.photos.removeTitle}
        body={text.photos.removeBody}
        action={text.photos.remove}
        onCancel={() => setAsking(false)}
        onConfirm={async () => {
          await send(`photos/${id}`, { method: 'DELETE' })
          toast(text.photos.removed)
          await onDone()
        }}
      />
    </div>
  )
}
