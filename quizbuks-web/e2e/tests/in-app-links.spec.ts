import type { APIRequestContext, Page } from '@playwright/test'
import { expect, expectAccessible, prepareQuizbuks, run, setAppearance, signIn, test, unique } from './support'
import { fundedSponsor, searchHome, searchQuizzes, taker, untilLive } from './play'
import { reviewerFor } from './operators'
import { VIDEO_FILE, videoServer } from './video-server'

/**
 * Board ④ (the requester, 2026-12-11, P34): a link of the taker app to another site opens inside the app, with a bar
 * at the bottom whose × returns to where the taker was; back closes it too, without leaving the app. A site that does
 * not show in the frame gets a plain sentence and 「在浏览器中打开」 instead of an empty page.
 *
 * The other sites are answered by the test (`page.route`), so nothing leaves this machine: the shop answers a page,
 * the second site never answers (as a site the frame cannot show stays empty).
 */
const SHOP = 'https://qb-e2e-shop.example/tea'
const SILENT = 'https://qb-e2e-silent.example/page'

test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

async function seedWithLinks(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Tea basics', intro: 'Two questions on tea.',
    // The taker reads Chinese: a quiz in Chinese is the one their search finds.
    timeLimitSec: 300, shuffleQuestions: false, language: 'zh' })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'ARTICLE', title: 'Read first',
    body: 'Green tea is **not fermented**.\n\n' + 'More about tea. '.repeat(60) })
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'LINK', title: 'The tea shop', url: SHOP })
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'LINK', title: 'A quiet site', url: SILENT })
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Is green tea fermented?', points: 1,
    options: [{ text: 'No', correct: true }, { text: 'Yes' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Tea links ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: sponsor.balance }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return { publicationId, name }
}

/** The other sites, answered here: the shop's page, and a site that never answers. */
async function answerOtherSites(page: Page) {
  // On the context: the tab 「在浏览器中打开」 opens is answered the same way.
  await page.context().route('https://qb-e2e-shop.example/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><html lang="en"><head><title>Tea shop</title></head>'
      + '<body style="background:#fff;color:#111"><main><h1 data-testid="shop-title">Spring tea, 357 g</h1>'
      + '<p>A page of another site.</p></main></body></html>' }))
  // Silent in the app's frame; the browser's own tab gets an answer, so the test sees it opened there.
  await page.context().route('https://qb-e2e-silent.example/**', (route) => {
    // A new tab's first request comes before its frame exists: only the app's own frame has one here.
    let inApp = false
    try {
      inApp = route.request().frame().page() === page
    } catch {
      inApp = false
    }
    if (inApp) return
    void route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Quiet</title>' })
  })
}

async function openPublication(page: Page, name: string) {
  await searchQuizzes(page, name)
  const row = page.getByTestId('search-row').filter({ hasText: name })
  await row.tap()
  await expect(page.getByTestId('detail-name')).toHaveText(name)
  // The first material is shown; the links are under 「还有 N 个资料」.
  await page.getByTestId('materials-more').tap()
  await expect(page.getByTestId('material-link').first()).toBeVisible()
}

for (const appearance of ['light', 'dark'] as const) {
  test(`a material's link opens inside the app and × returns to the same place (${appearance})`, async ({ page, request }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    await answerOtherSites(page)
    const seeded = await seedWithLinks(request)
    const me = await taker(request, 'Links')
    await untilLive(request, me.token, seeded.publicationId)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await openPublication(page, seeded.name)

    const link = page.getByTestId('material-link').filter({ hasText: 'The tea shop' })
    await link.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, 40))
    const scrolled = await page.evaluate(() => window.scrollY)
    expect(scrolled, 'the page is scrolled before the link is tapped').toBeGreaterThan(0)
    const address = page.url()

    await link.tap()
    const view = page.getByTestId('in-app-browser')
    await expect(view).toBeVisible()
    // The page is inside the app: the frame shows it, the address is still the app's, nothing else opened.
    await expect(page.frameLocator('[data-testid="in-app-frame"]').getByTestId('shop-title')).toHaveText('Spring tea, 357 g')
    await expect(view).toHaveAttribute('data-phase', 'loaded')
    expect(page.url()).toBe(address)
    expect(page.context().pages()).toHaveLength(1)
    // Board ④'s bar at the bottom: 「× 返回…」, the host, 「在浏览器中打开」.
    const back = page.getByTestId('in-app-back')
    await expect(back).toContainText('返回')
    await expect(page.getByTestId('in-app-host')).toHaveText('qb-e2e-shop.example')
    await expect(page.getByRole('button', { name: '在浏览器中打开' })).toBeVisible()
    const bar = (await back.boundingBox())!
    expect(bar.y + bar.height, 'the × is at the bottom of the screen').toBeGreaterThan(844 - 76)
    await expectAccessible(page, `in-app link (${appearance})`)

    // × returns to where the taker was: the same page, the same scroll position.
    await back.tap()
    await expect(view).toHaveCount(0)
    expect(page.url()).toBe(address)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled)
    await expect(page.getByTestId('detail-name')).toHaveText(seeded.name)

    // Back (the browser's button, the swipe) closes it too and stays in the app.
    await link.tap()
    await expect(view).toBeVisible()
    await page.goBack()
    await expect(view).toHaveCount(0)
    expect(page.url()).toBe(address)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled)
  })
}

