import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const row = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const cards = (page: Page) => page.locator('#stays').getByRole('article')

async function openSearch(page: Page) {
  const summary = page.getByRole('button', { name: /^(Anywhere|Start your search)/ })
  if (await summary.isVisible()) await summary.click()
}

test('a row title opens the full list', async ({ page }) => {
  await page.goto('/')
  await expect(row(page, 'Stay in Kerala').getByRole('article')).toHaveCount(10)
  await page.getByRole('link', { name: 'Stay in Kerala' }).click()
  await expect(page).toHaveURL(/\/stays\?where=Kerala$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('10 stays matching “Kerala”')
})

test('all stays can be listed page by page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'All stays' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('24 stays in India')
  await expect(cards(page)).toHaveCount(20)
  await page.getByRole('button', { name: 'Show more stays' }).click()
  await expect(cards(page)).toHaveCount(24)
})

test('older links with a search still work', async ({ page }) => {
  await page.goto('/?where=jaipur&category=heritage')
  await expect(page).toHaveURL(/\/stays\?where=jaipur&amenity=heritage$/)
  await expect(cards(page)).toHaveCount(2)
})
test('searches by place and guests', async ({ page }) => {
  await page.goto('/')
  await openSearch(page)
  await page.getByLabel('Where to?').fill('Munnar')
  await page.getByRole('button', { name: 'More guests' }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(page).toHaveURL(/where=Munnar&guests=3/)
})

test('a search without results can be cleared', async ({ page }) => {
  await page.goto('/stays?where=atlantis')
  await expect(page.getByText('No stays match this search')).toBeVisible()
  await page.getByRole('link', { name: 'Clear search and filters' }).click()
  await expect(cards(page)).toHaveCount(20)
})
test('a broken address still shows stays', async ({ page }) => {
  await page.goto('/stays?guests=abc&kind=castle&where=&min=9&max=1&page=x')
  await expect(cards(page)).toHaveCount(20)
})
test('prices load after the page without moving it', async ({ page, request }) => {
  const html = await (await request.get('/stays')).text()
  expect(html).toContain('Palm Grove House')
  expect(html).not.toContain('₹')

  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/public/stays/prices*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/stays?where=wayanad')
  const blue = cards(page).filter({ hasText: 'The Blue House' })
  const before = await blue.boundingBox()
  release()
  await expect(blue.getByText('From ₹1,500')).toBeVisible()
  expect(await blue.boundingBox()).toEqual(before)
})

test('failed prices say so', async ({ page }) => {
  await page.route('**/api/public/stays/prices*', (route) => route.abort())
  await page.goto('/stays?where=wayanad')
  await expect(cards(page).getByText('Price not available')).toHaveCount(2)
})

test('photos on a card can be changed', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones swipe')
  await page.goto('/stays?where=wayanad')
  const card = cards(page).filter({ hasText: 'The Blue House' })
  const next = card.getByRole('button', { name: 'Next photo of The Blue House' })
  await card.scrollIntoViewIfNeeded()
  await next.focus()
  await expect(next).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('img').nth(1)).toBeInViewport({ ratio: 0.9 })
})

for (const path of [
  '/',
  '/stays',
  '/stays/the-blue-house-wayanad',
  '/stays/the-blue-house-wayanad/photos',
]) {
  test(`${path} meets the page basics`, async ({ page }) => {
    await page.goto(path)
    const price = page.getByText(/From ₹/).filter({ visible: true })
    if (!path.endsWith('/photos')) await expect(price.first()).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
    expect(await page.locator('img:not([alt]), article img[alt=""]').count()).toBe(0)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    await expect(page.getByText('Demo data')).toBeVisible()
  })
}

test('nothing animates with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(
    cards(page)
      .getByText(/From ₹/)
      .first(),
  ).toBeVisible()
  const moving = await page.evaluate(
    () => document.getAnimations().filter((a) => Number(a.effect?.getTiming().duration) > 1).length,
  )
  expect(moving).toBe(0)
})

test('keyboard focus is visible', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to stays' })).toBeFocused()
  for (const link of [
    page.getByRole('link', { name: 'Trending this week' }).first(),
    page.getByRole('button', { name: /^Save / }).first(),
    page.getByRole('tab', { name: 'All places' }),
  ]) {
    await link.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  }
})

test('says so when the API is down, and offers a retry', async ({ page }) => {
  await page.goto('http://127.0.0.1:3101/stays?where=goa')
  await expect(page.getByText('Stays could not be loaded')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('the phone search opens and closes without losing focus', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'wider screens always show the form')
  await page.goto('/')
  const summary = page.getByRole('button', { name: /^(Anywhere|Start your search)/ })
  await expect(summary).toHaveAttribute('aria-expanded', 'false')
  await summary.click()
  await expect(page.getByLabel('Where to?')).toBeFocused()
  await page.getByRole('button', { name: 'Close search' }).click()
  await expect(page.getByLabel('Where to?')).toBeHidden()
  await expect(summary).toBeFocused()
})

test('places can be browsed by category', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'All places' }).focus()
  await page.keyboard.press('ArrowRight')
  const tab = page.getByRole('tab', { name: 'Sea view' })
  await expect(tab).toBeFocused()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Heritage' }).click()
  await page
    .getByRole('tabpanel')
    .getByRole('link', { name: /^Jaipur/ })
    .click()
  await expect(page).toHaveURL(/\/stays\?/)
  await expect(page.getByRole('button', { name: /^Remove Heritage/ })).toBeVisible()
  await expect(cards(page)).toHaveCount(2)
})

