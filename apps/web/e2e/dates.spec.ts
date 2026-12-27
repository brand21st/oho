import AxeBuilder from '@axe-core/playwright'
import { addDays, indiaToday } from '@easybook/domain'
import { expect, type Page, test } from '@playwright/test'

// The demo bookings are counted from today: a week ahead several stays are full.
const TODAY = indiaToday(new Date())
const IN = addDays(TODAY, 7)
const OUT = addDays(TODAY, 9)
const DATES = `checkIn=${IN}&checkOut=${OUT}`

const english = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' })
/** "Friday 1 January 2027", as the calendar names its days. */
const dayText = (date: string) => english.format(new Date(date)).replace(',', '')

const cards = (page: Page) => page.locator('#stays').getByRole('article')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const calendar = (page: Page) => page.getByRole('dialog', { name: /^When do you/ })

async function openCalendar(page: Page) {
  const summary = page.getByRole('button', { name: /^(Anywhere|Start your search)/ })
  if (await summary.isVisible()) await summary.click()
  await page.getByRole('button', { name: /^Dates/ }).click()
}

async function pick(page: Page, date: string) {
  await expect(calendar(page)).toBeVisible()
  const day = calendar(page).getByRole('button', { name: dayText(date) })
  if (!(await day.isVisible())) {
    await calendar(page).getByRole('button', { name: 'Later month' }).click()
  }
  await day.click()
}

test('picking dates shows only stays with a free room', async ({ page }) => {
  await page.goto('/')
  await openCalendar(page)
  await pick(page, IN)
  await expect(page.getByRole('heading', { name: 'When do you leave?' })).toBeVisible()
  await pick(page, OUT)
  await expect(calendar(page)).toBeHidden()
  await expect(page.getByRole('button', { name: /^Dates/ })).toBeFocused()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`guests=2&${DATES}$`))
  await expect(title(page)).toHaveText('18 stays in India')
  await expect(cards(page).filter({ hasText: 'Palm Grove House' })).toHaveCount(0)
  await expect(cards(page).first()).toContainText(/a night, ₹[\d,]+ for 2 nights before taxes/)

  const first = cards(page).first().getByRole('heading').getByRole('link')
  await first.click()
  await expect(page).toHaveURL(new RegExp(`/stays/[a-z-]+\\?guests=2&${DATES}$`))
  await page.getByRole('banner').getByRole('link', { name: 'All stays' }).click()
  await expect(title(page)).toHaveText('18 stays in India')
})

test('the calendar works from the keyboard', async ({ page, isMobile }) => {
  await page.goto('/')
  await openCalendar(page)
  await expect(calendar(page)).toBeInViewport({ ratio: 1 })
  const field = await page.getByRole('button', { name: /^Dates/ }).boundingBox()
  const box = await calendar(page).boundingBox()
  // On phones the sheet covers the form; on wide screens it opens under the field.
  if (!isMobile) expect(box?.y).toBeGreaterThanOrEqual((field?.y ?? 0) + (field?.height ?? 0))
  const day = (date: string) => calendar(page).getByRole('button', { name: dayText(date) })
  await expect(day(TODAY)).toBeFocused()
  await page.keyboard.press('ArrowLeft') // the past is out of reach
  await expect(day(TODAY)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(day(addDays(TODAY, 14))).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(day(IN)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageUp')
  await page.keyboard.press('Escape') // an arrival alone means one night
  await expect(calendar(page)).toBeHidden()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`checkIn=${IN}&checkOut=${addDays(IN, 1)}$`))
})

test('the open calendar is accessible and fits the screen', async ({ page }) => {
  await page.goto(`/stays?${DATES}`)
  await openCalendar(page)
  await page.waitForTimeout(500) // it slides in
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  await expect(calendar(page)).toBeInViewport({ ratio: 1 })
  const scrolls = await calendar(page).evaluate(
    (box) => box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight,
  )
  expect(scrolls).toBe(false)
  await calendar(page).getByRole('button', { name: 'Clear dates' }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(title(page)).toHaveText('24 stays in India')
})

test('a stay shows what each room costs, and which are taken', async ({ page }) => {
  await page.goto(`/stays/stillwater-cottages?guests=2&${DATES}`)
  const rooms = page.getByRole('list', { name: 'Rooms and prices' }).getByRole('listitem')
  await expect(rooms.getByText('Not free on these dates')).toHaveCount(1)
  await expect(rooms.getByText(/for 2 nights before taxes/).first()).toBeVisible()
  await page.getByRole('button', { name: /^Dates/ }).click()
  await pick(page, addDays(TODAY, 12))
  await pick(page, addDays(TODAY, 13))
  await expect(page).toHaveURL(new RegExp(`checkIn=${addDays(TODAY, 12)}`))
  await expect(rooms.getByText('Not free on these dates')).toHaveCount(0)
  await expect(rooms.getByText(/for 1 night before taxes/).first()).toBeVisible()
  for (let n = 3; n <= 12; n++) await page.getByRole('button', { name: 'More guests' }).click()
  await expect(rooms.getByText('Too small for your group').first()).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Price, dates' })).toContainText(
    'No room fits these dates and guests',
  )
  await expect(page).toHaveURL(/guests=12/)
})

test('when everything is full, the dates can be dropped', async ({ page }) => {
  await page.goto(`/stays?where=palm%20grove&${DATES}`)
  await expect(page.getByText('Nothing is free on these dates')).toBeVisible()
  await page.getByRole('link', { name: 'See stays without dates' }).click()
  await expect(cards(page)).toHaveCount(1)
})

test('an old link with past dates still shows stays', async ({ page, request }) => {
  await page.goto('/stays?checkIn=2020-01-01&checkOut=2020-01-03')
  await expect(title(page)).toHaveText('24 stays in India')
  expect(await (await request.get(`/stays?${DATES}`)).text()).not.toContain('₹')
})
