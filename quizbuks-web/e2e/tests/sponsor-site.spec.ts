import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage } from './sponsor-pages'
import { png, upload } from './content'

/*
 * 2026-11-28 (the requester): the sponsor's mini site shows its introduction, products and quizzes open now as tabs
 * (x.com's profile), a tab with nothing in it not offered, and the sponsor's website is a round button in the name's
 * row rather than a line of its own.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('the mini site: the introduction and the quizzes as tabs, the website a round button by the name', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  await run(request, sponsor.token, 'QB_SPONSOR_PROFILE_SAVE', { displayName: 'Ann', company: unique('Bakery '),
    intro: 'Baking since **1990**.', avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const name = unique('Site run ')
  const publicationId = await livePublication(request, sponsor, name)
  const me = await taker(request, 'Aoi')
  await untilLive(request, me.token, publicationId)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/s/${handle}`)
  const site = page.getByTestId('sponsor-page')
  await expect(site.getByTestId('sponsor-page-story')).toContainText('1990')
  // Q114 C14: signed in, a page of the app's frame (x.com's profile): the way back in the head, the bottom menu.
  await expect(page.getByTestId('header-back')).toBeVisible()
  await expect(page.getByTestId('bottom-bar-messages')).toBeVisible()
  await expect(page.getByTestId('sponsor-site-controls')).toHaveCount(0)
  // 2026-11-29 (the requester): no head bar; the Sponsor's cover meets the top of the screen, the way back over it.
  const cover = (await site.getByTestId('sponsor-page-cover-frame').boundingBox())!
  expect(cover.y, 'the cover at the top').toBeCloseTo(0, 0)
  const back = (await page.getByTestId('header-back').boundingBox())!
  expect(back.y, 'the way back over the cover').toBeGreaterThanOrEqual(cover.y)
  expect(back.y + back.height).toBeLessThan(cover.y + cover.height)
  // The name on one line at 390 px, the language choice being over the cover (M10).
  const title = (await site.getByTestId('sponsor-page-company').boundingBox())!
  expect(title.height, 'the name on one line').toBeLessThan(32)
  // The tabs it has, in the requester's order: no products listed, so no products tab.
  await expect(site.getByTestId(/^page-tab-/)).toHaveCount(2)
  await expect(site.getByTestId('page-tab-about')).toHaveAttribute('aria-current', 'page')
  await expect(site.getByTestId('page-tab-products')).toHaveCount(0)
  // The website: a round button at the end of the name's row, level with the name.
  const website = site.getByTestId('sponsor-page-website')
  await expect(website).toHaveAttribute('href', 'https://example.com/shop')
  const button = (await website.boundingBox())!
  const company = (await site.getByTestId('sponsor-page-company').boundingBox())!
  expect(button.y, 'in the name\'s row').toBeLessThan(company.y + company.height)
  expect(button.width).toBeCloseTo(button.height, 0)
  await expectAccessible(page, 'app sponsor mini site, introduction')
  // The quizzes open now, a tab of their own, in the address.
  await site.getByTestId('page-tab-quizzes').click()
  await expect(page).toHaveURL(/\?tab=quizzes$/)
  await expect(site.getByTestId('sponsor-page-story')).toHaveCount(0)
  await expect(site.getByTestId('sponsor-page-publication').filter({ hasText: name })).toBeVisible()
  await expectAccessible(page, 'app sponsor mini site, quizzes')
})

test('the mini site\'s products: the whole row is the link to the shop, its picture large (2026-11-29)', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  await run(request, sponsor.token, 'QB_SPONSOR_PROFILE_SAVE', { displayName: 'Ann', company: unique('Bakery '),
    intro: 'Baking since 1990.', avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const image = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [200, 150, 90]))
  await run(request, sponsor.token, 'QB_PRODUCT_SAVE', { name: 'Rye loaf', description: 'Baked every morning.',
    image, price: 1200, currency: 'JPY', shopUrl: 'https://example.com/shop/rye', listed: true })
  const me = await taker(request, 'Pia')

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/s/${handle}?tab=products`)
  const item = page.getByTestId('sponsor-page-products-item').filter({ hasText: 'Rye loaf' })
  await expect(item).toBeVisible()
  const row = item.getByTestId('sponsor-page-products-shop')
  // The whole row, the picture, the name, the words and the price, opens the shop in a new tab.
  await expect(row).toHaveAttribute('href', 'https://example.com/shop/rye')
  await expect(row).toHaveAttribute('target', '_blank')
  await expect(row).toContainText('Baked every morning.')
  await expect(item.getByTestId('sponsor-page-products-shop-mark')).toBeVisible()
  await expect(item).not.toContainText('View in the shop')
  // The row in two: the price at the right edge of the right fifth.
  const rowBox = (await row.boundingBox())!
  const price = (await item.getByTestId('sponsor-page-products-price').boundingBox())!
  expect(rowBox.x + rowBox.width - (price.x + price.width), 'the price at the right').toBeLessThan(2)
  expect(price.x, 'in the right fifth').toBeGreaterThan(rowBox.x + rowBox.width * 0.75)
  // The picture 112 px.
  const picture = (await row.locator('img').first().boundingBox())!
  expect(picture.width).toBeCloseTo(112, 0)
  expect(picture.height).toBeCloseTo(112, 0)
  await expectAccessible(page, 'app sponsor mini site, products')
  await page.screenshot({ path: test.info().outputPath('mini-site-products.png') })
})
