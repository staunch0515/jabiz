import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { SECOND_UPRIGHT_VIDEO_FILE, SECOND_VIDEO_FILE, UPRIGHT_VIDEO_FILE, VIDEO_FILE, videoServer } from './video-server'

/*
 * Q120d (boards ⑤ Shorts, ⑤b ShortsMid, ⑤c ShortsRules; docs/quizbuks/plans/impl/Q120d.md): a post's video opens the
 * full-screen video mode, whose pages follow the finger (a fifth of the height or a flick turns the page, the first
 * pulled down goes back to the home), with "back" and "more" at the top and, at the foot, the Sponsor, the name, the
 * reward, share, "start the challenge" (the start page), the progress bar and the controls. The search narrows the home
 * to this test's publications.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** What a board's publication says (its texts, its end, its questions), where the boards' screenshots need it. */
interface BoardData {
  /** The quiz's title (the search finds it) when the name shown is the board's. */
  title?: string
  intro?: string
  language?: 'en' | 'zh' | 'ja'
  /** How long it stays open, from now. */
  openForMs?: number
  /** The questions: each with its points; the first option of each is the right one. */
  questions?: { stem: string; points: number }[]
  passScore?: number
  /** The reward of a pass (the default: a quarter of the balance). */
  reward?: number
}

/**
 * A live publication of the sponsor's, of a quiz whose video is `video` (none: no video), marked vertical by the
 * sponsor when `vertical`.
 */
async function shortsPublication(request: APIRequestContext, sponsor: { token: string; balance: number }, name: string,
  video: string | null, vertical?: boolean, board: BoardData = {}) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: board.title ?? `${name} quiz`, timeLimitSec: 300,
    ...(board.intro ? { intro: board.intro } : {}), ...(board.language ? { language: board.language } : {}) })
  const quizId = quiz.quizId as string
  if (video) {
    await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: 'Short', url: video,
      ...(vertical ? { vertical: true } : {}) })
  }
  const questions = board.questions ?? [{ stem: 'What did the short show?', points: 1 }]
  for (const question of questions) {
    await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: question.stem, points: question.points,
      options: [{ text: 'A song', correct: true }, { text: 'A map' }] })
  }
  const full = questions.reduce((sum, question) => sum + question.points, 0)
  const passScore = board.passScore ?? full
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + (board.openForMs ?? 7 * 86_400_000)).toISOString(),
    timeLimitSec: 300, passScore, tiers: [{ fromScore: 0, toScore: passScore - 1, reward: 0 },
      { fromScore: passScore, toScore: full, reward: board.reward ?? Math.floor(sponsor.balance / 4) }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}


/** A finger's swipe over the page shown, as the mouse's (pointer events), `dy` px in `steps` moves. */
async function swipe(page: Page, dy: number, { from = 560, steps = 8 }: { from?: number; steps?: number } = {}) {
  await page.mouse.move(195, from)
  await page.mouse.down()
  await page.mouse.move(195, from + dy, { steps })
  await page.mouse.up()
}

test('the home has no shelf of short videos; the video mode follows the finger, the wheel and the keys (⑤c)', async ({ page, request }) => {
  test.setTimeout(180_000)
  // No YouTube here: the player is a blank page.
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><html lang="en"><title>Player</title></html>' }))
  const sponsor = await fundedSponsor(request)
  const base = unique('Shorts run ')
  const first = await shortsPublication(request, sponsor, `${base} one`, 'https://www.youtube.com/shorts/dQw4w9WgXcQ')
  const second = await shortsPublication(request, sponsor, `${base} two`, 'https://youtube.com/shorts/aaaaaaaaaaa')
  const me = await taker(request, 'Sora')
  await untilLive(request, me.token, first)
  await untilLive(request, me.token, second)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(2)
  await expect(page.getByTestId('shorts-shelf')).toHaveCount(0)
  // An old address of the vertical mode opens the video mode on the same publication.
  await page.goto(`/taker/?q=${encodeURIComponent(base)}&shorts=${second}`)
  await expect(page).toHaveURL(new RegExp(`[?&]video=${second}`))
  const viewer = page.getByTestId('shorts-viewer')
  await expect(viewer).toBeVisible()
  const current = viewer.locator('[data-testid="shorts-screen"][data-current]')
  await expect(current).toHaveAttribute('data-publication', second)
  await expect(viewer.getByTestId('shorts-position')).toHaveText('1 of 2')
  // Board ⑤: only "back" and "more" at the top; no arrows, no "n of N" in view.
  await expect(current.getByTestId('shorts-back')).toBeVisible()
  await expect(current.getByTestId('shorts-more')).toBeVisible()
  await expect(viewer.getByTestId('shorts-position')).not.toBeInViewport()
  for (const gone of ['shorts-close', 'shorts-previous', 'shorts-next', 'shorts-details']) {
    await expect(viewer.getByTestId(gone)).toHaveCount(0)
  }
  await expect(page.locator('iframe')).toHaveCount(1)
  await expectAccessible(page, 'app video mode')

  // A swipe up past a fifth of the height: the next one, settled where the window is.
  await swipe(page, -260)
  await expect(current).toHaveAttribute('data-publication', first)
  await expect(current).toBeInViewport({ ratio: 0.95 })
  // Less than a fifth, slowly: back where it was.
  await swipe(page, 120, { steps: 30 })
  await expect(current).toHaveAttribute('data-publication', first)
  await expect(current).toBeInViewport({ ratio: 0.95 })
  // The last one pushed up resists (a third of the way) and stays.
  await swipe(page, -300)
  await expect(current).toHaveAttribute('data-publication', first)
  // A wheel: one page a gesture.
  await current.getByTestId('shorts-name').hover()
  await page.mouse.wheel(0, -120)
  await expect(current).toHaveAttribute('data-publication', second)
  await page.keyboard.press('ArrowDown')
  await expect(current).toHaveAttribute('data-publication', first)
  await page.keyboard.press('ArrowUp')
  await expect(current).toHaveAttribute('data-publication', second)
  await expect(current).toBeInViewport({ ratio: 0.95 })
  // The page's keys go with it, and stay over the app's player as it moves in (the player lies beneath the pages).
  const covered = await page.evaluate(async () => {
    const under: string[] = []
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    const end = performance.now() + 800
    while (performance.now() < end) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      for (const button of document.querySelectorAll<HTMLElement>('[data-current] [data-testid="shorts-back"], [data-current] [data-testid="shorts-more"]')) {
        const box = button.getBoundingClientRect()
        if (box.bottom < 0 || box.top > window.innerHeight) continue
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        if (hit && !button.contains(hit) && hit.closest('[data-testid="video-stage"]')) under.push(button.dataset.testid!)
      }
    }
    return under
  })
  expect(covered).toEqual([])
  await expect(current).toHaveAttribute('data-publication', first)
  await expect(page.locator('iframe')).toHaveCount(1)

  // Back to the home ("back", Escape, or the first page pulled down); then again, and on to the start page.
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(page.getByTestId('home')).toBeVisible()
  await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${second}`)
  await expect(current).toHaveAttribute('data-publication', second)
  await swipe(page, 300, { from: 300 })
  await expect(viewer).toHaveCount(0)
  await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${first}`)
  await current.getByTestId('shorts-start').click()
  await expect(page).toHaveURL(new RegExp(`/taker/p/${first}$`))
  await expect(page.getByTestId('detail-start')).toBeVisible()
})

