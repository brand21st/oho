import sharp from 'sharp'
import { expect, test } from 'vitest'
import { cleanPhoto } from '../src/photos/photo-image.js'
import { picture } from './pictures.js'

test('a sideways phone photo comes out upright, smaller and without its place', async () => {
  const input = await picture(4000, 3000, { orientation: 6, gps: true })
  expect((await sharp(input).metadata()).exif, 'the test photo has details to lose').toBeDefined()
  const { body, width, height } = await cleanPhoto(input)
  expect([width, height]).toEqual([1800, 2400])
  const details = await sharp(body).metadata()
  expect(details).toMatchObject({ format: 'webp', width: 1800, height: 2400 })
  expect([details.exif, details.xmp, details.iptc, details.orientation]).toEqual(
    Array(4).fill(undefined),
  )
})

test('a small photo is not enlarged', async () => {
  const { width, height } = await cleanPhoto(await picture(900, 600, { type: 'png' }))
  expect([width, height]).toEqual([900, 600])
})

test.each([
  ['text', async () => Buffer.from('not a photo')],
  ['nothing', async () => Buffer.alloc(0)],
  [
    'an SVG',
    async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
  ],
  [
    'half a photo',
    async () => {
      const whole = await sharp({
        create: {
          width: 600,
          height: 400,
          channels: 3,
          background: '#222',
          noise: { type: 'gaussian', mean: 128, sigma: 40 },
        },
      })
        .jpeg()
        .toBuffer()
      return whole.subarray(0, whole.length / 2)
    },
  ],
])('%s is refused as unreadable', async (_, make) => {
  await expect(cleanPhoto(await make())).rejects.toMatchObject({ reason: 'unreadable' })
})

test('more than 50 megapixels is refused as too large', async () => {
  await expect(cleanPhoto(await picture(8000, 7000))).rejects.toMatchObject({ reason: 'too_large' })
})
