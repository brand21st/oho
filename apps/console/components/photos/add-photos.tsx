'use client'

import { PHOTO_TYPES } from '@easybook/contracts/photos'
import { ImagePlus } from 'lucide-react'
import { type ComponentProps, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { fill, text } from '@/lib/text'

/** An iPhone turns its own photos into JPG when a page asks for these types. */
export function AddPhotos({
  onFiles,
  to,
  ...props
}: { onFiles: (files: File[]) => void; to?: string } & ComponentProps<typeof Button>) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        {...props}
        aria-label={to && fill(text.photos.addTo, { name: to })}
        onClick={() => input.current?.click()}
      >
        <ImagePlus aria-hidden="true" className="size-5" />
        {text.photos.add}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={PHOTO_TYPES.join(',')}
        onChange={({ target }) => {
          onFiles([...(target.files ?? [])])
          target.value = '' // so the same file can be chosen again
        }}
      />
    </>
  )
}