test('offers, the coming weekend and trending lead the home page', async ({ page }) => {
  await page.goto('/')
  const names = page.locator('#stays').getByRole('heading', { level: 2 })
  await expect(names.nth(0)).toHaveText('Tonight’s offers')
  await expect(names.nth(1)).toHaveText('Free this weekend')
  await expect(names.nth(2)).toHaveText('Trending this week')
  const offers = row(page, 'Tonight’s offers').getByRole('article')
  await expect(offers).toHaveCount(6)
  await expect(offers.first().locator('s')).toHaveText(/₹/)
  await expect(offers.first()).toContainText(/\d+% off/)
  await expect(row(page, 'Trending this week').getByRole('article')).toHaveCount(4)

  const weekend = row(page, 'Free this weekend').getByRole('article').first()
  await expect(weekend).toContainText(/₹[\d,]+ for 2 nights/)
  await weekend.getByRole('link').click()
  await expect(page).toHaveURL(/guests=2&checkIn=[\d-]+&checkOut=[\d-]+$/)
})

test('a type of stay filters every row', async ({ page }) => {
  await page.goto('/')
  const all = await cards(page).count()
  await page.getByRole('button', { name: 'Homestays' }).click()
  await expect(page.getByRole('button', { name: 'Homestays' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(cards(page).filter({ hasText: /Hotel in|Resort in/ })).toHaveCount(0)
  expect(await cards(page).count()).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'Stay in Kerala' }).click()
  await expect(page).toHaveURL(/kind=homestay/)
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await page.evaluate(() => scrollTo(0, 0)) // the tabs hide once the page has scrolled
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(cards(page)).toHaveCount(all)
})

test('picking a suggested place leads on to the dates', async ({ page }) => {
  await page.goto('/')
  await openSearch(page)
  await page.getByLabel('Where to?').click()
  await page.getByLabel('Where to?').fill('mun')
  await page.getByRole('button', { name: /^Munnar, Kerala/ }).click()
  await expect(page.getByLabel('Where to?')).toHaveValue('Munnar')
  await expect(page.getByRole('dialog', { name: 'When do you arrive?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 stays matching “Munnar”')
})

test('a saved stay is kept, and can be dropped again', async ({ page }) => {
  await page.goto('/')
  const heart = row(page, 'Tonight’s offers').getByRole('button', { name: 'Save Palm Grove House' })
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/saved')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article')).toContainText('Palm Grove House')
  await expect(page.getByRole('article')).toContainText(/₹/)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => v.id)).toEqual([])
  await page.getByRole('button', { name: 'Save Palm Grove House' }).click()
  await expect(page.getByText('Nothing saved yet.')).toBeVisible()
})

test('stays that were opened show up as recently viewed', async ({ page }) => {
  await page.goto('/')
  await expect(row(page, 'Recently viewed')).toHaveCount(0)
  await page.goto('/stays/the-blue-house-wayanad')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Blue House')
  await page.goto('/')
  await expect(row(page, 'Recently viewed').getByRole('article')).toHaveText(/The Blue House/)
})

test('the header shrinks to one small search', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones always show the small search')
  await page.goto('/')
  const start = page.getByRole('button', { name: 'Start your search' })
  await expect(page.getByLabel('Where to?')).toBeVisible()
  await expect(start).toBeHidden()
  await page.mouse.wheel(0, 900)
  await expect(start).toBeVisible()
  await expect(page.getByRole('button', { name: 'Homestays' })).toBeHidden()
  await start.click()
  await expect(page.getByLabel('Where to?')).toBeFocused()
})

test('dragging a card changes its photo without opening it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'touch uses the browser’s own scrolling')
  await page.goto('/stays?where=wayanad')
  const card = cards(page).filter({ hasText: 'The Blue House' })
  await card.scrollIntoViewIfNeeded()
  const box = await card.getByRole('img').first().boundingBox()
  if (!box) throw new Error('No photo')
  await page.mouse.move(box.x + box.width * 0.8, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, box.y + 60, { steps: 8 })
  await page.mouse.up()
  await expect(card.getByRole('img').nth(1)).toBeInViewport({ ratio: 0.9 })
  await expect(page).toHaveURL(/where=wayanad$/)
})

test('search stays within reach while scrolling', async ({ page }) => {
  await page.goto('/')
  await cards(page).last().scrollIntoViewIfNeeded()
  await expect(page.getByRole('search')).toBeInViewport({ ratio: 1 })
})
