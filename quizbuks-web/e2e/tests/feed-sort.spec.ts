import { mkdirSync } from 'node:fs'
import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { completeQuiz, query } from './content'
import { expectSamePage } from './layout'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { decideReview } from './publishing'
import { VIDEO_FILE, videoServer } from './video-server'

/*
 * Q127 package H (boards ①s, ①s2 of canvas v305; docs/quizbuks/plans/impl/Q127.md §7.3): the scholar chooses the
 * order of the home in the filters, against the running system. The server sorts (the highest reward until they
 * choose, a video after what has a reward); the choice is the account's: a reload and another sign-in read the same
 * order from their first paint. `SORT_SHOTS=<directory>` saves the boards as the real pages draw them, in the three
 * languages.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const SHOTS = process.env.SORT_SHOTS
const LANGUAGES = ['zh', 'ja', 'en'] as const
/** ①s: the label, the four rows and the button, as FeedSort / FeedSortJa / FeedSortEn draw them. */
const TEXTS = {
  zh: { title: '筛选', sort: '排序', rows: ['奖励最高', '最新', '快结束', '合格的人最多'], apply: '显示结果', clear: '清除' },
  ja: { title: '絞り込み', sort: '並べ替え', rows: ['報酬の高い順', '新しい順', '締め切りが近い順', '合格人数の多い順'],
    apply: '結果を表示', clear: 'クリア' },
  en: { title: 'Filters', sort: 'Sort', rows: ['Highest reward', 'Newest', 'Ending soon', 'Most passed'],
    apply: 'Show results', clear: 'Clear' },
} as const
const SORTS = ['REWARD', 'NEWEST', 'ENDING', 'PASSED'] as const

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await animationsSettled(page)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** A live quiz publication: its highest reward, and when it started and ends. */
async function quizPublication(request: APIRequestContext, sponsor: { token: string }, name: string, reward: number,
  startedAgoMs: number, endsInMs: number) {
  const quiz = await completeQuiz(request, sponsor.token, { title: name })
  const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - startedAgoMs).toISOString(), endAt: new Date(now + endsInMs).toISOString(),
    passScore: 1, budgetCap: reward * 2, maxWinners: 2,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 2, reward }] })
  const publicationId = saved.publicationId as string
  await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  await decideReview(request, sponsor.token, publicationId, 'APPROVE')
  return publicationId
}

