import { mkdirSync } from 'node:fs'
import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, takerArea, test, unique } from './support'
import { fundedSponsor, searchHome, taker } from './play'
import { VIDEO_FILE, videoServer } from './video-server'

/*
 * Q127 (packages C and D; boards ①v ⑤v ⑥v ②v of canvas v305, docs/quizbuks/plans/impl/Q127.md): a video publication
 * on the Taker's pages, against the running system. The home lists it as a video card (a title, a line, the video, no
 * reward and nothing to start); the picture opens the video mode on it, where watching it is reported and counted
 * once; it then leaves the home and is a row of the record, which plays it again; who is not signed in reads its
 * share page. `VIDEO_SHOTS=<directory>` saves a screenshot of each board as the real pages draw it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const SHOTS = process.env.VIDEO_SHOTS
/**
 * The length the Sponsor's material says (the file itself is ten seconds): a video shorter than `qb.exposure.seconds`
 * counts once all of it is watched without a break, so the test watches this long.
 */
const WATCH_SEC = 3

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await animationsSettled(page)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** A live video publication of the sponsor's: the ten-second file, titled and described in the three languages. */
async function videoPublication(request: APIRequestContext, sponsor: { token: string }, title: string) {
  const asset = await run(request, sponsor.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: `${title} clip`,
    language: 'en', url: VIDEO_FILE, durationSec: WATCH_SEC })
  const saved = await run(request, sponsor.token, 'QB_VIDEO_PUBLICATION_SAVE', { assetId: asset.assetId,
    titles: { en: title, zh: `${title} 中文`, ja: `${title} 日本語` },
    leads: { en: 'Two minutes in the roastery', zh: '烘焙间里的两分钟', ja: '焙煎室の二分間' }, viewsPlanned: 50 })
  expect(saved.problems ?? []).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

/** The publication's page as the taker's App reads it. */
async function pageOf(request: APIRequestContext, token: string, publicationId: string) {
  const response = await request.post('/api/queries/qb.app.publication', {
    headers: { Authorization: `Bearer ${token}` },
    data: { params: { publicationId, at: new Date().toISOString(), country: 'JP' } },
  })
  if (!response.ok()) return undefined
  return ((await response.json()).items ?? [])[0] as Record<string, unknown> | undefined
}

