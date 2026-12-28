'use client'

import { useSyncExternalStore } from 'react'
import { api } from './api'
import { useProperty } from './property'
import { putFile, type UploadItem, Uploads } from './uploads'

export const uploads = new Uploads(api, putFile)
const NONE: UploadItem[] = []

export function useUploads() {
  const { property, business } = useProperty()
  const all = useSyncExternalStore(uploads.subscribe, uploads.items, () => NONE)
  return {
    items: all.filter((item) => item.propertyId === property.id),
    add: (files: File[], spaceId: string | null) =>
      uploads.add({ propertyId: property.id, businessId: business.id }, files, spaceId),
    retry: (id: string) => uploads.retry(id),
    dismiss: (id: string) => uploads.dismiss(id),
  }
}
