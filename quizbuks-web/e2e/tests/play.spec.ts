import type { APIRequestContext, Page } from '@playwright/test'
import {
  
  expect,
  expectAccessible,
  prepareQuizbuks,
  run,
  signIn,
  test,
  unique,
  setAppearance,
  takerArea,
} from './support'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { reviewerFor } from './operators'

/**
 * Answering in the app (docs/quizbuks/plans/QP-pages.md, QP2): the feed, a publication's page, one question per page
 * with the countdown, saving and continuing, submitting, the result with the reward paid or pending, and the history.
 * Until the sponsor console's pages exist (QP3), the publications are prepared through the API as a sponsor would
 * make them: an approved sponsor tops up through the Stripe stub, writes a quiz, saves a version, publishes it and an
 * administrator approves the publication. axe checks every page in both appearances.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

interface Seeded {
  publicationId: string
  name: string
  /** The sponsor's whole balance, which is also the publication's top reward. */
  reward: number
}

/**
 * A live publication of two questions (a point each; both right pass) open to every region, whose top reward is the
 * sponsor's whole balance: one taker's full marks use it up.
 */
async function seedPublication(request: APIRequestContext, timeLimitSec: number): Promise<Seeded> {
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'World capitals',
    // F-S7: in the fixed order, so that the steps below know which question comes first.
    intro: 'Two **easy** questions about capitals.', timeLimitSec, shuffleQuestions: false })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'ARTICLE', title: 'Read first',
    body: 'Paris is **the capital** of France.' })
  // F-S15: any https page is embedded as a video; one not on https stays a link that opens in a new tab.
  await run(request, sponsor.token, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: 'A tour',
    url: 'http://video.example.com/tour' })
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Capital of France?', points: 1,
    options: [{ text: 'Paris', correct: true }, { text: 'Lyon' }] })
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Capital of Japan?', points: 1,
    options: [{ text: 'Tokyo', correct: true }, { text: 'Osaka' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Capitals ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec, passScore: 2,
    tiers: [{ fromScore: 0, toScore: 1, reward: 0 }, { fromScore: 2, toScore: 2, reward: sponsor.balance }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return { publicationId, name, reward: sponsor.balance }
}

/** Opens the publication from the feed, found by its name. */
async function openFromFeed(page: Page, name: string) {
  await searchHome(page, name)
  const card = page.getByTestId('feed-card').filter({ hasText: name })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Kudos')
  await card.getByTestId('feed-card-link').click()
  await expect(page.getByTestId('detail-name')).toHaveText(name)
}

/**
 * Chooses an option of the current question by its text and waits until the answer is saved. Every question here has
 * one correct option, so it is a single choice: radio buttons (D-Q5-2).
 */
async function choose(page: Page, text: string) {
  const saved = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_SAVE/') && r.ok())
  await page.getByRole('radio', { name: text }).click()
  await saved
}

/** Q113b-2: the publication's page in two tabs (`?tab=`), the start fixed above the bottom menu and clear of the content. */
test('a publication opens as a post with its materials, has the rules and reward under the other tab, and keeps the start in view', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  const seeded = await seedPublication(request, 300)
  const me = await taker(request, 'Tabs')
  await untilLive(request, me.token, seeded.publicationId)
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await openFromFeed(page, seeded.name)
  // Q113b-2: the materials first (no tab in the address), the rules with the reward under them.
  await expect(page.getByTestId('detail-tabs')).toHaveAttribute('data-tab', 'materials')
  const start = page.getByTestId('detail-start')
  const bar = page.getByTestId('bottom-bar-home')
  for (const tab of ['rules', 'materials']) {
    await page.getByTestId(`page-tab-${tab}`).click()
    await expect(page.getByTestId('detail-tabs')).toHaveAttribute('data-tab', tab)
    await expect(page).toHaveURL(tab === 'materials' ? /\/p\/[^?]+$/ : new RegExp(`\\?tab=${tab}$`))
    // The start stays on the screen, above the bottom menu.
    await expect(start).toBeInViewport()
    const startBox = (await start.boundingBox())!
    const barBox = (await bar.boundingBox())!
    expect(startBox.y + startBox.height, `${tab}: the start is above the bottom menu`).toBeLessThanOrEqual(barBox.y + 1)
  }
  // At the end of the page the last line of the rules is above the start, not under it.
  await page.getByTestId('page-tab-rules').click()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const last = (await page.getByTestId('detail-footer').boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual((await start.boundingBox())!.y + 1)
  // Back leaves the page, not the last tab: to the search's results it was opened from (Q113a-2).
  await page.goBack()
  await expect(page.getByTestId('search-results')).toBeVisible()
})

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`a Taker answers, continues after a reload, submits and waits for a pending reward (${appearance})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 390, height: 844 })
    const seeded = await seedPublication(request, 300)
    const me = await taker(request, 'Aki')
    const other = await taker(request, 'Ben')
    await untilLive(request, me.token, seeded.publicationId)

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await openFromFeed(page, seeded.name)
    await expectAccessible(page, at('app feed'))
    // Q113b-2: the page opens on its materials (a row each): the article opens on a sheet as Markdown, a link in a
    // new tab; the tiers in Kudos are under the rules.
    await expect(page.getByTestId('detail-tabs')).toHaveAttribute('data-tab', 'materials')
    await page.getByTestId('materials').locator('[data-kind="ARTICLE"]').getByTestId('material-open').click()
    const sheet = page.getByTestId('material-sheet')
    await expect(sheet.locator('strong')).toHaveText('the capital')
    await expectAccessible(page, at('app material'))
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('material-link')).toHaveAttribute('target', '_blank')
    await page.getByTestId('page-tab-rules').click()
    await expect(page.getByTestId('detail-tiers')).toContainText(`${seeded.reward.toLocaleString('en-US')} Kudos`)
    await expect(page.getByTestId('detail-tiers')).not.toContainText('JPY')
    await expectAccessible(page, at('app publication'))

    // The start answers the questions and never which options are correct.
    const started = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_START/'))
    await page.getByTestId('detail-start').click()
    const startBody = await (await started).text()
    expect(startBody).toContain('Capital of France?')
    expect(startBody).not.toContain('"correct"')
    await expect(page).toHaveURL(/\/play\/[^/]+$/)
    const attemptUrl = page.url()
    await expect(page.getByTestId('play-progress')).toContainText('Question 1 of 2 ·')
    await expect(page.getByTestId('play-timer')).toHaveText(/^[45]:\d\d$/)
    await choose(page, 'Paris')
    await expectAccessible(page, at('app play'))

    // A reload continues at the same question with the answer saved.
    await page.reload()
    await expect(page.getByTestId('play-progress')).toContainText('Question 1 of 2 ·')
    await expect(page.getByRole('radio', { name: 'Paris' })).toBeChecked()
    const moved = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_SAVE/') && r.ok())
    await page.getByTestId('play-next').click()
    await moved
    await expect(page.getByTestId('play-question')).toContainText('Capital of Japan?')
    await expect(page.getByTestId('play-question')).toBeFocused()
    await choose(page, 'Tokyo')
    await page.reload()
    await expect(page.getByTestId('play-progress')).toContainText('Question 2 of 2 ·')
    await expect(page.getByRole('radio', { name: 'Tokyo' })).toBeChecked()

    // Meanwhile another taker earns the whole budget: this taker's reward cannot be paid yet.
    const theirs = await run(request, other.token, 'QB_ATTEMPT_START', { publicationId: seeded.publicationId })
    const questions = theirs.questions as { no: number; options: { no: number; text: string }[] }[]
    const right = (q: { options: { no: number; text: string }[] }) =>
      q.options.filter((o) => o.text === 'Paris' || o.text === 'Tokyo').map((o) => o.no)
    const paid = await run(request, other.token, 'QB_ATTEMPT_SUBMIT', { attemptId: theirs.attemptId,
      publicationId: seeded.publicationId, answers: questions.map((q) => ({ questionNo: q.no, selected: right(q) })) })
    expect(paid.rewardStatus).toBe('PAID')

    await page.getByTestId('play-submit').click()
    const dialog = page.getByTestId('play-confirm')
    await expect(dialog).toContainText('Submit your answers?')
    await expectAccessible(page, at('app submit confirmation'))
    await dialog.getByRole('button', { name: 'Submit answers' }).click()
    await expect(page).toHaveURL(/\/result\/[^/]+$/)
    // Q121c (board ③): the score with right answers and the pass mark; the questions are on the review page.
    await expect(page.getByTestId('result-score')).toHaveText('2 / 2 points · passed')
    await expect(page.getByTestId('result-score')).toHaveAttribute('data-passed', 'true')
    await expect(page.getByTestId('result-score-line')).toContainText('2 right')
    await expect(page.getByTestId('result-reward')).toHaveAttribute('data-status', 'PENDING')
    await expect(page.getByTestId('result-reward')).toContainText(`${seeded.reward.toLocaleString('en-US')} Kudos`)
    await expect(page.getByTestId('result-question')).toHaveCount(0)
    await expect(page.getByTestId('result-feed')).toHaveText('More quizzes')
    await expectAccessible(page, at('app result'))
    // Q120c ③c: the answers explained, a page of their own, and back to the result.
    await page.getByTestId('result-review').click()
    await expect(page).toHaveURL(/\/result\/[^/]+\/review$/)
    await expect(page.getByTestId('review-score')).toHaveText('2 / 2 points · Passed')
    await expect(page.getByTestId('review-question')).toHaveCount(2)
    // Q65: both answers right: each shown once, marked as the taker's and right.
    await expect(page.getByTestId('review-question').first()).toContainText('Paris')
    await expect(page.getByTestId('review-tab-wrong')).toHaveCount(0)
    await expectAccessible(page, at('app answers explained'))
    await page.getByTestId('review-to-result').click()
    await expect(page).toHaveURL(/\/result\/[^/]+$/)

    // The attempt is over: its play page leads to the result, and the publication offers no second try.
    await page.goto(attemptUrl)
    await expect(page).toHaveURL(/\/result\/[^/]+$/)
    await takerArea(page, 'history').click()
    const row = page.getByTestId('history-row').filter({ hasText: seeded.name })
    await expect(row).toHaveAttribute('data-category', 'PASSED')
    await expect(row.getByTestId('history-state')).toContainText('to be paid')
    await expectAccessible(page, at('app history'))
    // Q20: the result read later shows the score, and its review the answers, from the server (this tab kept nothing).
    await page.evaluate(() => window.sessionStorage.clear())
    await row.locator('a[href^="/taker/result/"]').first().click()
    await expect(page).toHaveURL(/\/result\/[^/]+$/)
    await expect(page.getByTestId('result-score')).toHaveText('2 / 2 points · passed')
    await page.getByTestId('result-review').click()
    await expect(page.getByTestId('review-question')).toHaveCount(2)
    await expect(page.getByTestId('review-question').first()).toContainText('Paris')
    await page.goto(`/taker/p/${seeded.publicationId}`)
    await expect(page.getByTestId('detail-answered')).toBeVisible()
    await expect(page.getByTestId('detail-start')).toHaveCount(0)
  })
}

test('the time runs out: the answers are submitted by themselves, after continuing from the history', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  // The shortest time limit a publication may have.
  const seeded = await seedPublication(request, 30)
  const me = await taker(request, 'Chie')
  await untilLive(request, me.token, seeded.publicationId)

  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await openFromFeed(page, seeded.name)
  await page.getByTestId('detail-start').click()
  await expect(page.getByTestId('play-progress')).toContainText('Question 1 of 2 ·')
  await choose(page, 'Lyon')

  // The history continues it at the question and answer saved.
  await page.goto('/taker/history')
  const row = page.getByTestId('history-row').filter({ hasText: seeded.name })
  await expect(row).toHaveAttribute('data-category', 'IN_PROGRESS')
  await row.getByTestId('history-line').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
  await expect(page.getByRole('radio', { name: 'Lyon' })).toBeChecked()

  // Nothing else is done: at 0:00 the page submits what was saved and says the time ran out.
  await expect(page).toHaveURL(/\/result\/[^/]+$/, { timeout: 45_000 })
  await expect(page.getByTestId('result-automatic')).toBeVisible()
  await expect(page.getByTestId('result-score')).toHaveText('0 / 2 points · not passed')
  // Q121c (board ③b): not passed, no reward and nothing lit.
  await expect(page.getByTestId('result-none')).toBeVisible()
  await expect(page.getByTestId('result-reward')).toHaveCount(0)
  await expectAccessible(page, 'app result after the time ran out')
})
