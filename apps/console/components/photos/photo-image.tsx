import type { OwnerPhoto } from '@easybook/contracts/photos'
import Image from 'next/image'
import { cn } from '@/lib/cn'

export function PhotoImage({
  photo,
  className,
  sizes = '(min-width: 64rem) 220px, 50vw',
}: {
  photo: OwnerPhoto
  className?: string
  sizes?: string
}) {
  return (
    <div className={cn('relative aspect-4/3 overflow-hidden rounded-lg bg-mist', className)}>
      {photo.path && (
        <Image
          src={photo.path}
          alt={photo.description}
          fill
          sizes={sizes}
          draggable={false}
          className="object-cover"
        />
      )}
    </div>
  )
}