test('a post\'s video opens the video mode: black, landscape across above the middle, the posts without a video skipped (⑤)',
  async ({ page, request }) => {
  test.setTimeout(180_000)
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><html lang="en"><title>Player</title></html>' }))
  // Nothing plays by itself: the pages fade rather than slide (⑤c rule 10).
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const sponsor = await fundedSponsor(request)
  const base = unique('Videos run ')
  // Newest first on the home: the landscape one, the one without a video, then the other landscape one.
  const last = await shortsPublication(request, sponsor, `${base} three`, 'https://www.youtube.com/watch?v=bbbbbbbbbbb')
  const none = await shortsPublication(request, sponsor, `${base} two`, null)
  const first = await shortsPublication(request, sponsor, `${base} one`, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  const me = await taker(request, 'Rin')
  for (const id of [first, none, last]) await untilLive(request, me.token, id)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(3)
  const post = page.getByTestId('feed-card').filter({ hasText: `${base} one` })
  await post.getByTestId('feed-card-picture').click()
  await expect(page).toHaveURL(new RegExp(`[?&]video=${first}`))
  const viewer = page.getByTestId('shorts-viewer')
  await expect(viewer).toBeVisible()
  expect(await page.getByTestId('shorts-backdrop').evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe('rgb(0, 0, 0)')
  await expect(viewer.locator(`[data-publication="${none}"]`)).toHaveCount(0)
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', first)
  await expect(current.getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'landscape')
  // Board ⑤: across the width, at 250–470 of 844.
  const box = (await current.getByTestId('shorts-video-box').boundingBox())!
  expect(box.width, 'a landscape video across the screen').toBeCloseTo(390, 0)
  expect(box.height).toBeCloseTo(390 * 9 / 16, 0)
  expect(Math.abs(box.y - 250), `its top (${box.y}) where the board has it`).toBeLessThanOrEqual(2)
  // At the foot, over the page: the start (no "watch it first"), and "watch it across" for a landscape video.
  await expect(current.getByTestId('shorts-start')).toHaveText('Start the challenge')
  await expect(current.getByTestId('shorts-start')).toBeEnabled()
  await expectAccessible(page, 'app video mode')
  await page.keyboard.press('ArrowDown')
  await expect(current).toHaveAttribute('data-publication', last)
  await page.keyboard.press('ArrowUp')
  await expect(current).toHaveAttribute('data-publication', first)

  // "Start the challenge" opens the start page (②); nothing is started from here.
  let started = false
  page.on('request', (r) => { if (r.url().includes('/api/processes/QB_ATTEMPT_START/')) started = true })
  await current.getByTestId('shorts-start').click()
  await expect(page).toHaveURL(new RegExp(`/taker/p/${first}$`))
  expect(started).toBe(false)
})

test('a vertical video fills its page and plays at once; a tap hides the keys, the controls drive it (F-S10, ⑤)',
  async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><html lang="en"><title>Player</title></html>' }))
  const sponsor = await fundedSponsor(request)
  const base = unique('Tall run ')
  // Newest first on the home: the file the sponsor marked vertical, then the Shorts link.
  const short = await shortsPublication(request, sponsor, `${base} short`, 'https://www.youtube.com/shorts/cccccccccc1')
  const file = await shortsPublication(request, sponsor, `${base} file`, UPRIGHT_VIDEO_FILE, true)
  const me = await taker(request, 'Tall')
  await untilLive(request, me.token, short)
  await untilLive(request, me.token, file)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(2)
  const post = page.getByTestId('feed-card').filter({ hasText: `${base} file` })
  await post.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await expect(page.getByTestId('video-open')).toBeVisible()
  await page.getByTestId('video-open').click()
  await expect(page).toHaveURL(new RegExp(`[?&]video=${file}`))
  const viewer = page.getByTestId('shorts-viewer')
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', file)
  await expect(current.getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'vertical')

  // The player over all of the phone's screen, the picture cut rather than letterboxed.
  const stage = page.getByTestId('video-stage')
  const filled = async (width: number, height: number, left = 0) => {
    await expect.poll(async () => {
      const box = await stage.boundingBox()
      return !!box && [box.x - left, box.y, box.width - width, box.height - height].every((off) => Math.abs(off) <= 1)
    }, { message: `the player covers ${width} by ${height} from ${left}` }).toBe(true)
  }
  await filled(390, 844)
  const video = page.getByTestId('video-stage-file')
  expect(await video.evaluate((element) => getComputedStyle(element).objectFit)).toBe('cover')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused && element.currentTime > 0.5),
    { message: 'the file plays by itself' }).toBe(true)
  expect(await video.evaluate((element: HTMLVideoElement) => element.controls)).toBe(false)
  // The time left and the progress bar follow the video.
  await expect(current.getByTestId('shorts-remaining')).toHaveText(/^-\d+:\d\d$/)
  await expect.poll(async () => Number(await current.getByTestId('shorts-progress').getAttribute('aria-valuemax')))
    .toBeGreaterThan(0)
  // The controls row's key pauses and plays on; paused, the round mark is in the middle.
  const toggle = current.getByTestId('shorts-play-toggle')
  await toggle.click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
  await expect(current.getByTestId('shorts-paused')).toBeVisible()
  await toggle.click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused)).toBe(true)
  // The speed: each tap the next.
  await current.getByTestId('shorts-speed').click()
  await expect(current.getByTestId('shorts-speed')).toHaveText('1.25x')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.playbackRate)).toBe(1.25)
  await current.getByTestId('shorts-speed').click()
  await current.getByTestId('shorts-speed').click()
  await current.getByTestId('shorts-speed').click()
  await current.getByTestId('shorts-speed').click()
  await expect(current.getByTestId('shorts-speed')).toHaveText('1x')
  // The name and the keys lie over the video, and take their taps.
  const start = current.getByTestId('shorts-start')
  const box = (await start.boundingBox())!
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="shorts-start"]') != null,
    [box.x + box.width / 2, box.y + box.height / 2])).toBe(true)
  await expectAccessible(page, 'app video mode, a vertical file over the screen')
  // A tap on the picture hides the keys (the video plays on); another shows them.
  await page.mouse.click(195, 300)
  await expect(current.getByTestId('shorts-keys')).toHaveAttribute('data-hidden', 'true')
  await expect(current.getByTestId('shorts-keys')).toHaveCSS('opacity', '0')
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false)
  await expectAccessible(page, 'app video mode, the keys hidden')
  await page.mouse.click(195, 300)
  await expect(current.getByTestId('shorts-keys')).not.toHaveAttribute('data-hidden')

  // The wide layout: the full height, in a column of the video's shape in the middle.
  await page.setViewportSize({ width: 1280, height: 800 })
  await filled(450, 800, 415)
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused)).toBe(true)

  // The Shorts link: YouTube's frame given the vertical shape over all of the screen.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(current.getByTestId('video-poster')).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await expect(current).toHaveAttribute('data-publication', short)
  await expect(current).toBeInViewport({ ratio: 0.9 })
  await expect(current.getByTestId('shorts-poster').getByTestId('video-poster'))
    .toHaveAttribute('src', 'https://i.ytimg.com/vi/cccccccccc1/hqdefault.jpg')
  await expect(current.getByTestId('shorts-poster')).toHaveCSS('opacity', '1')
  await filled(390, 844)
  const frame = stage.locator('iframe')
  await expect(frame).toHaveAttribute('src', /autoplay=1&mute=1/)
  await expect.poll(async () => {
    const box = await frame.boundingBox()
    return !!box && Math.abs(box.width - 844 * 9 / 16) <= 1 && Math.abs(box.height - 844) <= 1
  }, { message: 'the frame is 9:16 over all of the screen' }).toBe(true)
  // Back to the file: it goes on from where it was left (⑤c rule 4).
  await page.keyboard.press('ArrowUp')
  await expect(current).toHaveAttribute('data-publication', file)
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime > 1),
    { message: 'the file goes on from where it was' }).toBe(true)
})

