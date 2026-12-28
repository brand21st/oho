import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import type { Me } from '@easybook/contracts/console'
import { expect, type FileChooser, type Page } from '@playwright/test'
import { picture } from '../../api/test/pictures'

export const PASSWORD = 'a long password'
export const freshEmail = () => `owner-${randomUUID().slice(0, 8)}@example.com`

/** Accessibility rules, and nothing wider than the screen. */
export async function checkPage(page: Page) {
  // Colours are measured after everything has faded in.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => [v.id, v.nodes.map((node) => node.html)])).toEqual([])
  const spare = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(spare).toBeLessThanOrEqual(0)
}

/** Signs up with a fresh email, which leads to setup. */
export async function newOwner(page: Page): Promise<{ email: string }> {
  const email = freshEmail()
  await page.goto('/sign-up')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('New password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.waitForURL('**/setup')
  return { email }
}

export async function signIn(page: Page, email: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** Asks the API as the person who is signed in on this page. */
export async function ask<T>(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem('easybook.development-session') ?? '{}').accessToken,
  )
  const response = await page.request.fetch(`/api/${path}`, {
    method,
    data,
    headers: { ...headers, authorization: `Bearer ${token}` },
  })
  const body = await response.text()
  expect(response.ok(), `${method} ${path}: ${body}`).toBe(true)
  return (body ? JSON.parse(body) : undefined) as T
}

export interface NewHotel {
  email: string
  businessId: string
  propertyId: string
  listingId: string
}
/** A new owner with a finished hotel, made through the API. */
export async function newHotel(
  page: Page,
  { rooms = ['101', '102'], name = 'Lake House' } = {},
): Promise<NewHotel> {
  const { email } = await newOwner(page)
  await ask(page, 'POST', 'tenants', { name: 'Lake Stays' })
  await ask(page, 'PATCH', 'me', { name: 'Asha', phone: '9876543210' })
  const { id: propertyId } = await ask<{ id: string }>(page, 'POST', 'properties', {
    name,
    kind: 'hotel',
    city: 'Munnar',
    state: 'Kerala',
    address: '4 Lake Road',
    pinCode: '685612',
    phoneE164: '9876500000',
  })
  const made = await ask<{ listings: { id: string }[] }>(
    page,
    'POST',
    `properties/${propertyId}/room-types`,
    { roomTypes: [{ name: 'Deluxe Room', roomNames: rooms }] },
  )
  const listingId = made.listings[0]?.id ?? ''
  await ask(page, 'PUT', `listings/${listingId}/rates`, {
    basePaise: 410000,
    weekendPaise: 490000,
    includedAdults: 2,
    maxAdults: 3,
    maxChildren: 1,
    extraAdultPaise: 80000,
  })
  const me = await ask<Me>(page, 'GET', 'me')
  return { email, propertyId, listingId, businessId: me.businesses[0]?.id ?? '' }
}
/** The work of EasyBook's team. */
export const publish = (page: Page, propertyId: string) =>
  page.request.post(`http://127.0.0.1:4111/publish/${propertyId}`)

export const next = (page: Page) => page.getByRole('button', { name: 'Continue' }).click()
export const step = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1 })).toHaveText(name)

/** The first step of setup. */
export async function contact(page: Page) {
  await page.getByLabel('Business name').fill('Lake Stays')
  await page.getByLabel('Your name').fill('Asha')
  await page.getByLabel('Your mobile number').fill('98765 43210')
  await next(page)
  await step(page, 'Your property')
}
/** The second step of setup. */
export async function property(page: Page, name: string, kind: string) {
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

export const file = async (name: string) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await picture(640, 480),
})
export const panel = (page: Page) => page.getByRole('dialog')
export const space = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

export async function addSpace(page: Page, name: string, isIdea = false) {
  await page.getByRole('link', { name: 'Add space' }).click()
  if (isIdea) await panel(page).getByRole('button', { name, exact: true }).click()
  else await panel(page).getByLabel('Name of the space').fill(name)
  await panel(page).getByRole('button', { name: 'Save' }).click()
  await expect(space(page, name)).toBeVisible()
  await expect(panel(page)).toBeHidden()
}
/** Chooses files after pressing this button. */
export async function choose(
  page: Page,
  button: string,
  files: Parameters<FileChooser['setFiles']>[0],
) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: button, exact: true }).click()
  await (await chooser).setFiles(files)
}