test('a video publication: on the home, watched in the video mode, then in the record; its share page (①v ⑤v ⑥v ②v)',
  async ({ page, request, browser }) => {
    test.setTimeout(240_000)
    const sponsor = await fundedSponsor(request)
    const base = unique('Roast ')
    const publicationId = await videoPublication(request, sponsor, base)
    const me = await taker(request, 'Sora')
    await expect.poll(async () => (await pageOf(request, me.token, publicationId))?.canView,
      { message: 'the video publication goes live', timeout: 30_000 }).toBe(true)

    await videoServer(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ①v: a video card: the title, its line, the video; no reward, no count, nothing to start.
    await searchHome(page, base)
    const card = page.getByTestId('feed-card')
    await expect(card).toHaveCount(1)
    await expect(card).toHaveAttribute('data-publication', publicationId)
    await expect(card.getByTestId('feed-card-name')).toContainText(base)
    await expect(card.getByTestId('feed-card-intro')).toBeVisible()
    // The home plays its video in place (the player over the video's own picture), as any post's.
    await expect(card.getByTestId('feed-card-playing').or(card.getByTestId('feed-card-picture')).first()).toBeVisible()
    for (const none of ['feed-card-reward', 'feed-card-no-reward', 'feed-card-new']) {
      await expect(card.getByTestId(none)).toHaveCount(0)
    }
    await expectAccessible(page, 'the home with a video card', { expect })
    await shot(page, '1v-home')

    // ⑤v: the picture opens the video mode on this video (the first page); watching it is reported and counted.
    let reports = 0
    page.on('request', (request) => {
      if (request.url().includes('/api/processes/QB_VIDEO_VIEW_REPORT')) reports += 1
    })
    const counted = page.waitForResponse(async (response) => {
      if (!response.url().includes('/api/processes/QB_VIDEO_VIEW_REPORT')) return false
      const body = await response.json().catch(() => null)
      return (body?.output?.outcome ?? body?.outcome) === 'COUNTED'
    }, { timeout: 60_000 })
    // A video file plays in the app's own player, whose stage has the button to the video mode. Played to its end on
    // the home (muted, once: not watched, nothing reported), it starts again from the start as the mode opens
    // (2026-12-27), and watching it there counts.
    const file = page.getByTestId('video-stage-file')
    await expect.poll(() => file.evaluate((video: HTMLVideoElement) => video.ended), { timeout: 30_000 }).toBe(true)
    expect(reports, 'the home alone reports no view').toBe(0)
    await page.getByTestId('video-open').click()
    const viewer = page.getByTestId('shorts-viewer')
    await expect(viewer).toBeVisible()
    const screen = viewer.getByTestId('shorts-screen').first()
    await expect(screen).toHaveAttribute('data-publication', publicationId)
    await expect(screen).toHaveAttribute('data-kind', 'VIDEO')
    await expect(screen.getByTestId('shorts-back')).toBeVisible()
    await expect(screen.getByTestId('shorts-name')).toContainText(base)
    await expect(screen.getByTestId('shorts-intro')).toBeVisible()
    for (const none of ['shorts-start', 'shorts-continue', 'shorts-reward', 'shorts-gains']) {
      await expect(screen.getByTestId(none)).toHaveCount(0)
    }
    await expect.poll(() => file.evaluate((video: HTMLVideoElement) => !video.ended && !video.paused),
      { message: 'the ended video plays again from the start' }).toBe(true)
    await shot(page, '5v-video-mode')
    await counted
    expect((await pageOf(request, me.token, publicationId))?.viewedAt).toBeTruthy()

    // Watched, it is off the home.
    await searchHome(page, base)
    await expect(page.getByTestId('feed-card')).toHaveCount(0)
    await shot(page, '1b2-home-after-watching')

    // ⑥v: and a row of the record: the title, "watched", one link that plays it again (not counted again).
    await takerArea(page, 'history').click()
    const row = page.getByTestId('history-row').filter({ hasText: base })
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-entry', 'VIEW')
    await expect(row.getByTestId('history-state')).toBeVisible()
    await expect(row.getByTestId('history-play')).toBeVisible()
    await expectAccessible(page, 'the record with a watched video', { expect })
    await shot(page, '6v-record')
    await row.getByTestId('history-open').click()
    await expect(page.getByTestId('shorts-viewer')).toBeVisible()
    await expect(page.getByTestId('shorts-screen').first()).toHaveAttribute('data-publication', publicationId)
    // ⑤v2: its menu.
    await page.getByTestId('shorts-screen').first().getByTestId('shorts-more').click()
    await expect(page.getByTestId('shorts-menu')).toBeVisible()
    await shot(page, '5v2-video-mode-menu')

    // ②v: who is not signed in reads its share page: the title, the line, the video; the button opens the video mode.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const visitor = await context.newPage()
    await videoServer(visitor)
    await visitor.goto(`/taker/p/${publicationId}`)
    const share = visitor.getByTestId('share')
    await expect(share).toHaveAttribute('data-kind', 'VIDEO')
    await expect(share.getByRole('heading', { level: 1 })).toContainText(base)
    await expect(share.getByTestId('share-lead')).toBeVisible()
    await expect(share.getByTestId('share-video')).toBeVisible()
    await expectAccessible(visitor, 'the share page of a video publication', { expect })
    await shot(visitor, '2v-share')
    await share.getByTestId('share-video').click()
    await expect(visitor.getByTestId('shorts-viewer')).toBeVisible()
    await shot(visitor, '2v-share-watching')
    await context.close()
  })
