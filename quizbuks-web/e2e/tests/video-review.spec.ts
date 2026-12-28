import type { APIRequestContext } from '@playwright/test'
import { signInAdmin } from './admin'
import { boardShot } from './boards'
import { query } from './content'
import { expectSamePage } from './layout'
import { operatorWithLead, signInOperatorDesk, sponsorOfOperator } from './operators'
import { taker } from './play'
import { publicationOf } from './publishing'
import { fund } from './wallet'
import { expect, expectAccessible, prepareQuizbuks, rememberParams, run, setControlledParam, test, unique } from './support'

/*
 * Q127 F (docs/quizbuks/plans/impl/Q127.md §5.3): exposure videos as the people who review and look after them see
 * them, on the real system. An operator's lead finds three of its Sponsor's videos in the review queue, named by
 * their kind; reviews one on its page (the video, its length and direction, who sees it, no end date, the Takers
 * planned, the exposure fee and whose price it is) and approves it there; ticks the other two and approves them at
 * once, each by the platform's own decision. A Taker watches one, and the platform's administrator finds the videos
 * among all publications by their kind with the Takers who watched, reads the amounts on the review page, and finds
 * the Taker among those who watched exposure videos that day.
 *
 * F has no board of its own: the pages are the quiz publications' with the third kind added. The pictures kept here
 * are what the pull request shows.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const VIDEO = 'https://www.youtube.com/shorts/dQw4w9WgXcQ'
const UNIT = 20
const PLANNED = 20

/** A video publication of the Sponsor's, submitted and waiting for its review. */
async function submittedVideo(request: APIRequestContext, token: string, assetId: unknown, title: string) {
  const saved = await run(request, token, 'QB_VIDEO_PUBLICATION_SAVE', { assetId,
    titles: { zh: title, ja: `${title} 日本語`, en: `${title} in English` },
    leads: { zh: '清晨五点上山，跟着采茶人摘一芽两叶。', ja: '朝五時に山へ。茶摘みの人と一芯二葉を摘みます。',
      en: 'Up the hill at five, picking a bud and two leaves.' }, viewsPlanned: PLANNED })
  expect(saved.problems ?? []).toEqual([])
  const publicationId = String(saved.publicationId)
  const submitted = await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  expect(submitted.status, `the video waits for its review: ${JSON.stringify(submitted)}`).toBe('PENDING_REVIEW')
  return publicationId
}

