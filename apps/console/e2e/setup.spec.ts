import type { Me, OwnerProperty } from '@easybook/contracts/console'
import { expect, type Page, test } from '@playwright/test'
import { ask, checkPage, newHotel, newOwner, signIn } from './helpers'

const next = (page: Page) => page.getByRole('button', { name: 'Continue' }).click()
const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1 })).toHaveText(name)

async function contact(page: Page) {
  await page.getByLabel('Business name').fill('Lake Stays')
  await page.getByLabel('Your name').fill('Asha')
  await page.getByLabel('Your mobile number').fill('98765 43210')
  await next(page)
  await step(page, 'Your property')
}
async function property(page: Page, name: string, kind: string) {
  await page.getByLabel('Name of the property').fill(name)
  await page.getByRole('radio', { name: kind }).check()
  await page.getByLabel('Street address').fill('4 Lake Road')
  await page.getByLabel('Town or city').fill('Munnar')
  await page.getByLabel('State').selectOption('Kerala')
  await page.getByLabel('PIN code').fill('685612')
  const phone = page.getByLabel('Phone number of the property')
  await expect(phone).toHaveAccessibleDescription(/^Guests will see this number on EasyBook/)
  await phone.fill('9876500000')
  await next(page)
  await step(page, 'Rooms')
}
const saved = async (page: Page) => {
  const me = await ask<Me>(page, 'GET', 'me')
  const id = me.businesses[0]?.properties[0]?.id
  return { me, detail: await ask<OwnerProperty>(page, 'GET', `properties/${id}`) }
}

