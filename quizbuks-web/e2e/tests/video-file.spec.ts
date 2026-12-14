import { animationsSettled } from '@jabiz/ui/testing/playwright'
import type { APIRequestContext } from '@playwright/test'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { boardShot } from './boards'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { MISSING_VIDEO_FILE as MISSING, VIDEO_FILE as FILE, videoServer } from './video-server'

/*
 * F-S15 (docs/quizbuks/plans/impl/F-S15.md): a video file on any https address. A sponsor enters the file's address;
 * the console's preview loads it and reads its length (only then it can be the video to watch); once the publication
 * is live, the taker's home plays it on the card in the app's one player, muted and by itself, and the start page waits
 * for the watching before the start. A file that does not open falls back to the cover and a link.
 *
 * The file is a real ten-second video (VP8 + Opus, `media/quizbuks-demo-10s.webm`): Playwright's open-source Chromium
 * has no H.264, so the test plays WebM; recognising `.mp4` is the unit tests' (VideoEmbedsTest, qb/video.test.ts). The
 * address is answered by the test (no video server is reached), the missing one with a 404.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A live publication of the sponsor's whose quiz has a video link of `url` (to watch first when `watch`). */
async function livePublication(request: APIRequestContext, sponsor: { token: string; balance: number }, url: string,
  durationSec: number | null, watch: boolean) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: unique('Video file quiz '), timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: 'Watch this first', url,
    watchToAnswer: watch, durationSec })
  return publish(request, sponsor, quizId)
}

async function publish(request: APIRequestContext, sponsor: { token: string; balance: number }, quizId: string) {
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'What did the video show?', points: 1,
    options: [{ text: 'A demo', correct: true }, { text: 'A map' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Video file run ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return { publicationId, name }
}

test('a video file plays muted on the home and is the video to watch before the start', async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: unique('Video file quiz '), timeLimitSec: 300 })
  const quizId = quiz.quizId as string

  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.getByTestId('menu-quizzes')).toBeVisible()
  await page.goto(`/sponsor/quizzes/${quizId}`)
  await page.getByTestId('tab-materials').click()
  await page.getByTestId('material-add').click()
  const dialog = page.getByTestId('material-dialog')
  await dialog.getByRole('radio', { name: /video/i }).click()
  await dialog.getByTestId('material-title').fill('Watch this first')
  await dialog.getByTestId('material-url').fill(FILE)
  // The preview loads the file for real and reads its length; then it can be the video to watch.
  await expect(dialog.getByTestId('material-file-preview')).toBeVisible()
  await expect(dialog.getByTestId('material-duration')).toHaveValue('0:10', { timeout: 15_000 })
  await dialog.getByTestId('material-watch').click()
  await expectAccessible(page, 'sponsor video file to watch')
  await dialog.getByTestId('material-save').click()
  await expect(page.getByTestId('material-watch-badge')).toBeVisible()

  const { publicationId, name } = await publish(request, sponsor, quizId)
  const me = await taker(request, 'Vid')
  await untilLive(request, me.token, publicationId)

  await page.context().clearCookies()
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, name)
  const card = page.getByTestId('feed-card').filter({ hasText: name })
  await expect(card).toHaveAttribute('data-video', 'true')
  // The home card says nothing about watching first (the start page does).
  await expect(card.getByTestId('feed-card-watch')).toHaveCount(0)
  // In the middle of the screen the card plays the file in the app's one player: muted, by itself, inline.
  await card.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const video = page.getByTestId('video-stage-file')
  await expect(video).toHaveAttribute('src', FILE)
  expect(await video.evaluate((element: HTMLVideoElement) => element.muted && element.autoplay)).toBe(true)
  await expect(page.locator('iframe[src*="quizbuks-demo"]')).toHaveCount(0)
  await expectAccessible(page, 'app home video file')
  // It really plays: its time goes on.
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.5)
  // A tap opens the start page with the same player (its sound on); the start does not wait for it (Q121b).
  await page.getByTestId('video-open').click()
  // Q113c: the tap opens the video mode; its "Start the challenge" (Q120d) goes on to the start page, the same player with it.
  await page.getByTestId('shorts-viewer').locator('[data-current]').getByTestId('shorts-start').click()
  await expect(page).toHaveURL(/\/p\/[^/]+$/)
  await expect(page.getByTestId('detail-hero').getByTestId('video-slot')).toHaveAttribute('data-mode', 'page')
  await expect(page.getByTestId('detail-watch')).toHaveCount(0)
  // 2026-11-29: no control bar on the start page; a tap pauses the video and plays it on, as in the video mode.
  expect(await video.evaluate((element: HTMLVideoElement) => element.controls)).toBe(false)
  await page.getByTestId('video-page-toggle').click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
  await page.getByTestId('video-page-toggle').click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false)
  await expect(page.getByTestId('detail-start')).toBeEnabled()
  await expectAccessible(page, 'app start page with its video file')
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
  await expect(page.getByTestId('play-question')).toContainText('What did the video show?')
})