/** A live video publication, titled in the three languages. */
async function videoPublication(request: APIRequestContext, sponsor: { token: string }, title: string) {
  const asset = await run(request, sponsor.token, 'QB_ASSET_SAVE', { kind: 'VIDEO_LINK', name: `${title} clip`,
    language: 'en', url: VIDEO_FILE, durationSec: 3 })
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

/** The home's cards, in the order drawn. */
function drawn(page: Page) {
  return page.getByTestId('feed-card').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-publication')))
}

/** Opens the filters, chooses the order and applies it. */
async function choose(page: Page, sort: typeof SORTS[number]) {
  await page.getByTestId('feed-filters-open').click()
  await page.getByTestId(`feed-sort-${sort}`).click()
  await expect(page.getByTestId(`feed-sort-${sort}`)).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('feed-filters-apply').click()
  await expect(page.getByTestId('feed-filters')).toHaveCount(0)
}

test('the scholar chooses the order of the home; the account remembers it (①s, ①s2)', async ({ page, request, browser }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request)
  const base = unique('Sort ')
  const minute = 60_000
  const day = 86_400_000
  // The highest reward, the older quiz; the smaller reward, the newer quiz and the first to end; two videos, the newest.
  const rich = await quizPublication(request, sponsor, `${base}rich`, 50, 30 * minute, 7 * day)
  const soon = await quizPublication(request, sponsor, `${base}soon`, 20, 10 * minute, day)
  const me = await taker(request, 'Sora')
  await untilLive(request, me.token, rich)
  await untilLive(request, me.token, soon)
  const clipOne = await videoPublication(request, sponsor, `${base}clip one`)
  const clipTwo = await videoPublication(request, sponsor, `${base}clip two`)
  const feedOf = async (sorts: { field: string; asc: boolean }[]) => {
    const response = await request.post('/api/queries/qb.app.feed', { headers: { Authorization: `Bearer ${me.token}` },
      data: { params: { at: new Date().toISOString(), country: 'JP', q: base }, sorts, limit: 20 } })
    expect(response.ok(), await response.text()).toBe(true)
    return ((await response.json()).items as { publicationId: string }[]).map((item) => item.publicationId)
  }
  await expect.poll(async () => (await feedOf([{ field: 'startAt', asc: false }])).length,
    { message: 'the four are live', timeout: 60_000 }).toBe(4)

  await videoServer(page)
  await page.setViewportSize({ width: 390, height: 844 })
  let saves = 0
  page.on('request', (sent) => {
    if (sent.url().includes('/api/processes/QB_SETTINGS_SAVE')) saves += 1
  })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  // One who never chose: the highest reward first, the videos (no reward) after, the newer video first.
  await searchHome(page, base)
  await expect(page.getByTestId('feed-card')).toHaveCount(4)
  expect(await drawn(page)).toEqual([rich, soon, clipTwo, clipOne])
  // The default order is no filter: the button has no dot.
  await expect(page.getByTestId('feed-filters-dot')).toHaveCount(0)

  // ①s: the filters: four rows, the first chosen. Choosing another moves nothing in the sheet and nothing behind it.
  await page.getByTestId('feed-filters-open').click()
  const rows = page.getByTestId('feed-sort').getByRole('radio')
  await expect(rows).toHaveCount(4)
  expect(await rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-testid'))))
    .toEqual(SORTS.map((sort) => `feed-sort-${sort}`))
  await expect(page.getByTestId('feed-sort-REWARD')).toHaveAttribute('aria-checked', 'true')
  const sheetOf = () => page.getByTestId('feed-filters').evaluate((form) => {
    const places = [...form.querySelectorAll('[role="radio"], [data-testid^="feed-filter"], button[type="submit"]')]
    return places.map((place) => {
      const box = place.getBoundingClientRect()
      return [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)].join(',')
    })
  })
  await animationsSettled(page)
  const before = await sheetOf()
  for (const sort of ['NEWEST', 'ENDING', 'PASSED', 'REWARD', 'NEWEST'] as const) {
    await page.getByTestId(`feed-sort-${sort}`).click()
    await expect(page.getByTestId(`feed-sort-${sort}`)).toHaveAttribute('aria-checked', 'true')
    expect(await sheetOf(), `choosing ${sort} moves nothing in the sheet`).toEqual(before)
  }
  expect(await drawn(page), 'nothing is sorted before "Show results"').toEqual([rich, soon, clipTwo, clipOne])
  expect(saves).toBe(0)
  await expectAccessible(page, 'the filters with the order')

  // ①s2: the newest first, quizzes and videos together; the page around the list stays where it is.
  await expectSamePage(page, 'the order applied', async () => {
    await page.getByTestId('feed-filters-apply').click()
    await expect(page.getByTestId('feed-filters')).toHaveCount(0)
    await expect.poll(() => drawn(page)).toEqual([clipTwo, clipOne, soon, rich])
  }, { changing: ['[data-testid="feed-list"]'], ignore: ['[data-testid="video-stage"]'] })
  await expect.poll(() => saves, { message: 'the choice is saved to the account' }).toBe(1)
  // ①s2: an order is no filter: still no dot.
  await expect(page.getByTestId('feed-filters-dot')).toHaveCount(0)

  // The other two.
  await choose(page, 'ENDING')
  // The videos end last (a video with no end date is open for long), the one published first before the other.
  await expect.poll(() => drawn(page)).toEqual([soon, rich, clipOne, clipTwo])
  await choose(page, 'PASSED')
  // Nobody passed any: the quizzes by their start, the videos after.
  await expect.poll(() => drawn(page)).toEqual([soon, rich, clipTwo, clipOne])
  await choose(page, 'NEWEST')
  await expect.poll(() => drawn(page)).toEqual([clipTwo, clipOne, soon, rich])
  await expect.poll(() => saves).toBe(4)

  // The video mode opens on the video tapped (the second in this order), not on the list's first.
  await page.getByTestId('feed-card').nth(1).getByTestId('feed-card-picture').or(
    page.getByTestId('feed-card').nth(1).getByTestId('feed-card-playing')).first().click()
  const viewer = page.getByTestId('shorts-viewer')
  await expect(viewer).toBeVisible()
  await expect(viewer.getByTestId('shorts-screen').first()).toHaveAttribute('data-publication', clipOne)
  await viewer.getByTestId('shorts-back').first().click()
  await expect(viewer).toHaveCount(0)

  // Remembered: a reload reads the same order from its first paint (never the default and then the choice).
  const orders: string[][] = []
  const watch = async () => {
    const now = await drawn(page)
    if (now.length === 4 && now.every((id) => id)) orders.push(now as string[])
  }
  await page.reload()
  await expect(page.getByTestId('feed-card')).toHaveCount(4)
  await watch()
  await page.waitForTimeout(1500)
  await watch()
  expect(orders, 'the order after a reload').toEqual([[clipTwo, clipOne, soon, rich], [clipTwo, clipOne, soon, rich]])

  // Another sign-in (a new browser): the account's order, and the sheet says which.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  await videoServer(other)
  await signIn(other, '/taker/', me.email)
  await searchHome(other, base)
  await expect(other.getByTestId('feed-card')).toHaveCount(4)
  expect(await drawn(other)).toEqual([clipTwo, clipOne, soon, rich])
  await other.getByTestId('feed-filters-open').click()
  await expect(other.getByTestId('feed-sort-NEWEST')).toHaveAttribute('aria-checked', 'true')
  await context.close()

  // The three languages: the sheet's words as the boards write them, each row on one line within the sheet, and every
  // row at the same place from language to language.
  const locale = async (language: string) => {
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${me.token}` },
      data: { locale: language } })
    expect(saved.ok(), await saved.text()).toBe(true)
  }
  const places: string[] = []
  for (const language of LANGUAGES) {
    await locale(language)
    await searchHome(page, base)
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    // The quizzes here are written in English only: the other languages' homes list the videos (the language rule).
    await expect(page.getByTestId('feed-card')).toHaveCount(language === 'en' ? 4 : 2)
    expect(await drawn(page)).toEqual(language === 'en' ? [clipTwo, clipOne, soon, rich] : [clipTwo, clipOne])
    await shot(page, `${language}-1s2-newest`)
    await page.getByTestId('feed-filters-open').click()
    const group = page.getByRole('radiogroup', { name: TEXTS[language].sort })
    await expect(group.getByRole('radio')).toHaveCount(4)
    for (const [i, name] of TEXTS[language].rows.entries()) {
      await expect(group.getByRole('radio').nth(i)).toHaveAccessibleName(name)
    }
    await expect(page.getByTestId('feed-filters-apply')).toHaveText(TEXTS[language].apply)
    await expect(page.getByTestId('feed-filters-clear')).toHaveText(TEXTS[language].clear)
    await animationsSettled(page)
    const boxes = await group.getByRole('radio').evaluateAll((all) => all.map((row) => {
      const box = row.getBoundingClientRect()
      const label = row.lastElementChild!.getBoundingClientRect()
      return { left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width),
        height: Math.round(box.height), inside: label.right <= box.right + 1, cut: row.scrollWidth > row.clientWidth + 1 }
    }))
    expect(boxes.every((box) => box.height === 52 && box.inside && !box.cut), `${language}: ${JSON.stringify(boxes)}`).toBe(true)
    places.push(JSON.stringify(boxes.map((box) => [box.left, box.top, box.width, box.height])))
    await expectAccessible(page, `the filters with the order (${language})`)
    await shot(page, `${language}-1s-sort`)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('feed-filters')).toHaveCount(0)
  }
  expect(new Set(places).size, places.join('\n')).toBe(1)

  // The wider windows: applying another order moves nothing but the list.
  await locale('en')
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await searchHome(page, base)
    await expect(page.getByTestId('feed-card')).toHaveCount(4)
    await page.getByTestId('feed-filters-open').click()
    await page.getByTestId('feed-sort-ENDING').click()
    await expectSamePage(page, `the order applied at ${width}`, async () => {
      await page.getByTestId('feed-filters-apply').click()
      await expect(page.getByTestId('feed-filters')).toHaveCount(0)
      await expect.poll(() => drawn(page)).toEqual([soon, rich, clipOne, clipTwo])
    }, { changing: ['[data-testid="feed-list"]'], ignore: ['[data-testid="video-stage"]'] })
    await choose(page, 'NEWEST')
    await expect.poll(() => drawn(page)).toEqual([clipTwo, clipOne, soon, rich])
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // ①s as the board draws it: the default order, its row chosen, in each language; then the home in that order.
  await locale('en')
  await searchHome(page, base)
  await choose(page, 'REWARD')
  await expect.poll(() => drawn(page)).toEqual([rich, soon, clipTwo, clipOne])
  await shot(page, 'en-1s-home-reward')
  for (const language of LANGUAGES) {
    await locale(language)
    await searchHome(page, base)
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    await page.getByTestId('feed-filters-open').click()
    await expect(page.getByTestId('feed-sort-REWARD')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('feed-sort-REWARD')).toHaveAccessibleName(TEXTS[language].rows[0])
    await shot(page, `${language}-1s-sort-default`)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('feed-filters')).toHaveCount(0)
  }
  await locale('en')
})