test('a new owner sets up a hotel with two room types', async ({ page }) => {
  await newOwner(page)
  await checkPage(page)
  await contact(page)
  await checkPage(page)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByLabel('Name of the property')).toBeFocused()
  await page.getByLabel('PIN code').fill('0123')
  await property(page, 'Lake House', 'Hotel')

  await page.getByLabel('Name of the room type').fill('Deluxe Room')
  await page.getByLabel('How many rooms?').fill('3')
  await expect(page.getByLabel('Room names')).toHaveValue('101, 102, 103')
  await page.getByRole('button', { name: 'Add another room type' }).click()
  await page.getByLabel('Name of the room type').last().fill('Garden Cottage')
  await page.getByLabel('How many rooms?').last().fill('2')
  await page.getByLabel('First room number or name').last().fill('Garden')
  await page.getByLabel('Room names').last().fill('Garden 1, Garden 5')
  await checkPage(page)
  await page.getByRole('button', { name: 'Create rooms' }).click()

  await step(page, 'Prices')
  await expect(page.getByText('Prices are without GST.')).toBeVisible()
  const deluxe = page.getByRole('region', { name: 'Deluxe Room' })
  await deluxe.getByLabel('Normal night').fill('₹4,100')
  await deluxe.getByLabel('Friday and Saturday night').fill('4900.50')
  const garden = page.getByRole('region', { name: 'Garden Cottage' })
  await garden.getByLabel('Normal night').fill('zero')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(garden.getByLabel('Normal night')).toHaveAccessibleDescription(/amount like/)
  await garden.getByLabel('Normal night').fill('6000')
  await garden.getByLabel('Guests included in the price').fill('4')
  await checkPage(page)
  await page.getByRole('button', { name: 'Finish' }).click()

  await expect(page.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()
  await expect(page.getByText('Lake House is set up.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('101, 102, 103')).toBeVisible()
  const { detail } = await saved(page)
  expect(detail).toMatchObject({ phoneE164: '+919876500000', pinCode: '685612', city: 'Munnar' })
  expect(
    detail.listings.map(({ name, rates }) => [name, rates?.basePaise, rates?.maxAdults]),
  ).toEqual([
    ['Deluxe Room', 410000, 2],
    ['Garden Cottage', 600000, 4],
  ])
  expect(detail.listings[0]?.rates?.weekendPaise).toBe(490050)
})

test('a homestay can also offer the whole home', async ({ page }) => {
  await newOwner(page)
  await contact(page)
  await property(page, 'Hill Home', 'Homestay')
  await page.getByLabel('Name of the room type').fill('Blue Room')
  await page.getByRole('button', { name: 'Add another room type' }).click()
  await page.getByLabel('Name of the room type').last().fill('Red Room')
  await page.getByLabel(/Also offer the whole home/).check()
  await page.getByRole('button', { name: 'Create rooms' }).click()
  await step(page, 'Prices')
  const { detail } = await saved(page)
  expect(
    detail.listings.map(({ name, allocationMode, unitCount }) => [name, allocationMode, unitCount]),
  ).toEqual([
    ['Blue Room', 'any', 1],
    ['Red Room', 'any', 1],
    ['Whole home', 'all', 2],
  ])
})

test('setup goes on where it stopped, also on another device', async ({ page, browser }) => {
  const { email } = await newOwner(page)
  await contact(page)
  const other = await (await browser.newContext()).newPage()
  const again = async (heading: string) => {
    await other.goto('/sign-in')
    await other.evaluate(() => localStorage.clear())
    await other.goto('/sign-in')
    await signIn(other, email)
    await other.waitForURL('**/setup')
    await step(other, heading)
  }
  await again('Your property')
  await property(other, 'Lake House', 'Hotel')
  await again('Rooms')
  await other.getByLabel('Name of the room type').fill('Deluxe Room')
  await other.getByRole('button', { name: 'Create rooms' }).click()
  await again('Prices')
  const { me, detail } = await saved(other)
  expect(me.businesses).toHaveLength(1)
  expect(me.businesses[0]?.properties).toHaveLength(1)
  expect(detail.units).toHaveLength(5)
  await other.context().close()
})

test('a hotel without an address and phone is asked only for those', async ({ page }) => {
  await newOwner(page)
  await ask(page, 'POST', 'tenants', { name: 'Old Stays' })
  await ask(page, 'PATCH', 'me', { name: 'Asha', phone: '9876543210' })
  await ask(page, 'POST', 'properties', { name: 'Old House', kind: 'hotel' })
  await page.goto('/')
  await step(page, 'Address and phone of Old House')
  await checkPage(page)
  await page.getByLabel('Street address').fill('1 Old Road')
  await page.getByLabel('PIN code').fill('12345')
  await page.getByLabel('Phone number of the property').fill('12')
  await next(page)
  await expect(page.getByLabel('PIN code')).toHaveAccessibleDescription('A PIN code has 6 digits.')
  await page.getByLabel('PIN code').fill('685612')
  await next(page)
  await expect(page.getByLabel('Phone number of the property')).toHaveAccessibleDescription(
    /Must be a phone number/,
  )
  await page.getByLabel('Phone number of the property').fill('9876500000')
  await next(page)
  await step(page, 'Rooms')
})

test('adding a property can be left and continued', async ({ page }) => {
  const { propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await page.getByRole('button', { name: 'Switch hotel: Lake House' }).click()
  await page.getByRole('menuitem', { name: 'Add a property' }).click()
  await step(page, 'Your property')
  await property(page, 'Second House', 'Resort')
  await expect(page).toHaveURL(/\/setup\?property=[0-9a-f-]{36}$/)
  await page.reload()
  await step(page, 'Rooms')
  await page.getByLabel('Name of the room type').fill('Tent')
  await page.getByRole('button', { name: 'Create rooms' }).click()
  await step(page, 'Prices')
  await page.getByLabel('Normal night').fill('2000')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('button', { name: 'Switch hotel: Second House' })).toBeVisible()
  await page.getByRole('button', { name: 'Switch hotel: Second House' }).click()
  await checkPage(page)
  await page.getByRole('menuitem', { name: 'Lake House' }).click()
  await expect(page.getByText('Deluxe Room').first()).toBeVisible()
})

test('a lost answer never makes anything twice', async ({ page }) => {
  await newOwner(page)
  await contact(page)
  // The request arrives, but its answer does not.
  const loseAnswer = (path: string) =>
    page.route(
      path,
      async (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        await route.fetch()
        await route.abort()
      },
      { times: 1 },
    )
  await loseAnswer('**/api/properties')
  await page.getByLabel('Name of the property').fill('Lake House')
  await page.getByLabel('Street address').fill('4 Lake Road')
  await page.getByLabel('Town or city').fill('Munnar')
  await page.getByLabel('State').selectOption('Kerala')
  await page.getByLabel('PIN code').fill('685612')
  await page.getByLabel('Phone number of the property').fill('9876500000')
  await next(page)
  await expect(page.locator('form').getByRole('alert')).toContainText('cannot be reached')
  await expect(page.getByLabel('Name of the property')).toHaveValue('Lake House')
  await next(page)
  await step(page, 'Rooms')

  await loseAnswer('**/room-types')
  await page.getByLabel('Name of the room type').fill('Deluxe Room')
  await page.getByLabel('How many rooms?').fill('2')
  await page.getByRole('button', { name: 'Create rooms' }).click()
  await expect(page.locator('form').getByRole('alert')).toContainText('cannot be reached')
  await page.getByRole('button', { name: 'Create rooms' }).click()
  await expect(page.getByText('These rooms already exist: 101, 102')).toBeVisible()
  await next(page)
  await step(page, 'Prices')
  const { me, detail } = await saved(page)
  expect(me.businesses[0]?.properties).toHaveLength(1)
  expect(detail.units).toHaveLength(2)
})
