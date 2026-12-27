import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const cards = (page: Page) => page.locator('#stays').getByRole('article')
const title = (page: Page) => page.getByRole('heading', { level: 1 })

/** The sidebar, or the sheet that holds the same filters on a phone. */
async function filters(page: Page, isMobile: boolean) {
  if (!isMobile) return page.getByRole('complementary', { name: 'Filters' })
  await page.getByRole('button', { name: /^Filters/ }).click()
  return page.getByRole('dialog', { name: 'Filters' })
}

test('filters combine, count, and come off one at a time', async ({ page, isMobile }) => {
  await page.goto('/stays')
  const panel = await filters(page, isMobile)
  await panel.getByRole('checkbox', { name: /^Hotels/ }).check()
  await panel.getByRole('checkbox', { name: /^Resorts/ }).check()
  await expect(page).toHaveURL(/kind=hotel&kind=resort$/)
  await expect(title(page)).toHaveText('16 stays in India')
  const goa = panel.getByRole('checkbox', { name: /^Swimming pool/ })
  const promised = Number((await goa.locator('..').textContent())?.match(/\d+/)?.[0])
  await goa.check()
  await expect(cards(page)).toHaveCount(promised)
  if (isMobile) await panel.getByRole('button', { name: `Show ${promised} stays` }).click()

  await page.getByRole('button', { name: 'Remove Hotels' }).click()
  await expect(page).toHaveURL(/\?kind=resort&amenity=pool$/)
  await page.goBack()
  await expect(cards(page)).toHaveCount(promised)
  await page.getByRole('button', { name: 'Clear all' }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/stays$/)
  await expect(title(page)).toHaveText('24 stays in India')
})

test('filters picked quickly are all kept', async ({ page, isMobile }) => {
  await page.goto('/stays')
  const panel = await filters(page, isMobile)
  for (const name of [/^Wi-Fi/, /^Sea view/, /^Resorts/]) {
    const box = panel.getByRole('checkbox', { name })
    if (!(await box.isVisible())) await panel.getByRole('button', { name: /^Show all 17/ }).click()
    await box.click()
  }
  await expect(page).toHaveURL(/kind=resort&amenity=wifi&amenity=sea_view/)
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(3)
})

test('the price range works from the keyboard', async ({ page, isMobile }) => {
  await page.goto('/stays')
  const panel = await filters(page, isMobile)
  const highest = panel.getByRole('slider', { name: 'Highest price' })
  await highest.focus()
  for (let n = 0; n < 12; n++) await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/max=\d+$/)
  await expect(highest).toBeFocused()
  const max = Number(new URL(page.url()).searchParams.get('max'))
  await expect(title(page)).not.toHaveText('24 stays in India')
  if (isMobile) await page.keyboard.press('Escape')
  const prices = await cards(page)
    .getByText(/^(From )?₹[\d,]+$/)
    .evaluateAll((all) =>
      all
        .filter((one) => one.tagName !== 'S')
        .map((one) => Number(one.textContent?.replace(/\D/g, ''))),
    )
  expect(prices.length).toBeGreaterThan(0)
  expect(Math.max(...prices)).toBeLessThanOrEqual(max)
})

test('sorting by price puts the cheapest first', async ({ page }) => {
  await page.goto('/stays')
  await page.getByLabel('Sort by').selectOption('price_low')
  await expect(page).toHaveURL(/sort=price_low$/)
  await expect(cards(page).first()).toContainText('₹1,')
})

test('the offer strip leads to real offers with the usual price', async ({ page }) => {
  await page.goto('/stays')
  await page.getByRole('button', { name: /6 stays cost less tonight/ }).click()
  await expect(cards(page)).toHaveCount(6)
  await expect(cards(page).locator('s')).toHaveCount(6)
  await expect(cards(page).first()).toContainText(/\d+% off/)
  await expect(page.getByRole('button', { name: /cost less tonight/ })).toBeHidden()
})

test('a filter chosen far down the page brings the results back into view', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the sidebar is for wide screens')
  await page.goto('/stays')
  await cards(page).last().scrollIntoViewIfNeeded()
  await page.getByRole('checkbox', { name: /^Homestays/ }).click()
  await expect(cards(page)).toHaveCount(8)
  await expect(title(page)).toBeInViewport({ ratio: 1 })
})

test('a small photo shows its large one', async ({ page, isMobile }) => {
  test.skip(isMobile, 'wide screens only')
  await page.goto('/stays?where=blue%20house')
  await cards(page).locator('[aria-hidden] button').nth(2).click()
  await expect(cards(page).locator('a img').nth(2)).toBeInViewport({ ratio: 0.9 })
})

test('the filter sheet is accessible and gives focus back', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only')
  await page.goto('/stays')
  const sheet = await filters(page, true)
  await expect(sheet.getByRole('slider')).toHaveCount(2)
  await page.waitForTimeout(500) // the sheet slides in
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeFocused()
})

test('a stay saved from the results is on the saved page', async ({ page, isMobile }) => {
  await page.goto('/stays?where=wayanad')
  const heart = cards(page).getByRole('button', { name: 'Save The Blue House' })
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/where=wayanad$/)
  await page
    .getByRole('link', { name: isMobile ? /^Saved/ : 'Saved (1)' })
    .filter({ visible: true })
    .first()
    .click()
  await expect(page).toHaveURL(/\/saved$/)
  await expect(page.getByRole('article')).toHaveText(/The Blue House/)
})