test('the video mode keeps the sound on from video to video; the mute key turns it off (2026-11-28, ⑤)',
  async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const base = unique('Loud run ')
  const later = await shortsPublication(request, sponsor, `${base} two`, SECOND_UPRIGHT_VIDEO_FILE, true)
  const first = await shortsPublication(request, sponsor, `${base} one`, UPRIGHT_VIDEO_FILE, true)
  const me = await taker(request, 'Loud')
  await untilLive(request, me.token, later)
  await untilLive(request, me.token, first)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(2)
  const post = page.getByTestId('feed-card').filter({ hasText: `${base} one` })
  await post.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await expect(page.getByTestId('video-open')).toBeVisible()
  const stage = page.getByTestId('video-stage')
  await expect(stage).toHaveCSS('border-radius', '15px')
  const video = page.getByTestId('video-stage-file')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.muted)).toBe(true)
  // The tap opens the video mode with the sound on.
  await page.getByTestId('video-open').click()
  const viewer = page.getByTestId('shorts-viewer')
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', first)
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.muted && !element.paused)).toBe(true)
  await expect(stage).toHaveCSS('border-radius', '0px')
  await expect(current.getByTestId('shorts-mute')).toHaveAccessibleName('Mute')
  // The next video plays in the same element, with the sound.
  await video.evaluate((element) => element.setAttribute('data-e2e-kept', ''))
  await swipe(page, -300)
  await expect(current).toHaveAttribute('data-publication', later)
  await expect(video).toHaveAttribute('src', SECOND_UPRIGHT_VIDEO_FILE)
  await expect(video).toHaveAttribute('data-e2e-kept', '')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.muted && !element.paused
    && element.currentTime > 0.5), { message: 'the next video plays with the sound' }).toBe(true)
  await current.getByTestId('shorts-mute').click()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.muted)).toBe(true)
  await expect(current.getByTestId('shorts-mute')).toHaveAccessibleName('Turn the sound on')
})