test('a video file that does not open falls back to its cover', async ({ page, request }) => {
  test.setTimeout(120_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const { publicationId, name } = await livePublication(request, sponsor, MISSING, null, false)
  const me = await taker(request, 'Vix')
  await untilLive(request, me.token, publicationId)
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, name)
  const card = page.getByTestId('feed-card').filter({ hasText: name })
  await card.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  // The player fails: the card shows its cover again; the home card has no link to the file (the start page keeps it).
  await expect(card).not.toHaveAttribute('data-video', 'true')
  await expect(card.getByTestId('feed-card-open-video')).toHaveCount(0)
  await expect(page.getByTestId('video-stage-file')).toHaveCount(0)
  await expectAccessible(page, 'app home video file that does not open')
})

/*
 * The main session 2026-12-15: on the start page, a video that does not play here is a link in its rounded frame; its
 * text and ↗ stood against the frame's left edge, under the corner. The link is the frame's whole width, its content
 * in the middle. At 393 px in Chinese, for the pull request's table.
 */
test.describe('the link of a video that does not play, at 393 px', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 393, height: 852 } })

  test('is the frame\'s whole width with its text in the middle', async ({ page, request }) => {
    test.setTimeout(120_000)
    await videoServer(page)
    const sponsor = await fundedSponsor(request)
    const { publicationId } = await livePublication(request, sponsor, MISSING, null, false)
    const me = await taker(request, 'Vic')
    await untilLive(request, me.token, publicationId)
    await signIn(page, '/taker/', me.email)
    await page.goto(`/taker/p/${publicationId}`)
    const link = page.getByTestId('materials').getByTestId('material-link')
    await expect(link).toContainText('观看视频')
    const frame = (await link.locator('xpath=..').boundingBox())!
    const box = (await link.boundingBox())!
    expect(Math.abs(box.x - frame.x)).toBeLessThanOrEqual(1.5)
    expect(Math.abs(box.width - frame.width)).toBeLessThanOrEqual(3)
    // From the text's start to the ↗'s end, centred in the frame (the hidden "new tab" words are not drawn).
    const text = await link.evaluate((element) => {
      const range = document.createRange()
      range.selectNode(element.childNodes[0]!)
      return { left: range.getBoundingClientRect().left, right: element.querySelector('svg')!.getBoundingClientRect().right }
    })
    expect(text.left).toBeGreaterThan(frame.x + 16)
    expect(Math.abs((text.left + text.right) / 2 - (frame.x + frame.width / 2))).toBeLessThanOrEqual(4)
    await link.scrollIntoViewIfNeeded()
    await expectAccessible(page, 'app start page with a video link that does not play')
    await boardShot(page, '问答页：不能在应用内播放的视频（393）', 'VideoLinkCentred-393.png')

    // Board ④: the link opens inside the App, 「× 返回…」 at the bottom; nothing leaves it.
    const address = page.url()
    await link.click()
    const view = page.getByTestId('in-app-browser')
    await expect(view).toBeVisible()
    await expect(page.getByTestId('in-app-back')).toContainText('返回')
    expect(page.url()).toBe(address)
    expect(page.context().pages()).toHaveLength(1)
    // The page area covers the quiz page: its background fully opaque, the view itself at full opacity once open
    // (a page without a background of its own, or one still loading, never lets the quiz show through).
    await animationsSettled(page)
    await expect(view).toHaveCSS('opacity', '1')
    const background = await page.getByTestId('in-app-page').evaluate((area) => getComputedStyle(area).backgroundColor)
    expect(background, 'the page area has an opaque background').not.toMatch(/rgba\(.*,\s*0(\.\d+)?\)|transparent/)
    // The other site's canvas is white in both appearances (boardShot's dark copy shows it); the bar follows.
    await expect(page.getByTestId('in-app-frame')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await boardShot(page, '问答页：观看视频在应用内打开（393）', 'VideoLinkInApp-393.png')
    await page.getByTestId('in-app-back').click()
    await expect(view).toHaveCount(0)
    expect(page.url()).toBe(address)
  })
})
