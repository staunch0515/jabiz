import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { accessibleInBoth, address, expect, prepareQuizbuks, test } from './support'

/*
 * v285 (boards ㉞ ㉞b ㉞g ㉟ ㉞h ㉞i; the requester 2026-12-18): the row "看视频：怎么注册和登录" on the sign-in page, the
 * video full screen in the app, and back to the step it was opened from with the address kept. The deployment names a
 * video per language in the /taker index page (QB_SIGNIN_VIDEO_*; none in app.env, so no other test sees the row): here
 * the page as served gets one written in, and the video's address is answered with a sample file.
 */

const VIDEO = 'https://videos.e2e.test/signin-zh.webm'
const SAMPLE = readFileSync(path.join(import.meta.dirname, 'media', 'quizbuks-demo-10s.webm'))

test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

/** The index page with the video set for every language, as a deployment with QB_SIGNIN_VIDEO_* serves it. */
async function withVideo(page: Page) {
  await page.route('**/taker/**', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const response = await route.fetch()
    const body = (await response.text()).replace(/(<meta name="signin-video-(?:zh|ja|en)" content=")[^"]*"/g, `$1${VIDEO}"`)
    await route.fulfill({ response, body })
  })
  await page.route('https://videos.e2e.test/**', (route) => route.fulfill({ contentType: 'video/webm', body: SAMPLE }))
}

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('without a video for the language the sign-in page has no row', async ({ page }) => {
  await page.goto('/taker/login')
  await expect(page.getByTestId('continue-email')).toBeVisible()
  await expect(page.getByTestId('signin-video-entry')).toHaveCount(0)
})

test('㉞ ㉞g ㉞h ㉞i: the row, the video full screen, × and 回到登录 back with the address kept', async ({ page }) => {
  await withVideo(page)
  await page.goto('/taker/login')
  const row = page.getByTestId('signin-video-entry')
  await expect(row).toContainText('看视频：怎么注册和登录')
  await expect(row).toContainText('1 分 45 秒 · 也教你把 QuizBuks 放到手机桌面')
  await page.screenshot({ path: test.info().outputPath('34-signin.png') })
  await accessibleInBoth(page, 'app sign-in with the video row')
  // ㉞g: scrolled to the end, the row above the footer's rows.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.screenshot({ path: test.info().outputPath('34g-signin-end.png') })

  const email = address('signin-video')
  await page.getByTestId('continue-email').fill(email)
  await row.click()
  const video = page.getByTestId('signin-video')
  await expect(video).toBeVisible()
  await expect(page.getByTestId('video-stage-file')).toHaveAttribute('src', VIDEO)
  await expect(video.getByTestId('signin-video-close')).toHaveText('返回登录')
  // Playing (㉞h): the time goes on.
  await expect(video.getByTestId('signin-video-time')).not.toHaveText(/^0:00 /, { timeout: 15_000 })
  await page.screenshot({ path: test.info().outputPath('34h-playing.png') })
  await video.getByTestId('signin-video-close').click()
  await expect(video).toHaveCount(0)
  await expect(page.getByTestId('continue-email')).toHaveValue(email)

  // Again, to its end (㉞i); 回到登录 back with the address.
  await row.click()
  await page.getByTestId('video-stage-file').evaluate((element: HTMLVideoElement) => {
    element.currentTime = Math.max(0, element.duration - 0.3)
  })
  const end = page.getByTestId('signin-video-end')
  await expect(end).toBeVisible({ timeout: 15_000 })
  await expect(end).toContainText('看完了')
  await page.screenshot({ path: test.info().outputPath('34i-ended.png') })
  await end.getByTestId('signin-video-return').click()
  await expect(video).toHaveCount(0)
  await expect(page.getByTestId('continue-email')).toHaveValue(email)
})

test('㉞b ㉟: from a quiz, and on "look in your mailbox"; the back gesture closes the video', async ({ page }) => {
  await withVideo(page)
  await page.goto('/taker/login?next=%2Fhistory')
  await expect(page.getByTestId('signin-video-entry')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('34b-signin-from.png') })

  const email = address('signin-video-sent')
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await expect(page.getByTestId('continue-link-sent')).toContainText(email)
  const row = page.getByTestId('continue-sent-step').getByTestId('signin-video-entry')
  await expect(row).toBeVisible()
  // ㉟: "没收到？" stays at the foot, under the row.
  const spam = page.getByTestId('continue-check-spam')
  expect((await spam.boundingBox())!.y).toBeGreaterThan((await row.boundingBox())!.y)
  await page.screenshot({ path: test.info().outputPath('35-mail-sent.png') })
  await row.click()
  await expect(page.getByTestId('signin-video')).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId('signin-video')).toHaveCount(0)
  await expect(page.getByTestId('continue-link-sent')).toContainText(email)
})
