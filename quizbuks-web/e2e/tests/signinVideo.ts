import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

/*
 * The row "看视频：怎么注册和登录" (v285, boards ㉞ ㉞w ㉟): the deployment names a video per language in the /taker index
 * page (QB_SIGNIN_VIDEO_*; none in app.env, so no other test sees the row). A test that wants it serves the page with
 * one written in, and the video's address answered with a sample file.
 */

export const SIGNIN_VIDEO = 'https://videos.e2e.test/signin-zh.webm'
const SAMPLE = readFileSync(path.join(import.meta.dirname, 'media', 'quizbuks-demo-10s.webm'))

/** The index page with the video set for every language, as a deployment with QB_SIGNIN_VIDEO_* serves it. */
export async function withSignInVideo(page: Page) {
  await page.route('**/taker/**', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const response = await route.fetch()
    const body = (await response.text()).replace(/(<meta name="signin-video-(?:zh|ja|en)" content=")[^"]*"/g, `$1${SIGNIN_VIDEO}"`)
    await route.fulfill({ response, body })
  })
  await page.route('https://videos.e2e.test/**', (route) => route.fulfill({ contentType: 'video/webm', body: SAMPLE }))
}
