import type { PhotoBoard } from '@easybook/contracts/photos'
import { expect, type FileChooser, type Page, test } from '@playwright/test'
import { picture } from '../../api/test/pictures'
import { ask, checkPage, newHotel, publish } from './helpers'

const file = async (name: string) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await picture(640, 480),
})
const three = () => Promise.all(['1.jpg', '2.jpg', '3.jpg'].map(file))
const panel = (page: Page) => page.getByRole('dialog')
const space = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const photos = (page: Page, name: string) =>
  space(page, name).getByRole('link', { name: /^Photo \d/ })
const ready = (page: Page, name: string) => space(page, name).locator('a img')
const board = (page: Page, propertyId: string) =>
  ask<PhotoBoard>(page, 'GET', `properties/${propertyId}/photos`)

async function open(page: Page) {
  const hotel = await newHotel(page)
  await page.goto(`/app/${hotel.propertyId}/photos`)
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible()
  return hotel
}
async function addSpace(page: Page, name: string, isIdea = false) {
  await page.getByRole('link', { name: 'Add space' }).click()
  if (isIdea) await panel(page).getByRole('button', { name, exact: true }).click()
  else await panel(page).getByLabel('Name of the space').fill(name)
  await panel(page).getByRole('button', { name: 'Save' }).click()
  await expect(space(page, name)).toBeVisible()
  await expect(panel(page)).toBeHidden()
}
async function choose(page: Page, button: string, files: Parameters<FileChooser['setFiles']>[0]) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: button, exact: true }).click()
  await (await chooser).setFiles(files)
}

test('photos are added to spaces and sorted with buttons only', async ({ page }) => {
  const { propertyId } = await open(page)
  await expect(page.getByRole('heading', { name: 'Add your first photos' })).toBeVisible()
  await checkPage(page)
  await addSpace(page, 'Living room', true)
  await addSpace(page, 'Pool deck')
  await choose(page, 'Add photos to Living room', await three())
  await expect(page.getByRole('status').first()).toHaveText(/Adding photos: \d left/)
  await expect(ready(page, 'Living room')).toHaveCount(3)
  await checkPage(page)
  const first = await board(page, propertyId)

  // The last photo goes to the other space, and the second one place up.
  await photos(page, 'Living room').nth(2).click()
  await expect(panel(page).getByText('Photo 3 of 3 in Living room')).toBeVisible()
  await checkPage(page)
  await panel(page).getByLabel('Space').selectOption('Pool deck')
  await expect(panel(page).getByText('Photo 1 of 1 in Pool deck')).toBeVisible()
  await panel(page).getByRole('button', { name: 'Close' }).click()
  await photos(page, 'Living room').nth(1).click()
  await panel(page).getByRole('button', { name: 'Earlier' }).click()
  await expect(panel(page).getByText('Photo 1 of 2 in Living room')).toBeVisible()
  await panel(page)
    .getByLabel(/What does it show/)
    .fill('Sofa by the window')
  await panel(page).getByRole('button', { name: 'Save' }).click()
  await expect(panel(page)).toBeHidden()

  await page.reload()
  await expect(photos(page, 'Living room').first()).toHaveAccessibleName(/Sofa by the window/)
  await expect(photos(page, 'Pool deck')).toHaveCount(1)
  const ids = first.photos.map((photo) => photo.id)
  expect((await board(page, propertyId)).photos.map((photo) => photo.id)).toEqual([
    ids[1],
    ids[0],
    ids[2],
  ])

  await page.getByRole('button', { name: 'Move Pool deck up' }).click()
  await expect(page.getByRole('button', { name: 'Move Pool deck up' })).toBeDisabled()
  await page.getByRole('link', { name: 'Edit Pool deck' }).click()
  await panel(page).getByRole('button', { name: 'Delete this space' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('Its photos stay')
  await question.getByRole('button', { name: 'Delete this space' }).click()
  await expect(photos(page, 'Not in a space yet')).toHaveCount(1)
})

test('on a computer, a photo can be dragged to another place', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones use the buttons')
  const { propertyId } = await open(page)
  await addSpace(page, 'Pool deck')
  await choose(page, 'Add photos', await three())
  await expect(ready(page, 'Not in a space yet')).toHaveCount(3)
  const before = (await board(page, propertyId)).photos.map((photo) => photo.id)
  await photos(page, 'Not in a space yet').nth(2).dragTo(photos(page, 'Not in a space yet').nth(0))
  await expect
    .poll(async () => (await board(page, propertyId)).photos.map((photo) => photo.id))
    .toEqual([before[2], before[0], before[1]])
  await photos(page, 'Not in a space yet').nth(0).dragTo(space(page, 'Pool deck'))
  await expect(photos(page, 'Pool deck')).toHaveCount(1)
})

test('guests see the main photos first', async ({ page }) => {
  const { propertyId } = await open(page)
  await choose(page, 'Add photos', await three())
  await expect(ready(page, 'Not in a space yet')).toHaveCount(3)
  await expect(page.getByText('None chosen')).toBeVisible()
  for (const i of [2, 1]) {
    await photos(page, 'Not in a space yet').nth(i).click()
    await panel(page).getByRole('button', { name: 'Make it a main photo' }).click()
    await expect(
      panel(page).getByRole('button', { name: 'Take it out of the main photos' }),
    ).toBeVisible()
    await panel(page).getByRole('button', { name: 'Close' }).click()
  }
  await page.getByRole('button', { name: 'Move main photo 2 earlier' }).click()
  const all = (await board(page, propertyId)).photos
  await expect
    .poll(async () => (await board(page, propertyId)).main)
    .toEqual([all[1]?.id, all[2]?.id])
  await expect(page.getByText('2 of 5 chosen')).toBeVisible()
  await expect(page.getByText('Guests see your photos when')).toBeVisible()
  await checkPage(page)

  await publish(page, propertyId)
  await page.reload()
  const guestPage = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'See it as a guest' }).click()
  const guest = await guestPage
  const shown = guest.locator('main img')
  await expect(shown.first()).toBeAttached()
  const sources = await shown.evaluateAll((images) =>
    images.map((image) => decodeURIComponent((image as HTMLImageElement).src)),
  )
  expect(sources[0]).toContain(all[1]?.id)
  expect(sources[1]).toContain(all[2]?.id)
})

