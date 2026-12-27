import { expect, test } from '@playwright/test'

const SITE = 'http://127.0.0.1:3102' // its API has one uploaded photo

test('uploaded photos come through the website, also in smaller sizes', async ({ request }) => {
  const photo = '/media/photos/hotel/one.webp'
  expect((await request.get(SITE + photo)).status()).toBe(200)
  const small = await request.get(
    `${SITE}/_next/image?url=${encodeURIComponent(photo)}&w=640&q=75`,
    { headers: { accept: 'image/webp' } },
  )
  expect(small.status()).toBe(200)
  expect(small.headers()['content-type']).toBe('image/webp')
  expect((await request.get(`${SITE}/media/photos/hotel/none.webp`)).status()).not.toBe(200)
})
