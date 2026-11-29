import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage } from './sponsor-pages'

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
