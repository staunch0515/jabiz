import type { APIRequestContext } from '@playwright/test'
import { aiCredit, aiOpened, aiReady } from './ai'
import { query } from './content'
import { approvedSponsor } from './publishing'
import { expect, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * Staging 12-12: a Sponsor asking the AI to translate a publication's texts into Japanese got a blank page (the
 * dialog read the quiz editor's context, which the publication page has none of). The draft of a quiz in Chinese
 * with Japanese beside it: the Japanese texts, 「AI 翻译」, the request sent, and the page still there.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
  await aiReady(request)
})

/** A quiz of one question in Chinese, translated in full into Japanese, with a saved version; returns its version. */
async function zhJaVersion(request: APIRequestContext, token: string): Promise<string> {
  const title = unique('茶的问答 ')
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title, intro: '一道题。', timeLimitSec: 300, language: 'zh' })
  const quizId = quiz.quizId as string
  await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: '哪一种是茶？', points: 1, options: [
    { text: '普洱', correct: true }, { text: '咖啡', correct: false }] })
  await run(request, token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['ja'] })
  const entries: { key: string; text: string }[] = [{ key: 'quiz.title', text: `${title}（日本語）` },
    { key: 'quiz.intro', text: '一問です。' }]
  for (const row of await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'ja' })) {
    entries.push({ key: `question:${String(row.questionId)}.stem`, text: 'お茶はどれ？' })
    const options = (typeof row.options === 'string' ? JSON.parse(row.options) : row.options) as { optionId: string }[]
    options.forEach((option, i) => entries.push({ key: `option:${option.optionId}.text`, text: `選択肢 ${i + 1}` }))
  }
  await run(request, token, 'QB_TRANSLATION_SAVE', { quizId, language: 'ja', entries })
  await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  return (await query(request, token, 'qb.sponsor.quiz-versions', { quizId }))[0].versionId as string
}

test('the AI translation of a publication\'s texts into Japanese keeps the page (staging 12-12)', async ({ page, request }) => {
  const sponsor = await approvedSponsor(request, 'Mio')
  await aiCredit(request, sponsor.token)
  await aiOpened(request, sponsor.token)
  const versionId = await zhJaVersion(request, sponsor.token)
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name: '茶的一周',
    regions: ['GLOBAL'], startAt: new Date(now + 86_400_000).toISOString(),
    endAt: new Date(now + 8 * 86_400_000).toISOString(), passScore: 1, budgetCap: 500, maxWinners: 5,
    languages: ['zh', 'ja'], tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 20 }] })
  const publicationId = saved.publicationId as string

  await signIn(page, '/sponsor/', sponsor.email)
  await page.goto(`/sponsor/publications/${publicationId}?section=name`)
  await page.getByTestId('editor-language-ja').click()
  const texts = page.getByTestId('publication-texts-ja')
  await texts.getByTestId('publication-ai-translate-ja').click()
  const dialog = page.getByTestId('ai-translate-dialog')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('publication-wizard')).toBeVisible()
  // A new Sponsor's first AI request: the notice to agree to.
  await dialog.getByTestId('ai-notice-agree').click()
  await dialog.getByTestId('ai-translate-submit').click()
  await expect(dialog).toBeHidden()
  // The job runs or is done; either way the page is there, with no part of it failed.
  await expect(texts.getByTestId('publication-ai-running-ja').or(texts.getByTestId('publication-ai-suggestion').first()))
    .toBeVisible()
  await expect(page.getByTestId('publication-wizard')).toBeVisible()
  await expect(page.getByTestId('page-failed')).toHaveCount(0)
})
