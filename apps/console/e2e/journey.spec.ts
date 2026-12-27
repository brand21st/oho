import type { Me } from '@easybook/contracts/console'
import { expect, test } from '@playwright/test'
import {
  addSpace,
  ask,
  choose,
  contact,
  file,
  newOwner,
  property,
  publish,
  space,
  step,
} from './helpers'

test('a new owner sets up a hotel with photos, and a guest takes the tour', async ({
  page,
  browser,
}) => {
  test.slow()
  await newOwner(page)
  await contact(page)
  await property(page, 'Journey House', 'Hotel')
  await page.getByLabel('Name of the room type').fill('Deluxe Room')
  await page.getByLabel('How many rooms?').fill('2')
  await page.getByRole('button', { name: 'Create rooms' }).click()
  await step(page, 'Prices')
  await page.getByLabel('Normal night').fill('4100')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()

  await page.getByRole('link', { name: 'Photos', exact: true }).click()
  for (const [name, count] of [
    ['Living room', 2],
    ['Garden', 1],
  ] as const) {
    await addSpace(page, name, true)
    const files = await Promise.all(Array.from({ length: count }, (_, i) => file(`${i}.jpg`)))
    await choose(page, `Add photos to ${name}`, files)
    await expect(space(page, name).locator('a img')).toHaveCount(count)
  }

  const me = await ask<Me>(page, 'GET', 'me')
  const propertyId = me.businesses[0]?.properties[0]?.id ?? ''
  expect((await publish(page, propertyId)).ok()).toBe(true)
  await page.reload()
  const link = page.getByRole('link', { name: 'See it as a guest' })
  const address = new URL((await link.getAttribute('href')) ?? '', page.url())

  // Someone who has never signed in.
  const visitor = await browser.newContext()
  const guest = await visitor.newPage()
  await guest.goto(address.href)
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Journey House')
  await guest.goto(`${guest.url()}/photos`)
  for (const [name, count] of [
    ['Living room', 2],
    ['Garden', 1],
  ] as const) {
    await expect(guest.getByRole('heading', { name })).toBeVisible()
    await expect(
      guest
        .locator('section')
        .filter({ has: guest.getByRole('heading', { name }) })
        .locator('img'),
    ).toHaveCount(count)
  }
  await visitor.close()
})
