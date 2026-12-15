import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { reviewerFor } from './operators'
import { livePublication, publishedPage, savedBasics, untilOnPage } from './sponsor-pages'
import { png, upload } from './content'

/*
 * The Sponsor's site (taker canvas v226, ㉑–㉑f): the page's own first row (no bar and no ←, the requester 2026-12-01),
 * its tabs always shown, the products two to a row each to the Sponsor's shop, the publications with their covers.
 * The boards themselves are walked in sponsor-site-real.spec.ts.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('the site: its first row is its own, the tabs in the board\'s order, 介绍 tells the story', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  const company = unique('Bakery ')
  await savedBasics(request, sponsor.token, { displayName: 'Ann', company, intro: 'Baking since **1990**.',
    avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const name = unique('Site run ')
  const publicationId = await livePublication(request, sponsor, name)
  const me = await taker(request, 'Aoi')
  await untilLive(request, me.token, publicationId)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/s/${handle}`)
  const site = page.getByTestId('sponsor-page')
  // No head bar and no way back drawn (only the full-screen video keeps a floating ←); the bottom menu stays.
  await expect(site.getByTestId('page-lead')).toContainText(company)
  await expect(page.getByTestId('header-back')).toHaveCount(0)
  await expect(page.getByTestId('bottom-bar-messages')).toBeVisible()
  const lead = (await site.getByTestId('page-lead').boundingBox())!
  const cover = (await site.getByTestId('sponsor-page-cover-frame').boundingBox())!
  expect(lead.y, 'the name above the banner').toBeLessThan(cover.y)
  // Every tab, whatever it holds; 学历 first.
  await expect(site.getByTestId(/^site-tab-/)).toHaveCount(6)
  await expect(site.getByTestId('site-tab-record')).toHaveAttribute('aria-current', 'page')
  await site.getByTestId('site-tab-about').click()
  await expect(page).toHaveURL(/\?tab=about$/)
  await expect(site.getByTestId('site-about-story')).toContainText('1990')
  await expect(site.getByTestId('site-about-website')).toHaveAttribute('href', 'https://example.com/shop')
  await expectAccessible(page, 'app sponsor site, about')
  // The old address of the quizzes tab opens 发布.
  await page.goto(`/taker/s/${handle}?tab=quizzes`)
  await expect(site.getByTestId('site-tab-publications')).toHaveAttribute('aria-current', 'page')
  await expect(site.getByTestId('site-publication').filter({ hasText: name })).toBeVisible()
  await expectAccessible(page, 'app sponsor site, publications')
})

test('the site\'s products: two to a row, the whole cell the link to the shop', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  await savedBasics(request, sponsor.token, { displayName: 'Ann', company: unique('Bakery '),
    intro: 'Baking since 1990.', avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const image = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [200, 150, 90]))
  for (const name of ['Rye loaf', 'Seed loaf']) {
    await run(request, sponsor.token, 'QB_PRODUCT_SAVE', { name, description: 'Baked every morning.', image,
      price: 1200, currency: 'JPY', shopUrl: 'https://example.com/shop/rye', listed: true })
  }
  const me = await taker(request, 'Pia')

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  // The old address of the products tab opens 商品.
  await page.goto(`/taker/s/${handle}?tab=products`)
  const site = page.getByTestId('sponsor-page')
  await expect(site.getByTestId('site-tab-shop')).toHaveAttribute('aria-current', 'page')
  const item = site.getByTestId('site-product').filter({ hasText: 'Rye loaf' })
  const shop = item.getByTestId('site-product-shop')
  await expect(shop).toHaveAttribute('href', 'https://example.com/shop/rye')
  await expect(shop).toHaveAttribute('target', '_blank')
  const [a, b] = await site.getByTestId('site-product').all()
  const left = (await a.boundingBox())!
  const right = (await b.boundingBox())!
  expect(right.y, 'two to a row').toBeCloseTo(left.y, 0)
  expect(right.x).toBeGreaterThan(left.x + left.width)
  const picture = (await item.locator('img').first().boundingBox())!
  expect(picture.width).toBeCloseTo(picture.height, 0)
  await expectAccessible(page, 'app sponsor site, products')
})

test('the site and the share page show a live public quiz\'s cover to anybody (Q115)', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  await savedBasics(request, sponsor.token, { displayName: 'Ann', company: unique('Bakery '),
    intro: 'Baking since 1990.', avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const cover = await upload(request, sponsor.token, 'qb.content.image', 'cover.png', 'image/png',
    png(640, [90, 150, 200]))
  const pictured = unique('Covered run ')
  const plain = unique('Plain run ')
  const withCover = await livePublication(request, sponsor, pictured, { cover })
  await livePublication(request, sponsor, plain)
  await untilOnPage(request, handle, [pictured, plain])

  // Nobody signed in: the row's cover is the public file, a 16:9 picture at the left (㉑b).
  await page.setViewportSize({ width: 390, height: 844 })
  const files: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/files/') || r.url().includes('/api/public/files/')) files.push(new URL(r.url()).pathname)
  })
  await page.goto(`/taker/s/${handle}?tab=publications`)
  const row = page.getByTestId('site-publication').filter({ hasText: pictured })
  const thumbnail = row.getByTestId('site-publication-cover')
  await expect(thumbnail.locator('img')).toBeVisible()
  expect(await thumbnail.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  const box = (await thumbnail.boundingBox())!
  expect(box.width).toBeCloseTo(96, 0)
  expect(box.height).toBeCloseTo(54, 0)
  const title = (await row.getByText(pictured).boundingBox())!
  expect(box.x, 'the cover at the left of the name').toBeLessThan(title.x)
  expect(files).toContain(`/api/public/files/${cover}/w320`)
  expect(files.filter((f) => f.startsWith('/api/files/'))).toEqual([])
  // No cover: the drawn placeholder (㉑b), no file.
  await expect(page.getByTestId('site-publication').filter({ hasText: plain })
    .getByTestId('site-publication-cover').locator('img')).toHaveCount(0)
  await expectAccessible(page, 'app sponsor site, publications with covers')

  // The share page shows it above the title.
  await page.goto(`/taker/p/${withCover}`)
  const shareCover = page.getByTestId('share-cover')
  await expect(shareCover.locator('img')).toBeVisible()
  expect(await shareCover.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  expect((await shareCover.boundingBox())!.y).toBeLessThan((await page.getByTestId('share').getByRole('heading',
    { level: 1 }).boundingBox())!.y)
  await expectAccessible(page, 'app share page with a cover')
  await page.screenshot({ path: test.info().outputPath('mini-site-covers.png') })
})


test('signed out, the site shows its logo, cover and products\' pictures (D17: the public view\'s file fields)', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  const logo = await upload(request, sponsor.token, 'qb.sponsor-avatar', 'logo.png', 'image/png',
    png(256, [40, 120, 80]))
  await savedBasics(request, sponsor.token, { displayName: 'Ann', company: unique('Bakery '),
    intro: 'Baking since 1990.', avatar: logo })
  const handle = `row-${unique('').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-20)}`
  const cover = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'cover.png', 'image/png',
    png(640, [200, 150, 90]))
  await run(request, sponsor.token, 'QB_SPONSOR_PAGE_SAVE', { handle, language: 'en', headline: 'Fresh bread daily',
    website: 'https://example.com/shop', cover })
  const submitted = await run(request, sponsor.token, 'QB_SPONSOR_PAGE_SUBMIT', {})
  if (submitted.status === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE',
      { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  }
  await expect.poll(async () => (await request.get(`/api/public/queries/qb.public.sponsor-page?p.handle=${handle}`))
    .json().then((body) => body.items?.[0]?.cover ?? null), { timeout: 30_000 }).toBe(cover)
  const listed = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [90, 150, 200]))
  const unlisted = await upload(request, sponsor.token, 'qb.sponsor-page-image', 'image.png', 'image/png',
    png(256, [150, 90, 200]))
  for (const [name, image, shown] of [['Rye loaf', listed, true], ['Hidden loaf', unlisted, false]] as const) {
    await run(request, sponsor.token, 'QB_PRODUCT_SAVE', { name, description: 'Baked every morning.', image,
      price: 1200, currency: 'JPY', shopUrl: 'https://example.com/shop/rye', listed: shown })
  }

  // Nobody signed in: every picture is the public file, none the session's /api/files/ (401 signed out).
  await page.setViewportSize({ width: 390, height: 844 })
  const files: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/files/') || r.url().includes('/api/public/files/')) files.push(new URL(r.url()).pathname)
  })
  await page.goto(`/taker/s/${handle}?tab=shop`)
  const site = page.getByTestId('sponsor-page')
  const loaded = async (img: ReturnType<typeof page.locator>) => {
    await expect(img).toBeVisible()
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  }
  await loaded(site.getByTestId('sponsor-page-logo'))
  await loaded(site.getByTestId('sponsor-page-cover-frame').locator('img'))
  await loaded(site.getByTestId('site-product').filter({ hasText: 'Rye loaf' }).locator('img').first())
  await expect(site.getByTestId('site-product').filter({ hasText: 'Hidden loaf' })).toHaveCount(0)
  expect(files.some((f) => f.startsWith(`/api/public/files/${logo}`))).toBe(true)
  expect(files.some((f) => f.startsWith(`/api/public/files/${cover}`))).toBe(true)
  expect(files.some((f) => f.startsWith(`/api/public/files/${listed}`))).toBe(true)
  expect(files.filter((f) => f.startsWith('/api/files/'))).toEqual([])
  await page.screenshot({ path: test.info().outputPath('signed-out-site.png'), fullPage: true })

  // A file no public row points at stays closed to anybody: the unlisted product's picture.
  expect((await request.get(`/api/public/files/${unlisted}`)).status()).toBe(404)
  expect((await request.get(`/api/public/files/${listed}`)).status()).toBe(200)
})