test('a site that does not show in the frame says so and offers the browser, never an empty page', async ({ page, request }) => {
  test.setTimeout(180_000)
  await answerOtherSites(page)
  const seeded = await seedWithLinks(request)
  const me = await taker(request, 'Quiet')
  await untilLive(request, me.token, seeded.publicationId)
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await openPublication(page, seeded.name)

  await page.getByTestId('material-link').filter({ hasText: 'A quiet site' }).tap()
  const view = page.getByTestId('in-app-browser')
  await expect(view).toHaveAttribute('data-phase', 'loading')
  // Grey shapes while it loads (⑦d), then after 8 s the plain sentence and the browser button.
  const refused = page.getByTestId('in-app-refused')
  await expect(refused).toBeVisible({ timeout: 15_000 })
  await expect(refused).toContainText('这个网站不允许在')
  await expect(refused).toContainText('qb-e2e-silent.example')
  await expectAccessible(page, 'in-app link refused')

  // 「在浏览器中打开」 hands the page to the browser (a new tab here); the app stays where it was.
  const opened = page.context().waitForEvent('page')
  await page.getByTestId('in-app-refused-open').tap()
  const other = await opened
  await expect(other).toHaveURL(SILENT)
  expect(page.url(), 'the app stays where it was').toContain('/taker/')
  await other.close()
  await page.getByTestId('in-app-back').tap()
  await expect(view).toHaveCount(0)

  // The site was sent to the browser: its next link says so at once.
  await page.getByTestId('material-link').filter({ hasText: 'A quiet site' }).tap()
  await expect(page.getByTestId('in-app-refused')).toHaveAttribute('data-reason', 'remembered')
  await expect(page.getByTestId('in-app-frame')).toHaveCount(0)
})

test('the video stream’s link to a video that does not play opens in the app too; × returns to the stream (P34b)', async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const missing = 'https://videos.e2e.quizbuks.test/p34b-missing.webm'
  // The player's request gets nothing to play; the same address opened as a page shows the site's own page.
  // Until the test is in the stream the player's requests wait, so the home cannot find the file broken first (a
  // broken video leaves the stream before it opens).
  let failNow = false
  await page.context().route(missing, (route) => {
    if (route.request().resourceType() === 'document') {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="en"><head><title>Video site</title></head><body><h1 data-testid="video-site">The video’s own page</h1></body></html>' })
    }
    if (failNow) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' })
  })
  const sponsor = await fundedSponsor(request)
  const base = unique('视频链接 ')
  // Older first: the missing file below, the playing one on top (the home's newest first), so the stream opens on
  // the playing one and the missing one fails only once it is on the screen.
  const broken = await videoPublication(request, sponsor.token, `${base} 二`, missing)
  const playing = await videoPublication(request, sponsor.token, `${base} 一`, VIDEO_FILE)
  const me = await taker(request, 'Stream')
  await untilLive(request, me.token, broken)
  await untilLive(request, me.token, playing)
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(2)
  const post = page.getByTestId('feed-card').filter({ hasText: `${base} 一` })
  await post.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await expect(page.getByTestId('video-open')).toBeVisible()
  await page.getByTestId('video-open').click()
  const viewer = page.getByTestId('shorts-viewer')
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', playing)
  failNow = true
  await page.keyboard.press('ArrowDown')
  await expect(current).toHaveAttribute('data-publication', broken)
  const link = current.getByTestId('shorts-open-video')
  await expect(link).toBeVisible()
  const address = page.url()

  await link.tap()
  const view = page.getByTestId('in-app-browser')
  await expect(page.frameLocator('[data-testid="in-app-frame"]').getByTestId('video-site')).toHaveText('The video’s own page')
  await expect(view).toHaveAttribute('data-phase', 'loaded')
  expect(page.context().pages()).toHaveLength(1)
  await expect(page.getByTestId('in-app-host')).toHaveText('videos.e2e.quizbuks.test')
  // A long host is cut, never pushing the browser's key off the screen.
  const key = await page.getByTestId('in-app-open-browser').boundingBox()
  expect(key!.x + key!.width).toBeLessThanOrEqual(390)
  if (process.env.P34_SHOTS) {
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${process.env.P34_SHOTS}/P34b-shorts-in-app-390-light.png` })
  }
  await expectAccessible(page, 'in-app link over the video stream')

  await page.getByTestId('in-app-back').tap()
  await expect(view).toHaveCount(0)
  await expect(current).toHaveAttribute('data-publication', broken)
  expect(page.url()).toBe(address)
  if (process.env.P34_SHOTS) {
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${process.env.P34_SHOTS}/P34b-shorts-after-390-light.png` })
  }
})

async function videoPublication(request: APIRequestContext, token: string, name: string, video: string) {
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title: name, timeLimitSec: 300, language: 'zh' })
  const quizId = quiz.quizId as string
  await run(request, token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: '视频', url: video, vertical: true })
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: '视频里讲了什么？', points: 1,
    options: [{ text: '一片叶子', correct: true }, { text: '一座山' }] })
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300,
    passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 100 }] })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}
