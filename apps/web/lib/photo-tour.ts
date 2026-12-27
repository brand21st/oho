import type { StayDetail, StayPhoto } from '@easybook/contracts'

/** `index` is the photo's place among all photos of the stay. */
export type TourPhoto = StayPhoto & { index: number }
export interface TourSection {
  /** Null for photos that are in no space. */
  name: string | null
  details: string
  photos: TourPhoto[]
}

/** The photos of a stay by space. Those in no space come last. */
export function tourSections({ photos, spaces }: Pick<StayDetail, 'photos' | 'spaces'>) {
  const left = new Map(photos.map((photo, index) => [index, { ...photo, index }]))
  const take = (index: number) => {
    const photo = left.get(index)
    left.delete(index)
    return photo ? [photo] : []
  }
  const sections: TourSection[] = spaces.map(({ name, details, photos }) => ({
    name,
    details,
    photos: photos.flatMap(take),
  }))
  sections.push({ name: null, details: '', photos: [...left.values()] })
  return sections.filter((section) => section.photos.length > 0)
}

/**
 * One large photo, then two side by side, and again. An upright photo is never the large one unless
 * it is left alone, and two photos always share a row.
 */
export function photoRows<T extends Pick<StayPhoto, 'width' | 'height'>>(photos: T[]): T[][] {
  const rows: T[][] = []
  for (let n = 0; n < photos.length; ) {
    const [photo, next] = photos.slice(n, n + 2)
    if (!photo) break
    const large = photo.width > photo.height && rows.at(-1)?.length !== 1 && photos.length - n !== 2
    rows.push(next && !large ? [photo, next] : [photo])
    n += rows.at(-1)?.length ?? 1
  }
  return rows
}
