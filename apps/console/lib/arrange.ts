import { type Arrangement, MAX_MAIN_PHOTOS, type PhotoBoard } from '@easybook/contracts/photos'

export type PhotoMove = { photoId: string; to: { spaceId: string | null; index: number } }

export function toArrangement({ version, main, spaces, photos }: PhotoBoard): Arrangement {
  const inSpace = (id: string | null) =>
    photos.filter((photo) => photo.spaceId === id).map((photo) => photo.id)
  return {
    version,
    main,
    spaces: spaces.map(({ id }) => ({ id, photos: inSpace(id) })),
    unsorted: inSpace(null),
  }
}

export const photosIn = (a: Arrangement, spaceId: string | null) =>
  (spaceId ? a.spaces.find((space) => space.id === spaceId)?.photos : a.unsorted) ?? []

/** `index` is the place in the list without the photo itself. */
export function movePhoto(a: Arrangement, { photoId, to }: PhotoMove): Arrangement {
  const place = (photos: string[], spaceId: string | null) => {
    const others = photos.filter((id) => id !== photoId)
    return spaceId === to.spaceId ? others.toSpliced(to.index, 0, photoId) : others
  }
  return {
    ...a,
    spaces: a.spaces.map(({ id, photos }) => ({ id, photos: place(photos, id) })),
    unsorted: place(a.unsorted, null),
  }
}

export function moveSpace(a: Arrangement, spaceId: string, by: -1 | 1): Arrangement {
  const from = a.spaces.findIndex((space) => space.id === spaceId)
  const space = a.spaces[from]
  const to = from + by
  if (!space || to < 0 || to >= a.spaces.length) return a
  return { ...a, spaces: a.spaces.toSpliced(from, 1).toSpliced(to, 0, space) }
}

/** A null `index` takes the photo out. Unchanged when 5 others are chosen already. */
export function setMain(a: Arrangement, photoId: string, index: number | null): Arrangement {
  const others = a.main.filter((id) => id !== photoId)
  if (index === null) return { ...a, main: others }
  if (others.length >= MAX_MAIN_PHOTOS) return a
  return { ...a, main: others.toSpliced(index, 0, photoId) }
}
