import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import type { Me } from '@easybook/contracts/console'
import { expect, type Page } from '@playwright/test'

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
