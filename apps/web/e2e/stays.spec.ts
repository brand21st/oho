import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const cards = (page: Page) => page.locator('#stays').getByRole('article')

async function openSearch(page: Page) {
  const summary = page.getByRole('button', { name: /^Anywhere/ })
  if (await summary.isVisible()) await summary.click()
}

test('shows 24 stays; filters change the address and Back restores them', async ({ page }) => {
  await page.goto('/')
  await expect(cards(page)).toHaveCount(24)
  await page.getByRole('link', { name: 'Homestays' }).click()
  await expect(cards(page)).toHaveCount(8)
  await expect(page).toHaveURL(/\?kind=homestay$/)
  await expect(page.getByRole('link', { name: 'Homestays' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await page.goBack()
  await expect(cards(page)).toHaveCount(24)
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
  await page.goto('/?where=atlantis')
  await expect(page.getByText('No stays match this search')).toBeVisible()
  await page.getByRole('link', { name: 'Clear search' }).click()
  await expect(cards(page)).toHaveCount(24)
})

test('a broken address still shows stays', async ({ page }) => {
  await page.goto('/?guests=abc&kind=castle&where=')
  await expect(cards(page)).toHaveCount(24)
})

test('prices load after the page without moving it', async ({ page, request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('The Blue House')
  expect(html).not.toContain('₹')

  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/public/stays/prices*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/?where=wayanad')
  const blue = cards(page).filter({ hasText: 'The Blue House' })
  const before = await blue.boundingBox()
  release()
  await expect(blue.getByText('From ₹1,500 + taxes')).toBeVisible()
  expect(await blue.boundingBox()).toEqual(before)
})

test('failed prices say so', async ({ page }) => {
  await page.route('**/api/public/stays/prices*', (route) => route.abort())
  await page.goto('/?where=wayanad')
  await expect(page.getByText('Price not available')).toHaveCount(2)
})

test('photos on a card can be changed', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones swipe')
  await page.goto('/?where=wayanad')
  const card = cards(page).filter({ hasText: 'The Blue House' })
  const next = card.getByRole('button', { name: 'Next photo of The Blue House' })
  await card.scrollIntoViewIfNeeded()
  await next.focus()
  await expect(next).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('img').nth(1)).toBeInViewport({ ratio: 0.9 })
})

for (const path of ['/', '/stays/the-blue-house-wayanad']) {
  test(`${path} meets the page basics`, async ({ page }) => {
    await page.goto(path)
    await expect(
      page
        .getByText(/From ₹/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible()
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
  for (const name of ['Homestays', 'The Blue House']) {
    const link = page.getByRole('link', { name, exact: true })
    await link.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  }
})

test('says so when the API is down, and offers a retry', async ({ page }) => {
  await page.goto('http://127.0.0.1:3101/?where=goa')
  await expect(page.getByText('Stays could not be loaded')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('the phone search opens and closes without losing focus', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'wider screens always show the form')
  await page.goto('/')
  const summary = page.getByRole('button', { name: /^Anywhere/ })
  await expect(summary).toHaveAttribute('aria-expanded', 'false')
  await summary.click()
  await expect(page.getByLabel('Where to?')).toBeFocused()
  await page.getByRole('button', { name: 'Close search' }).click()
  await expect(page.getByLabel('Where to?')).toBeHidden()
  await expect(summary).toBeFocused()
})

const categories = (page: Page) => page.getByRole('navigation', { name: 'Browse by category' })

test('a category circle filters the stays and keeps the rest of the search', async ({ page }) => {
  await page.goto('/?kind=hotel')
  await categories(page).getByRole('link', { name: 'Heritage' }).click()
  await expect(cards(page)).toHaveCount(5)
  await expect(page).toHaveURL(/\?kind=hotel&category=heritage$/)
  await expect(categories(page).locator('[aria-current]')).toHaveText('Heritage')
  await expect(cards(page).getByText(/From ₹/)).toHaveCount(5)

  await openSearch(page)
  await page.getByLabel('Where to?').fill('Jaipur')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(page).toHaveURL(/category=heritage/)

  await categories(page).getByRole('link', { name: 'All' }).click()
  await expect(page).not.toHaveURL(/category/)
})

test('the chosen category is in view when its link is opened', async ({ page }) => {
  await page.goto('/?category=heritage')
  await expect(categories(page).getByRole('link', { name: 'Heritage' })).toBeInViewport({
    ratio: 1,
  })
})

test('offers and trending lead the page, and step aside for a search', async ({ page }) => {
  await page.goto('/')
  const offers = page.getByRole('region', { name: 'Tonight’s offers' })
  await expect(offers.getByRole('article')).toHaveCount(6)
  const first = offers.getByRole('article').first()
  await expect(first.locator('s')).toHaveText(/₹/)
  await expect(first).toContainText(/\d+% off tonight/)
  await expect(
    page.getByRole('region', { name: 'Trending this week' }).getByRole('article'),
  ).toHaveCount(4)
  await page.getByRole('link', { name: /^Munnar/ }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(offers).toBeHidden()
})

test('dragging a card changes its photo without opening it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'touch uses the browser’s own scrolling')
  await page.goto('/?where=wayanad')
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

test('the photo stack shows the next stay', async ({ page, isMobile }) => {
  test.skip(isMobile, 'wide screens only')
  await page.goto('/')
  const stack = page.getByRole('group', { name: 'Stays to look at first' })
  const link = stack.locator('div:not([inert]) > a')
  const name = await link.textContent()
  await stack.getByRole('button', { name: 'Show the next stay' }).click()
  await expect(link).toHaveCount(1)
  await expect(link).not.toHaveText(name ?? '')
})

test('search stays within reach while scrolling', async ({ page }) => {
  await page.goto('/')
  await cards(page).last().scrollIntoViewIfNeeded()
  await expect(page.getByRole('search')).toBeInViewport({ ratio: 1 })
})

test('a filter chosen far down the page leaves the results in view', async ({ page }) => {
  await page.goto('/')
  const hotels = page.getByRole('link', { name: 'Hotels', exact: true })
  await hotels.scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 60))
  await hotels.click()
  await expect(cards(page)).toHaveCount(8)
  await expect(page.getByRole('heading', { name: 'Places to stay' })).toBeInViewport()
  await expect(cards(page).first()).toBeInViewport()
})
