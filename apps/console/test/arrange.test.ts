import type { Arrangement, PhotoBoard } from '@easybook/contracts/photos'
import { expect, test } from 'vitest'
import { movePhoto, moveSpace, setMain, toArrangement } from '@/lib/arrange'

const start: Arrangement = {
  version: 'v',
  main: [],
  spaces: [
    { id: 'living', photos: ['a', 'b', 'c'] },
    { id: 'pool', photos: ['d'] },
  ],
  unsorted: ['e'],
}
const move = (photoId: string, spaceId: string | null, index: number) => {
  const { spaces, unsorted } = movePhoto(start, { photoId, to: { spaceId, index } })
  return [...spaces.map((space) => space.photos.join('')), unsorted.join('')]
}

test('a photo moves within a space, to another one and to the unsorted ones', () => {
  expect(move('c', 'living', 0)).toEqual(['cab', 'd', 'e'])
  expect(move('a', 'living', 2)).toEqual(['bca', 'd', 'e'])
  expect(move('a', 'pool', 1)).toEqual(['bc', 'da', 'e'])
  expect(move('a', null, 0)).toEqual(['bc', 'd', 'ae'])
  expect(move('e', 'pool', 99)).toEqual(['abc', 'de', ''])
})

test('a space moves one place, and stays when there is none', () => {
  const order = (a: Arrangement) => a.spaces.map((space) => space.id)
  expect(order(moveSpace(start, 'pool', -1))).toEqual(['pool', 'living'])
  expect(order(moveSpace(start, 'living', -1))).toEqual(['living', 'pool'])
  expect(order(moveSpace(start, 'pool', 1))).toEqual(['living', 'pool'])
})

test('main photos are added, moved and removed, and a sixth changes nothing', () => {
  const two = setMain(setMain(start, 'a', 0), 'd', 1)
  expect(two.main).toEqual(['a', 'd'])
  expect(setMain(two, 'd', 0).main).toEqual(['d', 'a'])
  expect(setMain(two, 'a', null).main).toEqual(['d'])
  const five = { ...start, main: ['1', '2', '3', '4', '5'] }
  expect(setMain(five, 'a', 5)).toBe(five)
  expect(setMain(five, '5', 0).main).toEqual(['5', '1', '2', '3', '4'])
})

test('the board is turned into an arrangement with every photo once', () => {
  const photo = (id: string, spaceId: string | null) =>
    ({ id, spaceId, status: 'ready' }) as PhotoBoard['photos'][number]
  const board: PhotoBoard = {
    version: 'v',
    main: ['b'],
    spaces: [{ id: 's', name: 'Pool', details: '' }],
    photos: [photo('a', 's'), photo('b', null)],
  }
  expect(toArrangement(board)).toEqual({
    version: 'v',
    main: ['b'],
    spaces: [{ id: 's', photos: ['a'] }],
    unsorted: ['b'],
  })
})
