import { expect, test } from '@playwright/test'

test('a card opens its page, and Back returns to the same search and place', async ({ page }) => {
  await page.goto('/stays?kind=homestay')
  const link = page
    .locator('#stays')
    .getByRole('article')
    .last()
    .getByRole('heading')
    .getByRole('link')
  await link.scrollIntoViewIfNeeded()
  const name = await link.textContent()
  const scroll = await page.evaluate(() => scrollY)
  await link.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name ?? '')
  await page.goBack()
  await expect(page.locator('#stays').getByRole('article')).toHaveCount(8)
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => scrollY)) - scroll))
    .toBeLessThan(80)
  await expect(page).toHaveURL(/\?kind=homestay$/)
})

test('shows every room with its price', async ({ page, request }) => {
  const path = '/stays/the-blue-house-wayanad'
  expect(await (await request.get(path)).text()).not.toContain('₹')
  await page.goto(path)
  const rooms = page.getByRole('list', { name: 'Rooms and prices' }).getByRole('listitem')
  await expect(rooms).toHaveCount(3)
  await expect(rooms.nth(0)).toContainText('From ₹1,500')
  await expect(rooms.nth(2)).toContainText('Whole house')
  await expect(rooms.nth(2)).toContainText('From ₹3,000')
  await expect(page.getByRole('complementary', { name: 'Price, dates' })).toContainText(
    'From ₹1,500',
  ) // the cheapest room
  await expect(page.getByText('Online booking opens soon')).toBeVisible()
})

test('the photo viewer opens and closes by keyboard', async ({ page }) => {
  await page.goto('/stays/the-blue-house-wayanad')
  const open = page.getByRole('button', { name: 'See all 5 photos' })
  await open.focus()
  await page.keyboard.press('Enter')
  const viewer = page.getByRole('dialog', { name: 'Photos of The Blue House' })
  await expect(viewer.getByRole('img')).toHaveCount(5)
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(open).toBeFocused()
  await page
    .locator('main')
    .getByRole('button')
    .filter({ has: page.getByRole('img') })
    .first()
    .click()
  await expect(viewer).toBeVisible()
})

test('an unknown stay is a 404 page', async ({ page }) => {
  expect((await page.goto('/stays/prices'))?.status()).toBe(404) // also an API address
  const response = await page.goto('/stays/nowhere')
  expect(response?.status()).toBe(404)
  await expect(page.getByText('This page is not here')).toBeVisible()
  await page.getByRole('link', { name: 'See all stays' }).click()
  await expect(page.locator('#stays').getByRole('article')).toHaveCount(20)
})

test('Try again opens the stay once the API is back', async ({ page }) => {
  const path = '/stays/the-blue-house-wayanad'
  await page.goto(`http://127.0.0.1:3101${path}`)
  await expect(page.getByText('Stays could not be loaded')).toBeVisible()
  // The same website build, but with a working API.
  await page.route(`**${path}?*`, (route) =>
    route.continue({ url: route.request().url().replace(':3101', ':3100') }),
  )
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Blue House')
})

test('the way to the rooms is always in reach', async ({ page, isMobile }) => {
  await page.goto('/stays/the-blue-house-wayanad')
  const button = page.getByRole('link', { name: 'See rooms' }).filter({ visible: true })
  await expect(button).toHaveCount(1)
  if (isMobile) await expect(button).toBeInViewport({ ratio: 1 })
  await button.click()
  await expect(page.getByRole('heading', { name: 'Rooms and prices' })).toBeInViewport()
  await expect(page.getByText('Back Room')).toBeInViewport()
  await expect(page.getByRole('button', { name: /^Dates/ })).toBeInViewport({ ratio: 1 })
  // The bar on phones has done its work; the card on wide screens stays.
  await expect(button).toHaveCount(isMobile ? 0 : 1)
})

test('phones swipe through the photos of a stay', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'wide screens show them side by side')
  await page.goto('/stays/the-blue-house-wayanad')
  const photos = page.locator('main').getByRole('img')
  await photos.first().evaluate((photo) => {
    const row = photo.closest('.scroll-row')
    row?.scrollTo({ left: row.clientWidth, behavior: 'instant' })
  })
  await expect(photos.nth(1)).toBeInViewport({ ratio: 0.9 })
})
