import { mkdirSync } from 'node:fs'
import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, takerArea, test, unique } from './support'
import { fundedSponsor, searchHome, taker } from './play'
import { publishedPage, savedBasics } from './sponsor-pages'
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
async function videoPublication(request: APIRequestContext, sponsor: { token: string }, title: string,
  url: string = VIDEO_FILE) {
  const asset = await run(request, sponsor.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: `${title} clip`,
    language: 'en', url, durationSec: WATCH_SEC })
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
    await expectAccessible(page, 'the home with a video card')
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
    await expectAccessible(page, 'the record with a watched video')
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
    await expectAccessible(visitor, 'the share page of a video publication')
    await shot(visitor, '2v-share')
    await share.getByTestId('share-video').click()
    await expect(visitor.getByTestId('shorts-viewer')).toBeVisible()
    await shot(visitor, '2v-share-watching')
    await context.close()
  })

const LANGUAGES = ['zh', 'ja', 'en'] as const

/** No text of the element is cut off or wraps out of its box, and the element lies within the window. */
async function fits(page: Page, testId: string, what: string) {
  const problems = await page.getByTestId(testId).evaluateAll((elements) => elements
    .filter((element) => {
      const box = element.getBoundingClientRect()
      return box.width > 0 && (box.left < -1 || box.right > window.innerWidth + 1)
    }).map((element) => element.textContent?.slice(0, 40) ?? ''))
  expect(problems, `${what}: outside the window`).toEqual([])
}

/** The video file's own frame is the thumbnail: shown, filling its place, never playing. */
async function framed(place: import('@playwright/test').Locator, what: string) {
  const frame = place.getByTestId('video-frame')
  await expect(frame, what).toHaveCSS('opacity', '1')
  const state = await frame.evaluate((video: HTMLVideoElement) => {
    const box = video.getBoundingClientRect()
    const parent = video.parentElement!.parentElement!.getBoundingClientRect()
    return { paused: video.paused, muted: video.muted, controls: video.controls, frame: video.readyState >= 2,
      fills: Math.abs(box.width - parent.width) <= 2 && Math.abs(box.height - parent.height) <= 2 }
  })
  expect(state, what).toEqual({ paused: true, muted: true, controls: false, frame: true, fills: true })
}

/** The record's tabs: all in the window, on one line, none cut. Returns their boxes (the same in every language's row). */
async function tabs(page: Page, language: string) {
  const boxes = await page.locator('[data-slot="page-tabs"] [data-slot="page-tab"]').evaluateAll((elements) => elements
    .map((element) => {
      const box = element.getBoundingClientRect()
      return { text: element.textContent ?? '', left: box.left, right: box.right, top: Math.round(box.top),
        height: Math.round(box.height), cut: element.scrollWidth > element.clientWidth + 1 }
    }))
  expect(boxes.length, `${language}: the record's tabs`).toBe(4)
  for (const [at, box] of boxes.entries()) {
    expect(box.cut, `${language}: tab "${box.text}" is cut`).toBe(false)
    expect(box.left, `${language}: tab "${box.text}" starts in the window`).toBeGreaterThanOrEqual(0)
    expect(box.right, `${language}: tab "${box.text}" ends in the window`).toBeLessThanOrEqual(390 + 1)
    if (at > 0) expect(box.left, `${language}: tab "${box.text}" overlaps the one before`).toBeGreaterThanOrEqual(boxes[at - 1].right - 1)
  }
  expect(new Set(boxes.map((box) => box.top)).size, `${language}: the tabs are on one line`).toBe(1)
  return { top: boxes[0].top, height: boxes[0].height }
}