test('the last photo of a property that guests can see has to stay', async ({ page }) => {
  const { propertyId } = await open(page)
  await choose(page, 'Add photos', await three())
  await expect(ready(page, 'Not in a space yet')).toHaveCount(3)
  await publish(page, propertyId)
  for (const left of [2, 1]) {
    await photos(page, 'Not in a space yet').first().click()
    await panel(page).getByRole('button', { name: 'Delete photo' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete photo' }).click()
    await expect(photos(page, 'Not in a space yet')).toHaveCount(left)
  }
  await photos(page, 'Not in a space yet').first().click()
  await panel(page).getByRole('button', { name: 'Delete photo' }).click()
  const question = page.getByRole('alertdialog')
  await checkPage(page)
  await question.getByRole('button', { name: 'Delete photo' }).click()
  await expect(question.getByRole('alert')).toContainText('it needs a photo')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await panel(page).getByRole('button', { name: 'Close' }).click()
  await expect(photos(page, 'Not in a space yet')).toHaveCount(1)
})

test('when the connection drops, trying again makes no copies', async ({ page }) => {
  const { propertyId } = await open(page)
  let sent = 0
  await page.route('**/media/uploads/**', (route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    return ++sent === 1 ? route.fallback() : route.abort()
  })
  await choose(page, 'Add photos', await three())
  await expect(page.getByText('Not added. Check your internet.')).toHaveCount(2)
  await expect(ready(page, 'Not in a space yet')).toHaveCount(1)
  await checkPage(page)
  await page.unroute('**/media/uploads/**')
  await page.getByRole('button', { name: 'Try again' }).first().click()
  await expect(ready(page, 'Not in a space yet')).toHaveCount(2)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(ready(page, 'Not in a space yet')).toHaveCount(3)
  const { photos: saved } = await board(page, propertyId)
  expect(saved.map((photo) => photo.status)).toEqual(['ready', 'ready', 'ready'])
})

test('photos go on being sent on another screen, and closing asks first', async ({ page }) => {
  await open(page)
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/media/uploads/**', async (route) => {
    await held
    await route.fallback()
  })
  await choose(page, 'Add photos', [await file('1.jpg')])
  await expect(page.getByText('Adding photos: 1 left')).toBeVisible()
  const asked = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const dialog = await asked
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  await page.getByRole('link', { name: 'Rooms & prices' }).click()
  await expect(page.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()
  release()
  await page.getByRole('link', { name: 'Photos', exact: true }).click()
  await expect(ready(page, 'Not in a space yet')).toHaveCount(1)
})

test('files that cannot be used are named, and the others are added', async ({ page }) => {
  await open(page)
  await choose(page, 'Add photos', [
    { name: 'IMG_1.heic', mimeType: 'image/heic', buffer: Buffer.from('x') },
    { name: 'large.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(16_000_000) },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') },
    await file('good.jpg'),
  ])
  await expect(page.getByText('IMG_1.heic: Please upload a JPG, PNG or WebP photo.')).toBeVisible()
  await expect(page.getByText('large.jpg: Photos can be up to 15 MB.')).toBeVisible()
  await expect(page.getByText('This file could not be opened as a photo.')).toBeVisible()
  await expect(ready(page, 'Not in a space yet')).toHaveCount(1)
})

test('a change on another device is told, and nothing is lost', async ({ page }) => {
  const { propertyId } = await open(page)
  await choose(page, 'Add photos', await three())
  await expect(ready(page, 'Not in a space yet')).toHaveCount(3)
  const now = await board(page, propertyId)
  const ids = now.photos.map((photo) => photo.id)
  await photos(page, 'Not in a space yet').first().click()
  await ask(page, 'PUT', `properties/${propertyId}/photo-order`, {
    version: now.version,
    main: [],
    spaces: [],
    unsorted: ids.toReversed(),
  })
  await panel(page).getByRole('button', { name: 'Later' }).click()
  await expect(page.getByText('Photos changed on another device')).toBeVisible()
  await expect(panel(page).getByText('Photo 3 of 3')).toBeVisible()
  expect((await board(page, propertyId)).photos.map((photo) => photo.id)).toEqual(ids.toReversed())
})
