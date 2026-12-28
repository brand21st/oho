import type { OwnerProperty } from '@easybook/contracts/console'
import { addDays, indiaToday } from '@easybook/domain'
import { expect, type Page, test } from '@playwright/test'
import { ask, checkPage, newHotel } from './helpers'

const today = indiaToday(new Date())
const panel = (page: Page) => page.getByRole('dialog')
const save = (page: Page) => panel(page).getByRole('button', { name: 'Save', exact: true }).click()
const card = (page: Page, name: string) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name }) })

test('room types: add, price, rename and switch off', async ({ page }) => {
  const { propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await expect(page.getByText(/without GST.*new bookings only/)).toBeVisible()
  await expect(card(page, 'Deluxe Room')).toContainText('2 rooms · sleeps 2, up to 3')
  await checkPage(page)

  await page.getByRole('link', { name: 'Add room type' }).click()
  await panel(page).getByLabel('Name of the room type').fill('Garden Cottage')
  await panel(page).getByLabel('First room number or name').fill('201')
  await checkPage(page)
  await panel(page).getByRole('button', { name: 'Create rooms' }).click()
  await expect(page.getByRole('dialog', { name: 'Prices of Garden Cottage' })).toBeVisible()
  await checkPage(page)
  await panel(page).getByRole('button', { name: 'Close' }).click()
  const garden = card(page, 'Garden Cottage')
  await expect(garden).toContainText('No price yet. Guests cannot book it.')

  await garden.getByRole('link', { name: /Set prices/ }).click()
  await panel(page).getByLabel('Normal night').fill('5500')
  await panel(page).getByLabel('Friday and Saturday night').fill('6500')
  await panel(page).getByLabel('Extra adult, each night').fill('900')
  await panel(page).getByLabel('Most adults in one room').fill('1')
  await panel(page).getByLabel('Shortest stay in nights').fill('2')
  await save(page)
  await expect(panel(page).getByLabel('Most adults in one room')).toHaveAccessibleDescription(
    /at least the number of included adults/,
  )
  await panel(page).getByLabel('Most adults in one room').fill('4')
  await save(page)
  await expect(panel(page)).toBeHidden()
  await page.reload()
  for (const shown of ['₹5,500', '₹6,500', '₹900', '2 nights', 'sleeps 2, up to 4']) {
    await expect(garden).toContainText(shown)
  }

  await garden.getByRole('link', { name: 'Edit Garden Cottage' }).click()
  await panel(page).getByLabel('Name of the room type').fill('Hill Cottage')
  await panel(page)
    .getByLabel(/Description/)
    .fill('A view of the hills')
  await panel(page).getByLabel('Guests can book this room type').uncheck()
  await save(page)
  await expect(card(page, 'Hill Cottage')).toContainText('Switched off')
  await page.reload()
  await expect(card(page, 'Hill Cottage')).toContainText('Switched off')
})

test('rooms: add, rename, and refuse to switch off a booked one', async ({ page }) => {
  const { propertyId, listingId } = await newHotel(page, { rooms: ['101'] })
  await page.goto(`/app/${propertyId}/rooms`)
  await page.getByRole('link', { name: 'Add room', exact: true }).click()
  await panel(page).getByLabel('Room number or name').fill('101')
  await save(page)
  await expect(panel(page).getByLabel('Room number or name')).toHaveAccessibleDescription(
    'Another room already has this name',
  )
  await panel(page).getByLabel('Room number or name').fill('102')
  await panel(page).getByLabel('Deluxe Room').check()
  await checkPage(page)
  await save(page)
  await expect(card(page, 'Deluxe Room')).toContainText('101, 102')

  await page.getByRole('link', { name: /^102/ }).click()
  await panel(page).getByLabel('Room number or name').fill('Lotus')
  await panel(page).getByLabel('Deluxe Room').uncheck()
  await save(page)
  await expect(page.getByRole('link', { name: /^Lotus/ })).toContainText('Not in any room type')
  await expect(card(page, 'Deluxe Room')).toContainText('1 room')

  const booking = await ask<{ reference: string }>(
    page,
    'POST',
    `properties/${propertyId}/bookings`,
    {
      listingId,
      checkIn: addDays(today, 3),
      checkOut: addDays(today, 5),
      adults: 2,
      guest: { name: 'Meera', phone: '9876511111' },
      source: 'phone',
      confirmNow: true,
    },
    { 'idempotency-key': 'console-rooms-booking-1' },
  )
  await page.getByRole('link', { name: /^101/ }).click()
  await panel(page).getByLabel('This room is in use').uncheck()
  await save(page)
  await expect(panel(page).getByRole('alert')).toContainText(booking.reference)
  const detail = await ask<OwnerProperty>(page, 'GET', `properties/${propertyId}`)
  expect(detail.units.find((unit) => unit.name === '101')?.active).toBe(true)
})

test('special prices for dates, and back to normal', async ({ page }) => {
  const { propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await page.getByRole('button', { name: 'Month after' }).click()
  const month = addDays(`${today.slice(0, 7)}-28`, 6).slice(0, 7)
  const special = page.getByRole('link', { name: /special price$/ })
  await page.getByRole('link', { name: 'Set price for dates' }).click()
  await panel(page).getByLabel('From night').fill(`${month}-01`)
  await panel(page).getByLabel('To night').fill(`${month}-14`)
  for (const day of ['Sunday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
    await panel(page).getByLabel(day, { exact: true }).uncheck()
  }
  await panel(page).getByLabel('Price for a night').fill('7,250')
  await checkPage(page)
  await save(page)
  await expect(panel(page)).toBeHidden()
  await expect(special).toHaveCount(2)
  await expect(special.first()).toHaveAccessibleName(/^Monday.*₹7,250/)
  await checkPage(page)

  await special.first().click()
  await panel(page).getByLabel('Back to normal price').check()
  await save(page)
  await expect(special).toHaveCount(1)

  await page.getByRole('link', { name: 'Set price for dates' }).click()
  await panel(page).getByLabel('From night').fill(addDays(today, -1))
  await panel(page).getByLabel('To night').fill(today)
  await panel(page).getByLabel('Price for a night').fill('100')
  await save(page)
  await expect(panel(page).getByLabel('From night')).toHaveAccessibleDescription(/in the past/)
})

test('a panel asks before losing what was typed, and Back closes it', async ({ page }) => {
  const { propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await page.getByRole('link', { name: 'Edit Deluxe Room' }).click()
  await expect(page).toHaveURL(/\?edit=/)
  await page.goBack()
  await expect(panel(page)).toBeHidden()
  await page.getByRole('link', { name: 'Edit Deluxe Room' }).click()
  await panel(page).getByLabel('Name of the room type').fill('Something else')
  await page.keyboard.press('Escape')
  const question = page.getByRole('alertdialog', { name: 'Close without saving?' })
  await checkPage(page)
  await question.getByRole('button', { name: 'Keep editing' }).click()
  await expect(panel(page).getByLabel('Name of the room type')).toHaveValue('Something else')
  await page.keyboard.press('Escape')
  await question.getByRole('button', { name: 'Close without saving' }).click()
  await expect(panel(page)).toBeHidden()
  await expect(card(page, 'Deluxe Room')).toBeVisible()
})

test('a failed save keeps what was typed', async ({ page }) => {
  const { propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await page.getByRole('link', { name: /Change prices/ }).click()
  await panel(page).getByLabel('Normal night').fill('4,500')
  await page.route('**/rates', (route) => route.abort())
  await save(page)
  await expect(panel(page).getByRole('alert')).toContainText('Nothing was saved')
  await expect(panel(page).getByLabel('Normal night')).toHaveValue('4,500')
  await page.unroute('**/rates')
  await save(page)
  await expect(card(page, 'Deluxe Room')).toContainText('₹4,500')
})
