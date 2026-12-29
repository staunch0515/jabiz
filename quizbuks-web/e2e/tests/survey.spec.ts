import type { APIRequestContext } from '@playwright/test'
import {
  expect,
  expectAccessible,
  openArea,
  prepareQuizbuks,
  run,
  setAppearance,
  signIn,
  test,
  unique,
} from './support'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { reviewerFor } from './operators'

/**
 * Surveys (docs/quizbuks/plans/Q12-survey.md): a sponsor makes one in the console (a quiz of the kind "survey"), its
 * questions and publication are prepared through the API as the console sends them (single and multiple choice, one
 * reward for a complete response), and a taker answers it in the app: radio buttons for the single choice, no
 * submitting before every question is answered, and a result without a score or right and wrong. axe checks the pages
 * in both appearances.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A live survey of two questions whose reward is the sponsor's whole balance. */
async function seedSurvey(request: APIRequestContext, token: string, quizId: string, reward: number) {
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: 'How often do you drink tea?', selection: 'SINGLE',
    options: [{ text: 'Daily' }, { text: 'Weekly' }] })
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which teas do you like?', selection: 'MULTIPLE',
    options: [{ text: 'Green' }, { text: 'Black' }, { text: 'Herbal' }] })
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  expect(version.fullScore).toBe(2)
  const name = unique('Tea survey ')
  const now = Date.now()
  const saved = await run(request, token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 2,
    tiers: [{ fromScore: 0, toScore: 1, reward: 0 }, { fromScore: 2, toScore: 2, reward }],
  })
  expect(saved.problems).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return { publicationId, name }
}

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`a Sponsor makes a survey and a Learner completes it for the reward (${appearance})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    const sponsor = await fundedSponsor(request)
    const title = unique('Tea habits ')
    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page).toHaveURL(/\/sponsor\/home$/)
    await openArea(page, 'quizzes')
    // S8e: with no quiz yet the head has no 新建; the empty card's button starts one.
    await page.getByTestId('new-quiz').or(page.getByTestId('quizzes-empty-new')).click()
    await page.getByTestId('new-quiz-title').fill(title)
    await page.getByTestId('new-quiz-kind-SURVEY').click()
    await expectAccessible(page, at('sponsor new survey'))
    await page.getByTestId('new-quiz-create').click()
    await expect(page).toHaveURL(/\/sponsor\/quizzes\/[0-9a-f-]{36}$/)
    const quizId = page.url().split('/').pop()!
    await expect(page.getByTestId('editor-survey')).toBeVisible()
    // S-2 (board S9): the editor opens on the questions.
    await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
    // QB3: a survey's question on the bank page: single or multiple choice, no points and no right answers.
    await page.getByTestId('bank-manage').click()
    await page.getByTestId('bank-add').click()
    const panel = page.getByTestId('bank-panel')
    await expect(panel.getByTestId('bank-panel-type')).toBeVisible()
    await expect(panel.getByTestId('bank-panel-points')).toHaveCount(0)
    await expect(panel.getByTestId('bank-panel-explanation')).toHaveCount(0)
    for (const circle of await panel.getByTestId('bank-panel-correct').all()) await expect(circle).toBeDisabled()
    await expectAccessible(page, at('sponsor survey question'))
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)

    const seeded = await seedSurvey(request, sponsor.token, quizId, sponsor.balance)
    const me = await taker(request, 'Cho')
    await untilLive(request, me.token, seeded.publicationId)

    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    await searchHome(page, seeded.name)
    const card = page.getByTestId('feed-card').filter({ hasText: seeded.name })
    // Q113b-1: a survey says so in the post's reward, "Earn 50 Kudos" (2026-11-29: shorter than "50 Kudos for
    // answering"), and "Survey" to screen readers.
    await expect(card.getByTestId('feed-card-survey')).toHaveText('Survey')
    await expect(card.getByTestId('feed-card-reward')).toContainText('Earn ')
    await card.getByTestId('feed-card-link').click()
    // Q121b (board ②): one page without tabs; a survey has no score bands, only how its reward is collected.
    await expect(page.getByTestId('detail-tabs')).toHaveCount(0)
    await expect(page.getByTestId('detail-survey')).toBeVisible()
    await expect(page.getByTestId('detail-tier')).toHaveCount(0)
    await expect(page.getByTestId('detail-how')).toBeVisible()
    await expectAccessible(page, at('app survey'))

    await page.getByTestId('detail-start').click()
    await expect(page).toHaveURL(/\/play\/[^/]+$/)
    await expect(page.getByTestId('play-question')).toContainText('How often do you drink tea?')
    await page.getByRole('radio', { name: 'Weekly' }).click()
    await expect(page.getByRole('radio', { name: 'Weekly' })).toBeChecked()
    await expectAccessible(page, at('app survey single choice'))
    await page.getByTestId('play-next').click()
    // The last question: nothing chosen yet, so submitting waits.
    await expect(page.getByTestId('play-submit')).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('play-incomplete')).toBeVisible()
    await page.getByRole('checkbox', { name: 'Green' }).click()
    await page.getByRole('checkbox', { name: 'Herbal' }).click()
    await expect(page.getByTestId('play-submit')).not.toHaveAttribute('aria-disabled')
    await page.getByTestId('play-submit').click()
    await page.getByTestId('play-confirm').getByRole('button', { name: 'Submit answers' }).click()

    await expect(page).toHaveURL(/\/result\/[^/]+$/)
    await expect(page.getByTestId('result-survey')).toHaveAttribute('data-complete', 'true')
    await expect(page.getByTestId('result-score')).toHaveCount(0)
    await expect(page.getByTestId('result-reward')).toHaveAttribute('data-status', 'PAID')
    await expect(page.getByTestId('result-reward')).toContainText(`${sponsor.balance.toLocaleString('en-US')} Kudos`)
    await expect(page.getByTestId('result-question')).toHaveCount(2)
    await expect(page.getByTestId('result-question').first()).toContainText('Weekly')
    await expectAccessible(page, at('app survey result'))
  })
}
