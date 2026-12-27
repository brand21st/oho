'use client'

import type { Arrangement, PhotoBoard } from '@easybook/contracts/photos'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from './api'
import { toArrangement } from './arrange'
import { messageOf } from './problems'
import { useProperty } from './property'
import { text } from './text'
import { uploads } from './use-uploads'

/** Every photo and space of the property, and the way to put them in another order. */
export function useBoard() {
  const { property, send } = useProperty()
  const queries = useQueryClient()
  const queryKey = ['photos', property.id]
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const query = useQuery({
    queryKey,
    queryFn: () => send<PhotoBoard>(`properties/${property.id}/photos`),
    refetchInterval: ({ state }) =>
      state.data?.photos.some((photo) => photo.status === 'processing') ? 2000 : false,
  })
  const refresh = () => queries.refetchQueries({ queryKey })

  /** Shows the new order after the API has saved it. True when that worked. */
  async function arrange(change: (now: Arrangement) => Arrangement): Promise<boolean> {
    if (busy.current) return false
    busy.current = true
    setSaving(true)
    try {
      // Photos that are being sent here change the list too, so then it is worth a second try.
      for (let tries = uploads.isBusy() ? 3 : 1; ; tries--) {
        const now = queries.getQueryData<PhotoBoard>(queryKey)
        if (!now) return false
        try {
          const body = change(toArrangement(now))
          const path = `properties/${property.id}/photo-order`
          // A refetch that started before must not bring the old order back.
          await queries.cancelQueries({ queryKey })
          queries.setQueryData(queryKey, await send<PhotoBoard>(path, { method: 'PUT', body }))
          return true
        } catch (error) {
          const isOld = error instanceof ApiError && error.code === 'PHOTOS_CHANGED'
          if (isOld || (error instanceof ApiError && error.code === 'VALIDATION_FAILED')) {
            await refresh()
            if (isOld && tries > 1) continue
            toast.error(text.photos.changed)
          } else toast.error(messageOf(error))
          return false
        }
      }
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  return { ...query, arrange, refresh, saving }
}