test('exposure videos are reviewed by the operator, several at once, and looked after by the platform',
  async ({ page, browser, request }) => {
    test.setTimeout(420_000)
    const restore = await rememberParams(request, [{ key: 'qb.exposure.billing.enabled', absent: 'false' }])
    try {
      await setControlledParam(request, 'qb.exposure.billing.enabled', 'true')
      const operator = await operatorWithLead(request, 'Vio', 'zh')
      await run(request, operator.operatorToken, 'QB_OPERATOR_DISTRIBUTION_PRICE_SET', { rate: '0.0100',
        unitFloor: `${UNIT}.0000`, unitCeiling: '100.0000', minimumDeposit: 500, reason: 'Exposure video' })
      const tag = unique('茶山 ')
      const made = await sponsorOfOperator(request, operator, 'Sora', `${tag}茶舍`)
      await fund(request, made.token, 5000)
      const asset = await run(request, made.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: `${tag}采茶`,
        language: 'zh', url: VIDEO, durationSec: 48 })
      const names = [`${tag}采茶的一个早晨`, `${tag}炒茶`, `${tag}泡茶`]
      const ids: string[] = []
      for (const name of names) ids.push(await submittedVideo(request, made.token, asset.assetId, name))

      // ---- The operator's queue: the kind, the length and the Takers planned; only videos can be ticked ----
      await page.setViewportSize({ width: 1440, height: 900 })
      await signInOperatorDesk(page, operator)
      await page.goto('/operator/qb/reviews')
      const rows = page.locator('[data-testid="queue-publication"]').filter({ hasText: tag })
      await expect(rows).toHaveCount(3)
      // The Sponsor by its company's name, as Takers read it; not its contact person's (Sora).
      await expect(rows.first().getByTestId('queue-publication-sponsor')).toHaveText(`${tag}茶舍`)
      for (const row of await rows.all()) {
        await expect(row).toHaveAttribute('data-kind', 'VIDEO')
        await expect(row.getByTestId('queue-publication-kind')).toHaveText('曝光视频')
        await expect(row.getByTestId('queue-publication-video')).toHaveText(`0:48 · 预定 ${PLANNED} 人`)
      }
      // The column is named for the three kinds, and an operator (no amounts) reads a dash for a video's budget.
      await expect(page.getByRole('columnheader', { name: '内容', exact: true })).toBeVisible()
      await expect(rows.first().getByTestId('queue-publication-fee')).toHaveText('—')
      await expect(page.getByTestId('queue-approve-selected')).toBeDisabled()
      await page.waitForLoadState('networkidle')
      await boardShot(page, 'F 审核队列（运营商，zh）', 'F-queue-zh-1440.png', { fullPage: true })
      await expectAccessible(page, 'review queue with exposure videos')

      // ---- One video on its review page, approved there ----
      // Nothing the operator's member may not read is asked for while the page opens.
      const refused: string[] = []
      const noteRefused = (response: { status: () => number; url: () => string }) => {
        if (response.status() === 403) refused.push(response.url())
      }
      page.on('response', noteRefused)
      await rows.filter({ hasText: names[0] }).getByTestId('queue-publication-link').click()
      const review = page.getByTestId('publication-review')
      await expect(review).toHaveAttribute('data-status', 'PENDING_REVIEW')
      const section = page.getByTestId('video-review')
      await expect(section.getByTestId('video-review-kind')).toHaveText('曝光视频')
      await expect(section.getByTestId('video-review-link')).toHaveAttribute('href', VIDEO)
      await expect(section.getByTestId('video-review-length')).toHaveText('0:48')
      await expect(section.getByTestId('video-review-direction')).toHaveText('竖屏')
      await expect(page.getByTestId('publication-sponsor')).toHaveText(`${tag}茶舍`)
      await page.waitForLoadState('networkidle')
      page.off('response', noteRefused)
      expect(refused).toEqual([])
      await expect(section.getByTestId('video-review-end')).toHaveText('没填结束日期：预定的人数看满时结束')
      await expect(section.getByTestId('video-review-planned')).toHaveText(String(PLANNED))
      await expect(section.getByTestId('video-review-unit')).toContainText(String(UNIT))
      await expect(section.getByTestId('video-review-unit')).toContainText('配送费价目的下限')
      // An operator reads no amounts; a video has no tiers and no quiz.
      await expect(page.getByTestId('video-review-fee')).toHaveCount(0)
      await expect(page.getByTestId('publication-tiers')).toHaveCount(0)
      // The decision waits until the title and lead of each other language are ticked as read.
      await expect(page.getByTestId('approval-approve')).toHaveCount(0)
      await page.waitForLoadState('networkidle')
      await boardShot(page, 'F 审核页 · 曝光视频（运营商，zh）', 'F-review-zh-1440.png', { fullPage: true })
      await expectAccessible(page, 'review of an exposure video')
      const seen = page.locator('[data-testid^="publication-language-seen-"]')
      await expect(seen).toHaveCount(2)
      for (const box of await seen.all()) await box.click()
      await page.getByTestId('approval-approve').click()
      await expect.poll(async () => (await publicationOf(request, made.token, ids[0])).status,
        { message: 'the reviewed video is live', timeout: 30_000 }).toBe('LIVE')

      // ---- The other two ticked and approved at once; ticking moves nothing ----
      await page.goto('/operator/qb/reviews')
      await expect(rows).toHaveCount(2)
      await page.waitForLoadState('networkidle')
      await expectSamePage(page, 'review queue: two exposure videos ticked', async () => {
        for (const row of await rows.all()) await row.getByTestId('queue-tick').click()
        await expect(page.getByTestId('queue-approve-selected')).toBeEnabled()
      }, { changing: ['[data-testid=queue-approve-selected]', '[data-testid=queue-tick]',
        '[data-testid=queue-tick-all]'] })
      await expect(page.getByTestId('queue-approve-selected')).toHaveText('通过选中的（2）')
      await boardShot(page, 'F 审核队列 · 勾选两条（运营商，zh）', 'F-queue-ticked-zh-1440.png', { fullPage: true })
      await page.getByTestId('queue-approve-selected').click()
      const confirm = page.getByRole('alertdialog')
      await expect(confirm).toContainText('通过 2 条曝光视频？')
      await confirm.getByRole('button', { name: '通过', exact: true }).click()
      await expect(page.getByText('已通过 2 条。')).toBeVisible({ timeout: 30_000 })
      // The publications follow their approval a moment later: the queue reads again until they have left it.
      await expect(rows).toHaveCount(0, { timeout: 30_000 })
      for (const id of ids.slice(1)) {
        await expect.poll(async () => (await publicationOf(request, made.token, id)).status,
          { message: 'a ticked video is live', timeout: 30_000 }).toBe('LIVE')
      }

      // ---- A Taker watches the first; the platform's administrator looks after them ----
      const rin = await taker(request, 'Rin')
      const reported = await run(request, rin.token, 'QB_VIDEO_VIEW_REPORT', { publicationId: ids[0], surface: 'MODE',
        seconds: 60, timer: 'PLAYER' })
      expect(reported.outcome, JSON.stringify(reported)).toBe('COUNTED')
      const [held] = (await query(request, made.token, 'qb.sponsor.publication-prepayments', { publicationId: ids[0] }))
        .filter((row) => row.purpose === 'EXPOSURE')
      expect(held).toEqual(expect.objectContaining({ amount: Math.round(PLANNED * UNIT * 1.1) }))

      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'en-US',
        viewport: { width: 1440, height: 900 } })
      try {
        const desk = await context.newPage()
        await signInAdmin(desk)
        await desk.goto(`/admin/qb/publications?kind=VIDEO&q=${encodeURIComponent(tag)}`)
        const listed = desk.getByTestId('publication-row')
        await expect(listed).toHaveCount(3)
        for (const row of await listed.all()) await expect(row.getByTestId('publication-kind')).toHaveText('Exposure video')
        const watched = listed.filter({ hasText: names[0] })
        await expect(watched.getByTestId('publication-viewers')).toHaveText(`1 / ${PLANNED} watched`)
        await desk.waitForLoadState('networkidle')
        await boardShot(desk, 'F all publications, exposure videos (admin, en)', 'F-publications-en-1440.png',
          { fullPage: true })
        // No video among the quizzes.
        await desk.goto(`/admin/qb/publications?kind=QUIZ&q=${encodeURIComponent(tag)}`)
        await expect(desk.getByTestId('publication-row')).toHaveCount(0)

        // The review page of the running video: the Takers who watched, and the amounts (finance).
        await desk.goto(`/admin/qb/reviews/publications/${ids[0]}`)
        await expect(desk.getByTestId('publication-review')).toHaveAttribute('data-status', 'LIVE')
        await expect(desk.getByTestId('video-review-watched')).toHaveText(`1 of ${PLANNED} (${PLANNED - 1} left)`)
        await expect(desk.getByTestId('video-review-end')).toContainText('No end date')
        await expect(desk.getByTestId('video-review-fee')).toContainText('440')
        await expect(desk.getByTestId('publication-admin-pause')).toBeVisible()
        await desk.waitForLoadState('networkidle')
        await boardShot(desk, 'F a running exposure video (admin, en)', 'F-running-en-1440.png', { fullPage: true })
        await expectAccessible(desk, 'a running exposure video in the administration')

        // The Takers who watched exposure videos in a day: asked for one or more, the Taker is there.
        await desk.goto('/admin/qb/exposure')
        const views = desk.getByTestId('video-views-suspicious')
        await expect(views).toBeVisible()
        await desk.getByTestId('video-views-least').fill('1')
        await expect(views.getByTestId('video-views-row').filter({ hasText: 'Rin' }).first()).toBeVisible({ timeout: 30_000 })
        await desk.waitForLoadState('networkidle')
        await boardShot(desk, 'F exposure video views (admin, en)', 'F-video-views-en-1440.png', { fullPage: true })
      } finally {
        await context.close()
      }
    } finally {
      await restore()
    }
  })
