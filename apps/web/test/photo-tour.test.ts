import { expect, test } from 'vitest'
import { photoRows, tourSections } from '../lib/photo-tour'

const wide = { path: '/w.jpg', alt: 'Wide', width: 3, height: 2 }
const tall = { path: '/t.jpg', alt: 'Tall', width: 2, height: 3 }
const sizes = (photos: (typeof wide)[]) => photoRows(photos).map((row) => row.length)

test.each([
  [0, []],
  [1, [1]],
  [2, [2]],
  [3, [1, 2]],
  [4, [1, 2, 1]],
  [5, [1, 2, 2]],
  [6, [1, 2, 1, 2]],
])('%i photos fill their rows', (count, rows) => {
  expect(sizes(Array(count).fill(wide))).toEqual(rows)
})

test('an upright photo shares its row unless it is the only one left', () => {
  expect(sizes([tall, wide, wide])).toEqual([2, 1])
  expect(sizes([wide, tall, wide, tall])).toEqual([1, 2, 1])
  expect(sizes([tall])).toEqual([1])
})

test('photos follow their spaces, and the rest come last', () => {
  const sections = tourSections({
    photos: [wide, tall, wide],
    spaces: [
      { name: 'Garden', details: 'Hammock', photos: [2, 9] },
      { name: 'Empty', details: '', photos: [] },
    ],
  })
  expect(sections.map(({ name, photos }) => [name, photos.map((p) => p.index)])).toEqual([
    ['Garden', [2]],
    [null, [0, 1]],
  ])
})
