import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const BLUE_HOUSE = '/stays/the-blue-house-wayanad'
const PLAN = 'guests=3&checkIn=2027-01-18&checkOut=2027-01-20'
const places = (page: Page) => page.getByRole('region', { name: /^Places to visit/ })
const similar = (page: Page) => page.getByRole('region', { name: 'More stays like this' })

test('places to visit open on Google Maps, and only when pressed', async ({ page }) => {
  const toGoogle: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.includes('google')) toGoogle.push(request.url())
  })
  await page.goto(BLUE_HOUSE)
  await expect(places(page).getByRole('heading')).toHaveText('Places to visit in Wayanad')
  const links = places(page).getByRole('link')
  await expect(links).toHaveCount(5)
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1/)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(link).toHaveAccessibleName(/opens in a new tab/)
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  }
  await links.last().scrollIntoViewIfNeeded()
  await links.last().focus()
  await page.waitForLoadState('networkidle')
  expect(toGoogle).toEqual([])
})

test('similar stays start in the same town and have live prices', async ({ page, request }) => {
  const html = await (await request.get(BLUE_HOUSE)).text()
  expect(html).toContain('More stays like this')
  expect(html).not.toContain('₹')
  await page.goto(BLUE_HOUSE)
  const cards = similar(page).getByRole('article')
  await expect(cards).toHaveCount(8)
  await expect(cards.first()).toContainText('Wayanad')
  await expect(cards.first()).toContainText('₹')
  await expect(similar(page)).not.toContainText('The Blue House')
  await cards.first().getByRole('heading').getByRole('link').click()
  await expect(page).toHaveURL(/\/stays\/kabani-hill-resort$/)
})

test('dates and guests carry over, and follow a change', async ({ page }) => {
  await page.goto(`${BLUE_HOUSE}?${PLAN}`)
  const link = similar(page).getByRole('heading', { level: 3 }).first().getByRole('link')
  await expect(link).toHaveAttribute('href', new RegExp(`\\?${PLAN}$`))
  await expect(similar(page).getByRole('article').first()).toContainText('2 nights')
  await page.getByRole('button', { name: 'More guests' }).first().click()
  await expect(link).toHaveAttribute('href', new RegExp(`\\?${PLAN.replace('=3', '=4')}$`))
  await link.click()
  await expect(page).toHaveURL(/\?guests=4&checkIn=2027-01-18&checkOut=2027-01-20$/)
})

test('the end of the page is accessible and fits the screen', async ({ page }) => {
  await page.goto(BLUE_HOUSE)
  await expect(similar(page).getByRole('article').first()).toContainText('₹')
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([])
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
})

test('the stay works without its similar stays', async ({ page }) => {
  await page.goto(`http://127.0.0.1:3102${BLUE_HOUSE}`)
  await expect(page.getByText('From ₹1,500').first()).toBeAttached()
  await expect(places(page).getByRole('link')).toHaveCount(5)
  await expect(page.getByRole('contentinfo')).toBeVisible()
  await expect(similar(page)).toHaveCount(0)
})

test('slow similar stays do not hold the stay back', async ({ page }) => {
  await page.goto('http://127.0.0.1:3102/stays/two-leaves-homestay', { waitUntil: 'commit' })
  // They are given up after 4 seconds.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 2500 })
  await expect(places(page)).toBeVisible({ timeout: 500 })
  await page.waitForLoadState('load')
  await expect(similar(page)).toHaveCount(0)
})

test('the row starts afresh when the guests change', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no arrows')
  await page.goto(`${BLUE_HOUSE}?guests=8`)
  const cards = similar(page).getByRole('article')
  const forward = similar(page).getByRole('button', { name: /^More in/ })
  await expect(cards).toHaveCount(3)
  await expect(forward).toHaveCount(0) // all three fit
  const card = page.getByRole('complementary', { name: 'Price, dates' })
  await card.getByRole('button', { name: 'Fewer guests' }).click({ clickCount: 2, delay: 50 })
  await expect(cards).toHaveCount(8)
  await expect(forward).toHaveAttribute('aria-disabled', 'false')

  await forward.click()
  const list = similar(page).getByRole('list')
  await expect.poll(() => list.evaluate((row) => row.scrollLeft)).toBeGreaterThan(100)
  await card.getByRole('button', { name: 'More guests' }).click()
  await expect(cards).toHaveCount(6)
  expect(await list.evaluate((row) => row.scrollLeft)).toBe(0)
})