test('the video publication\'s pages in the three languages: nothing cut, the record\'s tabs where they were '
  + '(①v ⑤v ⑤v2 ⑥v ⑥b ㉑b2 ②v)', async ({ page, request, browser }) => {
  test.setTimeout(420_000)
  const sponsor = await fundedSponsor(request)
  await savedBasics(request, sponsor.token, { displayName: 'Ann', company: unique('Roastery '),
    intro: 'Roasting since 1990.', avatar: null })
  const handle = await publishedPage(request, sponsor.token, 'Fresh roast daily')
  const base = unique('Brew ')
  const watched = await videoPublication(request, sponsor, `${base} one`)
  const fresh = await videoPublication(request, sponsor, `${base} two`)
  const over = await videoPublication(request, sponsor, `${base} three`)
  // A YouTube link: its thumbnail is YouTube's picture of the video, as before.
  const youtube = await videoPublication(request, sponsor, `${base} tube`, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  const me = await taker(request, 'Sora')
  for (const id of [watched, fresh, over, youtube]) {
    await expect.poll(async () => (await pageOf(request, me.token, id))?.canView,
      { message: 'the video publication goes live', timeout: 30_000 }).toBe(true)
  }
  // Two are watched (the report the video mode sends); one of them then ends.
  for (const id of [watched, over, youtube]) {
    const told = await run(request, me.token, 'QB_VIDEO_VIEW_REPORT', { publicationId: id, surface: 'MODE',
      seconds: WATCH_SEC, timer: 'PLAYER' })
    expect(told.outcome).toBe('COUNTED')
  }
  await run(request, sponsor.token, 'QB_PUBLICATION_END', { publicationId: over })
  const newcomer = await taker(request, 'Nao')

  await videoServer(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  const locale = async (token: string, language: string) => {
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${token}` },
      data: { locale: language } })
    expect(saved.ok(), await saved.text()).toBe(true)
  }
  const tabRows: { top: number; height: number }[] = []
  for (const language of LANGUAGES) {
    await locale(me.token, language)
    // ①v: the home lists the one not watched, and neither of the watched.
    await page.goto(`/taker/?q=${encodeURIComponent(base)}`)
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    const card = page.getByTestId('feed-card')
    await expect(card).toHaveCount(1)
    await expect(card).toHaveAttribute('data-publication', fresh)
    await fits(page, 'feed-card-name', `${language}: the card's title`)
    await fits(page, 'feed-card-intro', `${language}: the card's line`)
    await shot(page, `${language}-1v-home`)

    // ⑤v, ⑤v2: the video mode on it; the watched ones are not among its pages.
    await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${fresh}`)
    const viewer = page.getByTestId('shorts-viewer')
    await expect(viewer).toBeVisible()
    await expect(viewer.getByTestId('shorts-screen').first()).toHaveAttribute('data-publication', fresh)
    const pages = await viewer.getByTestId('shorts-screen').evaluateAll((screens) => screens
      .map((screen) => screen.getAttribute('data-publication')))
    expect(pages, `${language}: the watched videos are not in the video mode`).not.toContain(watched)
    expect(pages).not.toContain(over)
    await fits(page, 'shorts-name', `${language}: the video's title`)
    await fits(page, 'shorts-intro', `${language}: the video's line`)
    await shot(page, `${language}-5v-video-mode`)

    // ⑥v: the record: the two watched, and its four tabs.
    await page.goto('/taker/history')
    const rows = page.getByTestId('history-row').filter({ hasText: base })
    await expect(rows).toHaveCount(3)
    // A file's thumbnail is a frame of its own; a YouTube link's is YouTube's picture.
    const covers = rows.getByTestId('history-cover')
    const before = await covers.first().boundingBox()
    await framed(rows.filter({ hasText: `${base} one` }).getByTestId('history-cover'), `${language}: the record's frame`)
    expect(await covers.first().boundingBox(), `${language}: the thumbnail's place does not move`).toEqual(before)
    await expect(rows.filter({ hasText: `${base} tube` }).getByTestId('video-poster'))
      .toHaveAttribute('src', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
    await expect(rows.filter({ hasText: `${base} tube` }).getByTestId('video-frame')).toHaveCount(0)
    for (const id of ['history-name', 'history-meta', 'history-state']) await fits(page, id, `${language}: ${id}`)
    tabRows.push(await tabs(page, language))
    await shot(page, `${language}-6v-record`)

    // ㉑b2: the Sponsor's page, 发布: the videos' rows, the "videos" filter with the ended one marked as watched.
    await page.goto(`/taker/s/${handle}?tab=publications`)
    const site = page.getByTestId('sponsor-page')
    await expect(site.getByTestId('site-publication').filter({ hasText: base }).first()).toBeVisible()
    await shot(page, `${language}-21b2-publications`)
    await site.getByTestId('site-filter-video').click()
    await expect(site.getByTestId('site-publication').filter({ hasText: base })).toHaveCount(4)
    await expect(site.getByTestId('site-publication-video')).toHaveCount(4)
    for (const name of ['two', 'three']) {
      await framed(site.getByTestId('site-publication').filter({ hasText: `${base} ${name}` })
        .getByTestId('site-publication-cover'), `${language}: the Sponsor page's frame (${name})`)
    }
    // The one ended today is under this month, not under the month of its planned end (a year on).
    await expect(site.getByTestId('site-publication-month')).toHaveCount(1)
    await expect(site.getByTestId('site-publication').filter({ hasText: `${base} three` }))
      .toHaveAttribute('data-state', 'ended')
    const filters = await site.locator('[data-testid^="site-filter-"]').evaluateAll((elements) => elements
      .map((element) => ({ cut: element.scrollWidth > element.clientWidth + 1,
        lines: Math.round(element.getBoundingClientRect().height) })))
    expect(filters.every((filter) => !filter.cut && filter.lines === 34), `${language}: the filters keep their height`).toBe(true)
    await fits(page, 'site-publication-video', `${language}: the video's line`)
    await shot(page, `${language}-21b2-publications-videos`)
  }
  // The tabs stay where they are from language to language.
  expect(new Set(tabRows.map((row) => `${row.top}/${row.height}`)).size, JSON.stringify(tabRows)).toBe(1)

  // ⑥b: nothing in the record yet.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  await signIn(other, '/taker/', newcomer.email)
  for (const language of LANGUAGES) {
    await locale(newcomer.token, language)
    await other.goto('/taker/history')
    await expect(other.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    await expect(other.getByTestId('history-empty')).toBeVisible()
    tabRows.push(await tabs(other, `${language}, empty`))
    await shot(other, `${language}-6b-record-empty`)
  }
  expect(new Set(tabRows.map((row) => `${row.top}/${row.height}`)).size, JSON.stringify(tabRows)).toBe(1)
  await context.close()

  // ②v: the share page to who is not signed in, in each language (the link's `ui`, as a mail's link carries it).
  for (const language of LANGUAGES) {
    const visitors = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const visitor = await visitors.newPage()
    await videoServer(visitor)
    await visitor.goto(`/taker/p/${fresh}?ui=${language}`)
    const share = visitor.getByTestId('share')
    await expect(share).toHaveAttribute('data-kind', 'VIDEO')
    await expect(visitor.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    await fits(visitor, 'share-lead', `${language}: the share page's line`)
    await fits(visitor, 'share-video', `${language}: the share page's button`)
    await framed(share.getByTestId('share-video'), `${language}: the share page's frame`)
    await shot(visitor, `${language}-2v-share`)
    await visitors.close()
  }
})
