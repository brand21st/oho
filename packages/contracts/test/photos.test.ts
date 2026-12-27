import { expect, test } from 'vitest'
import { arrangementSchema, SPACE_IDEAS, uploadSchema } from '../src/photos.js'

test('the ready names can all be used, once each', () => {
  expect(SPACE_IDEAS).toHaveLength(14)
  expect(new Set(SPACE_IDEAS).size).toBe(14)
})

test('ids are compared in one form, as the database writes them', () => {
  const id = '6F9619FF-8B86-4011-B42D-00CF4FC964FF'
  const file = { id, spaceId: null, contentType: 'image/png', bytes: 1 }
  expect(uploadSchema.parse(file).id).toBe(id.toLowerCase())
  const order = { version: 'v', main: [id], spaces: [{ id, photos: [id] }], unsorted: [] }
  expect(arrangementSchema.parse(order).main).toEqual([id.toLowerCase()])
})