test('the "more" menu: speed, the next one when it ends, the publication, not interested (⑤)', async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const base = unique('Menu run ')
  const later = await shortsPublication(request, sponsor, `${base} two`, SECOND_UPRIGHT_VIDEO_FILE, true)
  const first = await shortsPublication(request, sponsor, `${base} one`, UPRIGHT_VIDEO_FILE, true)
  const me = await taker(request, 'Menu')
  await untilLive(request, me.token, later)
  await untilLive(request, me.token, first)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${first}`)
  const viewer = page.getByTestId('shorts-viewer')
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', first)
  const video = page.getByTestId('video-stage-file')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.duration > 0)).toBe(true)
  await current.getByTestId('shorts-more').click()
  const menu = page.getByTestId('shorts-menu')
  await expect(menu).toBeVisible()
  await expectAccessible(page, 'app video mode menu')
  await menu.getByTestId('shorts-menu-speed-2').click()
  await expect(menu.getByTestId('shorts-menu-speed-2')).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.playbackRate)).toBe(2)
  // A video file has no captions: said, and off.
  await expect(menu.getByTestId('shorts-menu-captions')).toBeDisabled()
  await menu.getByTestId('shorts-menu-auto-next').click()
  await expect(menu.getByTestId('shorts-menu-auto-next')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(viewer).toBeVisible()
  // Played to its end, the next one.
  await video.evaluate((element: HTMLVideoElement) => { element.currentTime = Math.max(0, element.duration - 0.3) })
  await expect(current).toHaveAttribute('data-publication', later, { timeout: 15_000 })
  // Not interested: blocked, and the mode moves on (here, back to the one before).
  await current.getByTestId('shorts-more').click()
  await page.getByTestId('shorts-menu-not-interested').click()
  await expect(current).toHaveAttribute('data-publication', first)
  await expect(viewer.locator(`[data-publication="${later}"]`)).toHaveCount(0)
  await expect(page.getByTestId('shorts-menu')).toHaveCount(0)
  // "Go to this publication": its start page.
  await current.getByTestId('shorts-more').click()
  await page.getByTestId('shorts-menu-publication').click()
  await expect(page).toHaveURL(new RegExp(`/taker/p/${first}$`))
})

/** A stand-in for YouTube's player: a plain picture that says it plays, at 0:32 of 1:35 (board ⑤'s "-1:03"). */
const TIMED_YOUTUBE = `<!doctype html><html lang="zh"><title>Player</title><body style="margin:0;background:#3a3f3d"><script>
setInterval(() => parent.postMessage(JSON.stringify({ event: 'infoDelivery',
  info: { playerState: 1, currentTime: 32, duration: 95 } }), '*'), 400)
</script></body></html>`

/** A stand-in for Vimeo's player: it says it is ready, refuses every speed and has no captions (board ⑤e). */
const LIMITED_VIMEO = `<!doctype html><html lang="zh"><title>Player</title><body style="margin:0;background:#3a3f3d"><script>
const say = (data) => parent.postMessage(JSON.stringify(data), '*')
say({ event: 'ready' })
addEventListener('message', (event) => {
  let data = event.data
  try { data = typeof data === 'string' ? JSON.parse(data) : data } catch { return }
  if (data && data.method === 'setPlaybackRate') say({ event: 'error', data: { method: 'setPlaybackRate', name: 'Error' } })
  if (data && data.method === 'getTextTracks') say({ method: 'getTextTracks', value: [] })
})
</script></body></html>`

/** The boards' texts (⑤: 云岭茶舍's tea, 山野书屋's book), in Chinese as the boards are. */
const LEAF = { name: '一片叶子背后的山', intro: '西双版纳的气候、古树茶与台地茶、遮阴树与生物多样性。' }
const TEA = { name: '一杯好茶的水温与时间', intro: '同一泡茶，85 度和 100 度冲出来差在哪里。' }
const BOOK = { name: '一本书怎么读三遍', intro: '第一遍看结构，第二遍做笔记，第三遍讲给别人听。' }
const HOUR = 3_600_000

test.describe('the boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  /** A screenshot kept in the test's output folder under the name of the pull request's table, and attached. */
  async function shot(page: Page, name: string, file: string) {
    const path = test.info().outputPath(file)
    await page.screenshot({ path })
    await test.info().attach(name, { path, contentType: 'image/png' })
  }

  test('⑤ the keys shown, paused and hidden, the menu, an answered page; ⑤b half way', async ({ page, request }) => {
    test.setTimeout(240_000)
    await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html', body: TIMED_YOUTUBE }))
    const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
    const base = unique('Boards ')
    const answered = await shortsPublication(request, sponsor, BOOK.name, 'https://www.youtube.com/shorts/cccccccccc2', true,
      { title: `${base} book`, intro: BOOK.intro, language: 'zh', passScore: 40, reward: 45,
        questions: [{ stem: '第一遍看什么？', points: 45 }, { stem: '第三遍做什么？', points: 5 }] })
    // Newest first: the leaf, then the tea (⑤b pulls it in).
    const tea = await shortsPublication(request, sponsor, TEA.name, 'https://www.youtube.com/watch?v=cccccccccc4', false,
      { title: `${base} tea`, intro: TEA.intro, language: 'zh', openForMs: 12 * 24 * HOUR + HOUR, reward: 200 })
    const leaf = await shortsPublication(request, sponsor, LEAF.name, 'https://www.youtube.com/watch?v=cccccccccc3', false,
      { title: `${base} leaf`, intro: LEAF.intro, language: 'zh', openForMs: 6 * HOUR + 30 * 60_000, reward: 100 })
    const me = await taker(request, 'Board')
    // The boards are drawn with the newest first; the home's own default is the highest reward (Q127 H, ①s).
    await run(request, me.token, 'QB_SETTINGS_SAVE', { feedSort: 'NEWEST' })
    await untilLive(request, me.token, answered)
    await untilLive(request, me.token, tea)
    await untilLive(request, me.token, leaf)
    // The taker got the first question (45 points) and missed the second (5): 45 of 50, a pass.
    const started = await run(request, me.token, 'QB_ATTEMPT_START', { publicationId: answered })
    const questions = started.questions as { no: number; stem: string; options: { no: number; text: string }[] }[]
    await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId: answered,
      answers: questions.map((q) => ({ questionNo: q.no,
        selected: q.options.filter((o) => o.text === (q.stem === '第一遍看什么？' ? 'A song' : 'A map')).map((o) => o.no) })) })

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${leaf}`)
    const viewer = page.getByTestId('shorts-viewer')
    const current = viewer.locator('[data-current]')
    await expect(current).toHaveAttribute('data-publication', leaf)
    // ⑤: across, a little above the middle; the foot as the board's, the time left of the video and "watch it across".
    await expect(current.getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'landscape')
    await expect(current.getByTestId('shorts-intro')).toHaveText(LEAF.intro)
    await expect(current.getByTestId('shorts-left')).toHaveText(/^还剩 6 ?小时$/)
    await expect(current.getByTestId('shorts-reward')).toHaveText('最高 100 学分')
    await expect(current.getByTestId('shorts-remaining')).toHaveText('-1:03')
    await expect(current.getByTestId('shorts-landscape')).toBeVisible()
    const box = (await current.getByTestId('shorts-video-box').boundingBox())!
    expect(Math.round(box.y), 'the video across, above the middle (board: 250)').toBeGreaterThan(200)
    expect(Math.round(box.y + box.height), 'board: 470').toBeLessThan(520)
    // The reward is said whole (not cut).
    expect(await current.getByTestId('shorts-reward').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expectAccessible(page, 'app video mode, the board ⑤')
    await shot(page, '⑤ 视频流', 'Shorts-390.png')
    // Paused: the round play mark in the middle.
    await current.getByTestId('shorts-play-toggle').click()
    await expect(current.getByTestId('shorts-paused')).toBeVisible()
    await shot(page, '⑤ 暂停', 'Shorts-paused-390.png')
    await current.getByTestId('shorts-play-toggle').click()
    await expect(current.getByTestId('shorts-paused')).toHaveCount(0)
    // A tap on the picture hides the keys.
    await page.mouse.click(195, 160)
    await expect(current.getByTestId('shorts-keys')).toHaveCSS('opacity', '0')
    await shot(page, '⑤ 控件隐藏', 'Shorts-keys-hidden-390.png')
    await page.mouse.click(195, 160)
    // The menu: no title, no ×, each row with its icon.
    await current.getByTestId('shorts-more').click()
    const menu = page.getByTestId('shorts-menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('heading')).toHaveClass(/sr-only/)
    await expect(menu.getByRole('button', { name: /关闭|Close/ })).toHaveCount(0)
    await expect(menu.getByTestId('shorts-menu-publication').locator('svg')).toHaveCount(1)
    await page.waitForTimeout(600)
    await shot(page, '⑤ 更多', 'Shorts-menu-390.png')
    // A swipe down on the card closes it.
    const card = (await menu.boundingBox())!
    await page.mouse.move(195, card.y + 40)
    await page.mouse.down()
    await page.mouse.move(195, card.y + 160, { steps: 6 })
    await page.mouse.up()
    await expect(menu).toHaveCount(0)
    // ⑤b: pulled up half way (380 px), held.
    await page.mouse.move(195, 700)
    await page.mouse.down()
    await page.mouse.move(195, 320, { steps: 10 })
    await shot(page, '⑤b 划到一半', 'ShortsMid-390.png')
    await page.mouse.move(195, 700, { steps: 4 })
    await page.mouse.up()
    // The answered one, the home asked to show it: "合格 45/50", what it earned, no start.
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
    await searchHome(page, `${base} book`)
    await page.getByTestId('home-show-answered').click()
    const post = page.getByTestId('feed-card').filter({ hasText: BOOK.name })
    await post.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await page.getByTestId('video-open').click()
    await expect(current).toHaveAttribute('data-publication', answered)
    await expect(current.getByTestId('shorts-score')).toHaveText('合格 45/50')
    await expect(current.getByTestId('shorts-earned')).toHaveText('你得到 45 学分')
    await expect(current.getByTestId('shorts-start')).toHaveCount(0)
    await shot(page, '⑤ 答过的', 'Shorts-answered-390.png')
  })

  test('⑤d another site\'s video, ⑤f its menu, ⑤e the menu of a player that cannot do more', async ({ page, request }) => {
    test.setTimeout(180_000)
    await page.route('https://player.bilibili.com/**', (route) => route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><html lang="zh"><title>Player</title><body style="margin:0;background:#3a3f3d"></body></html>' }))
    await page.route('https://player.vimeo.com/**', (route) => route.fulfill({ contentType: 'text/html', body: LIMITED_VIMEO }))
    const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
    const base = unique('Other boards ')
    const limited = await shortsPublication(request, sponsor, LEAF.name, 'https://vimeo.com/120120120', false,
      { title: `${base} limited`, intro: LEAF.intro, language: 'zh', openForMs: 6 * HOUR + 30 * 60_000, reward: 100 })
    const other = await shortsPublication(request, sponsor, LEAF.name, 'https://www.bilibili.com/video/BV1GJ411x7h7', false,
      { title: `${base} other`, intro: LEAF.intro, language: 'zh', openForMs: 6 * HOUR + 30 * 60_000, reward: 100 })
    const me = await taker(request, 'Other')
    await untilLive(request, me.token, limited)
    await untilLive(request, me.token, other)

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${other}`)
    const viewer = page.getByTestId('shorts-viewer')
    const current = viewer.locator('[data-current]')
    await expect(current).toHaveAttribute('data-publication', other)
    const menu = page.getByTestId('shorts-menu')
    // ⑤d: Bilibili's own player, where it comes from under it; no progress bar or controls; the keys stay.
    await expect(current.locator('iframe[src*="player.bilibili.com"]')).toBeVisible()
    await expect(current.getByTestId('shorts-from')).toHaveText('来自哔哩哔哩 · 在画面上播放和暂停')
    await expect(current.getByTestId('shorts-intro')).toHaveText(LEAF.intro)
    await expect(current.getByTestId('shorts-progress')).toHaveCount(0)
    await expect(current.getByTestId('shorts-controls')).toHaveCount(0)
    await page.mouse.click(195, 160)
    await expect(current.getByTestId('shorts-keys')).not.toHaveAttribute('data-hidden')
    await expectAccessible(page, 'app video mode, another site')
    await shot(page, '⑤d 其他网站的视频', 'ShortsOther-390.png')
    // ⑤f: its menu: no speeds, no captions, the next one not by itself.
    await current.getByTestId('shorts-more').click()
    await expect(menu).toBeVisible()
    await expect(menu.getByTestId('shorts-menu-speed-refused')).toHaveText('这个视频不能调播放速度')
    await expect(menu.getByTestId('shorts-menu-captions')).toBeDisabled()
    await expect(menu.getByTestId('shorts-menu-other-site-next')).toHaveText('其他网站的视频播完不会自动换，要自己往上划')
    await page.waitForTimeout(600)
    await shot(page, '⑤f 其他网站的视频的菜单', 'ShortsOtherMenu-390.png')
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    // ⑤e: Vimeo refusing a speed (the speed key goes) and having no captions.
    await page.keyboard.press('ArrowDown')
    await expect(current).toHaveAttribute('data-publication', limited)
    await current.getByTestId('shorts-speed').click()
    await expect(current.getByTestId('shorts-speed')).toHaveCount(0)
    await expect(current.getByTestId('shorts-mute')).toBeVisible()
    await current.getByTestId('shorts-more').click()
    await expect(menu).toBeVisible()
    await expect(menu.getByTestId('shorts-menu-speed-refused')).toBeVisible()
    // Asked as the menu opens: no captions, said before any tap.
    await expect(menu.getByTestId('shorts-menu-captions')).toBeDisabled()
    await expect(menu.getByTestId('shorts-menu-no-captions')).toHaveText('这个视频没有字幕')
    await expect(menu.getByTestId('shorts-menu-other-site-next')).toHaveCount(0)
    await expectAccessible(page, 'app video mode, the menu of a limited player')
    await page.waitForTimeout(600)
    await shot(page, '⑤e 不能调倍速、没有字幕', 'ShortsMenuLimited-390.png')
  })
})

/** A real finger on a touch screen (Chrome's touch events, which the page also gets as pointer events). */
async function touchSession(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y, id: 1 }] })
  return {
    /** Down at `from`, `dy` px in `steps` moves `ms` apart; lifted unless `hold`. */
    async drag(dy: number, { from = 560, steps = 10, ms = 16, hold = false } = {}) {
      await touch('touchStart', from)
      for (let step = 1; step <= steps; step++) {
        await touch('touchMove', from + (dy * step) / steps)
        await page.waitForTimeout(ms)
      }
      if (!hold) await touch('touchEnd', from + dy)
    },
    async lift(y: number) {
      await touch('touchEnd', y)
    },
  }
}

test.describe('the video mode under a finger (boards ⑤b, ⑤c)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('half way up the next page is drawn whole; a fifth or a flick turns, less goes back; a tap is not a drag', async ({ page, request }) => {
    test.setTimeout(180_000)
    await videoServer(page)
    const sponsor = await fundedSponsor(request)
    const base = unique('Touch run ')
    const later = await shortsPublication(request, sponsor, `${base} two`, SECOND_VIDEO_FILE, false)
    const first = await shortsPublication(request, sponsor, `${base} one`, VIDEO_FILE, false)
    const me = await taker(request, 'Touch')
    await untilLive(request, me.token, later)
    await untilLive(request, me.token, first)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await page.goto(`/taker/?q=${encodeURIComponent(base)}&video=${first}`)
    const viewer = page.getByTestId('shorts-viewer')
    const current = viewer.locator('[data-current]')
    await expect(current).toHaveAttribute('data-publication', first)
    const video = page.getByTestId('video-stage-file')
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.duration > 0)).toBe(true)
    const finger = await touchSession(page)

    // ⑤b: pulled up 380 px and held: both pages follow the finger, the next one drawn whole (its keys, Sponsor, name,
    // reward and start) with its picture, no blank and no spinner; the one shown still plays.
    await finger.drag(-380, { from: 700, hold: true })
    await expect(page.getByTestId('shorts-screens')).toHaveAttribute('data-dragging', 'true')
    const next = viewer.locator(`[data-testid="shorts-screen"][data-publication="${later}"]`)
    const nextBox = (await next.boundingBox())!
    expect(Math.round(nextBox.y), 'the next page has come up with the finger').toBeLessThan(844 - 300)
    expect(Math.round(nextBox.y)).toBeGreaterThan(844 - 460)
    for (const id of ['shorts-back', 'shorts-more', 'shorts-name', 'shorts-reward', 'shorts-start']) {
      await expect(next.getByTestId(id)).toHaveCount(1)
    }
    await expect(next.getByTestId('shorts-name')).toHaveText(`${base} two`)
    await expect(next.locator('[role="progressbar"], .animate-spin')).toHaveCount(0)
    expect(await video.evaluate((element: HTMLVideoElement) => element.paused), 'the page shown plays on').toBe(false)
    await finger.lift(320)
    await expect(current).toHaveAttribute('data-publication', later)
    await expect(current).toBeInViewport({ ratio: 0.95 })
    await expect(video).toHaveAttribute('src', SECOND_VIDEO_FILE)

    // ⑤c rule 3: less than a fifth, slowly: back where it was.
    await finger.drag(120, { from: 300, steps: 20, ms: 30 })
    await expect(current).toHaveAttribute('data-publication', later)
    await expect(current).toBeInViewport({ ratio: 0.95 })
    // A quick flick, however short, turns the page (down: the one before).
    await finger.drag(80, { from: 300, steps: 2, ms: 8 })
    await expect(current).toHaveAttribute('data-publication', first)
    await expect(current).toBeInViewport({ ratio: 0.95 })

    // ⑤c rule 8: a move under 6 px is a tap: the keys hide, and stay hidden on the next page (rule 7).
    await finger.drag(4, { from: 200, steps: 2 })
    await expect(current.getByTestId('shorts-keys')).toHaveAttribute('data-hidden', 'true')
    await finger.drag(-300, { from: 650 })
    await expect(current).toHaveAttribute('data-publication', later)
    await expect(current.getByTestId('shorts-keys')).toHaveAttribute('data-hidden', 'true')
    await finger.drag(4, { from: 200, steps: 2 })
    await expect(current.getByTestId('shorts-keys')).not.toHaveAttribute('data-hidden')
    // A drag that starts on a key turns the page and does not press it. Measured once the page has slid in (300 ms) and
    // the keys have faded in: read while it is still sliding, the key's place is below where it comes to rest, and the
    // finger lands on the progress bar beneath it, which seeks instead of turning (`data-no-swipe`, as it should).
    await animationsSettled(page)
    const start = (await current.getByTestId('shorts-start').boundingBox())!
    await finger.drag(300, { from: Math.round(start.y + start.height / 2) })
    await expect(current).toHaveAttribute('data-publication', first)
    await expect(page).not.toHaveURL(/\/taker\/p\//)

    // ⑤c rule 5: the first one pulled down past a fifth goes back to the home.
    await finger.drag(300, { from: 250 })
    await expect(viewer).toHaveCount(0)
    await expect(page.getByTestId('home')).toBeVisible()
  })

  test('the tapped video is the first one: pulled down at once it is the home again, where it was (P33, as on X)', async ({ page, request }) => {
    test.setTimeout(240_000)
    await videoServer(page)
    const sponsor = await fundedSponsor(request)
    const base = unique('Tapped run ')
    // Newest first on the home: one, two, three, four.
    const ids: string[] = []
    for (const [n, name] of ['four', 'three', 'two', 'one'].entries()) {
      ids.unshift(await shortsPublication(request, sponsor, `${base} ${name}`, n % 2 ? SECOND_VIDEO_FILE : VIDEO_FILE, false))
    }
    const [one, two, three, four] = ids
    const me = await taker(request, 'Tapped')
    for (const id of ids) await untilLive(request, me.token, id)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await searchHome(page, base)
    const cards = page.getByTestId('feed-card')
    await expect(cards).toHaveCount(4)
    const third = cards.filter({ hasText: `${base} three` })
    await third.getByTestId('feed-card-picture').scrollIntoViewIfNeeded()
    const scrolled = await page.evaluate(() => window.scrollY)
    expect(scrolled, 'the home is scrolled down to the third post').toBeGreaterThan(0)

    // Tapped: the third is the first page; the two before it are not in the mode.
    await third.getByTestId('feed-card-picture').tap()
    await expect(page).toHaveURL(new RegExp(`[?&]video=${three}`))
    const viewer = page.getByTestId('shorts-viewer')
    const current = viewer.locator('[data-current]')
    await expect(current).toHaveAttribute('data-publication', three)
    await expect(viewer.getByTestId('shorts-position')).toHaveText('1 of 2')
    for (const before of [one, two]) await expect(viewer.locator(`[data-publication="${before}"]`)).toHaveCount(0)
    const finger = await touchSession(page)
    // Pulled down at once: the home, where it was.
    await finger.drag(300, { from: 250 })
    await expect(viewer).toHaveCount(0)
    await expect(third).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(scrolled, -1)
    await expect(page).not.toHaveURL(/[?&]video=/)

    // Again, and up: the one after it, never one before; back down to it, and down once more to the home.
    await third.getByTestId('feed-card-picture').tap()
    await expect(current).toHaveAttribute('data-publication', three)
    await finger.drag(-300, { from: 650 })
    await expect(current).toHaveAttribute('data-publication', four)
    await finger.drag(-300, { from: 650 })
    await expect(current).toHaveAttribute('data-publication', four)
    await finger.drag(300, { from: 250 })
    await expect(current).toHaveAttribute('data-publication', three)
    await finger.drag(300, { from: 250 })
    await expect(viewer).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(scrolled, -1)
  })
})

/**
 * What each frame of the page shows while the video mode moves on (2026-11-28, the requester: two flickers before the
 * next video shows), sampled at every animation frame: per screen, how much of it is in view and how much of its
 * poster shows; the stage's player layer, its opacity and whether its video has a frame.
 */
interface FlowFrame {
  screens: { publication: string; inView: number; poster: number }[]
  /** `covered`: how much of the poster of the screen the player is under shows over it. */
  player: { opacity: number; framed: boolean; top: number; covered: number } | null
}

async function sampleFrames(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const frames: unknown[] = []
    ;(window as unknown as { flowFrames: unknown[] }).flowFrames = frames
    const opacityOf = (element: Element | null, until: Element) => {
      let value = 1
      for (let at = element; at && at !== until.parentElement; at = at.parentElement) {
        value *= Number(getComputedStyle(at).opacity)
      }
      return value
    }
    const sample = () => {
      const height = window.innerHeight
      const screens = [...document.querySelectorAll('[data-testid="shorts-screen"]')].map((screen) => {
        const box = screen.getBoundingClientRect()
        const inView = Math.max(0, Math.min(box.bottom, height) - Math.max(box.top, 0)) / height
        const videoBox = screen.querySelector('[data-testid="shorts-video-box"]')!
        const poster = videoBox.querySelector('[data-testid="shorts-poster"]')
          ?? videoBox.querySelector('[data-testid="feed-card-placeholder"], [data-testid="video-poster"], img')
        return { publication: (screen as HTMLElement).dataset.publication!, inView,
          poster: poster ? opacityOf(poster, videoBox) : 0 }
      })
      const content = document.querySelector('[data-testid="video-stage-content"]')
      const stage = document.querySelector<HTMLElement>('[data-testid="video-stage"]')
      const video = document.querySelector<HTMLVideoElement>('[data-testid="video-stage-file"]')
      const under = document.querySelector('[data-testid="video-slot"]')?.closest('[data-testid="shorts-screen"]')
      const poster = under?.querySelector('[data-testid="shorts-poster"]')
      const player = content && stage && getComputedStyle(stage).visibility === 'visible'
        ? { opacity: opacityOf(content, stage), framed: !!video && video.readyState >= 2,
          top: stage.getBoundingClientRect().top, covered: poster ? Number(getComputedStyle(poster).opacity) : 0 }
        : null
      frames.push({ screens, player })
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
}

test('the video mode moves on to the next video without a flicker: no blank player, no poster cut in (2026-11-28)',
  async ({ page, request }) => {
  test.setTimeout(180_000)
  await videoServer(page)
  const sponsor = await fundedSponsor(request)
  const base = unique('Smooth run ')
  const later = await shortsPublication(request, sponsor, `${base} two`, SECOND_UPRIGHT_VIDEO_FILE, true)
  const first = await shortsPublication(request, sponsor, `${base} one`, UPRIGHT_VIDEO_FILE, true)
  const me = await taker(request, 'Smooth')
  await untilLive(request, me.token, later)
  await untilLive(request, me.token, first)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(2)
  const post = page.getByTestId('feed-card').filter({ hasText: `${base} one` })
  await post.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await page.getByTestId('video-open').click()
  const viewer = page.getByTestId('shorts-viewer')
  const current = viewer.locator('[data-current]')
  await expect(current).toHaveAttribute('data-publication', first)
  const video = page.getByTestId('video-stage-file')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused && element.currentTime > 0.5))
    .toBe(true)

  // A swipe up, as a finger's: the pages follow it, then settle on the next, whose video plays.
  await sampleFrames(page)
  await swipe(page, -320, { steps: 16 })
  await expect(current).toHaveAttribute('data-publication', later)
  await expect(video).toHaveAttribute('src', SECOND_UPRIGHT_VIDEO_FILE)
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused && element.currentTime > 0.5))
    .toBe(true)
  const frames = await page.evaluate(() => (window as unknown as { flowFrames: FlowFrame[] }).flowFrames)
  expect(frames.length).toBeGreaterThan(10)
  // 1. The player never shows without its video's frame: what shows until it has one is the poster.
  const blank = frames.filter((frame) => frame.player && frame.player.opacity > 0.05 && !frame.player.framed
    && frame.player.covered < 0.95)
  expect(blank.length, `frames where the player shows no picture: ${JSON.stringify(blank.slice(0, 3))}`).toBe(0)
  // 2. The page moving out does not turn to its poster abruptly while most of it is in view.
  const cut = frames.filter((frame, at) => {
    const before = frame.screens.find((screen) => screen.publication === first) && frames[at - 1]?.screens.find((screen) => screen.publication === first)
    const now = frame.screens.find((screen) => screen.publication === first)
    return !!before && !!now && now.inView > 0.5 && before.poster < 0.5 && now.poster >= 0.5
  })
  expect(cut.length, `frames where the page going out turns to its poster in view: ${JSON.stringify(cut.slice(0, 3))}`)
    .toBe(0)
})
