import { expect, test } from '@playwright/test'
import {
  checkPage,
  freshEmail,
  newHotel,
  newOwner,
  PASSWORD,
  panel,
  signIn,
  space,
} from './helpers'

test('signing up leads to setup, and signing out leaves nothing behind', async ({ page }) => {
  await page.goto('/sign-up')
  await checkPage(page)
  await newOwner(page)
  await expect(page.getByRole('heading', { name: "Let's set up your hotel" })).toBeVisible()
  await page.getByRole('button', { name: 'Your account' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await checkPage(page)
})

test('a hotel stays open after a reload, and is hidden after signing out', async ({ page }) => {
  const { propertyId, email } = await newHotel(page)
  await page.goto('/')
  await expect(page).toHaveURL(`/app/${propertyId}/rooms`)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()
  await page.getByRole('button', { name: 'Your account' }).click()
  await expect(page.getByRole('menu')).toContainText(email)
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByText('Deluxe Room')).toBeHidden()
})

test('an address opened while signed out comes back after signing in', async ({ page }) => {
  const { propertyId, email } = await newHotel(page)
  await page.evaluate(() => localStorage.removeItem('easybook.development-session'))
  await page.goto(`/app/${propertyId}/rooms?room=new`)
  await expect(page).toHaveURL(/\/sign-in\?next=/)
  await signIn(page, email)
  await expect(page).toHaveURL(`/app/${propertyId}/rooms?room=new`)
  await expect(page.getByRole('dialog', { name: 'New room' })).toBeVisible()
})

test('problems show at the field, and the typed email stays', async ({ page }) => {
  await page.goto('/sign-in')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Email')).toBeFocused()
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Please fill this in.')
  await page.getByLabel('Email').fill('not an email')
  await page.getByLabel('Password', { exact: true }).fill('short')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription(/check the email/)
  await page.getByLabel('Email').fill('a@example.com')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('form').getByRole('alert')).toContainText('not right')
  await expect(page.getByLabel('Email')).toHaveValue('a@example.com')
  await checkPage(page)
})

test('without a connection, signing in says so', async ({ page }) => {
  await page.goto('/sign-in')
  await page.route('**/api/dev/sign-in', (route) => route.abort())
  await signIn(page, 'a@example.com')
  await expect(page.locator('form').getByRole('alert')).toContainText('Check your internet')
})

test('a forgotten password', async ({ page }) => {
  await page.goto('/sign-in')
  await page.getByRole('link', { name: 'Forgot your password?' }).click()
  await checkPage(page)
  await page.getByLabel('Email').fill(freshEmail())
  await page.getByRole('button', { name: 'Send the link' }).click()
  await expect(page.getByRole('status')).toHaveText(
    'If this email has an account, a link is on its way.',
  )
  // Without a session from the email, the link was used before or is too old.
  await page.goto('/reset-password')
  await expect(page.getByRole('heading', { name: /used or is too old/ })).toBeVisible()
  await checkPage(page)
  await page.getByRole('link', { name: 'Get a new link' }).click()
  await expect(page).toHaveURL(/forgot-password/)
})

test('a new password signs the person in', async ({ page }) => {
  await newOwner(page)
  await page.goto('/reset-password')
  await page.getByLabel('New password').fill('short')
  await page.getByRole('button', { name: 'Save and sign in' }).click()
  await expect(page.getByLabel('New password')).toHaveAccessibleDescription(/stronger password/)
  await page.getByLabel('New password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Save and sign in' }).click()
  await expect(page).toHaveURL(/\/setup$/)
})

test('a hotel of someone else is not available', async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage()
  const { propertyId } = await newHotel(other)
  await newHotel(page)
  await page.goto(`/app/${propertyId}/rooms`)
  await expect(page.getByRole('heading', { name: 'This page is not available' })).toBeVisible()
  await checkPage(page)
  await page.getByRole('link', { name: 'Go to the start page' }).click()
  await expect(page.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()
  await other.context().close()
})

test('pages cannot be framed or found by search engines', async ({ request }) => {
  const headers = (await request.get('/sign-in')).headers()
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers['x-robots-tag']).toBe('noindex')
})

test('when the sign-in runs out, typed text stays and can be saved', async ({ page, context }) => {
  const { email, propertyId } = await newHotel(page)
  await page.goto(`/app/${propertyId}/photos?space=new`)
  const name = panel(page).getByLabel('Name of the space')
  await name.fill('Pool deck')
  const other = await context.newPage()
  await other.goto('/sign-in')
  await other.evaluate(() => {
    const key = 'easybook.development-session'
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    const expiresAt = new Date(0).toISOString()
    localStorage.setItem(key, JSON.stringify({ ...saved, expiresAt }))
  })
  await panel(page).getByRole('button', { name: 'Save' }).click()
  await expect(panel(page).getByRole('alert')).toContainText('Sign in again')
  await expect(name).toHaveValue('Pool deck')
  await other.goto('/sign-in')
  await signIn(other, email)
  await expect(other.getByRole('heading', { name: 'Rooms & prices' })).toBeVisible()
  await panel(page).getByRole('button', { name: 'Save' }).click()
  await expect(space(page, 'Pool deck')).toBeVisible()
})
