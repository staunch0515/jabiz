import type { APIRequestContext } from '@playwright/test'
import { PNG, POLICY, query, sponsor, upload } from './content'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * S-2 (board S9): the quiz editor as a real Sponsor lands on it, with no `?section=` and no mocked data. A quiz of ten
 * questions in Chinese with English beside it (one English text still missing), made through the processes the
 * editor calls, opened at /sponsor/quizzes/<id>: the questions open as rows, the language switch at the top, the
 * start page on a phone with the introduction rendered from its Markdown, a question opened in place with the ones
 * after it folded, and the heading without a line under each field, closed by "收起" which saves it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const STEMS = ['西双版纳的古茶树多生长在海拔多少的山上？', '台地茶和古树茶的主要区别是什么？', '台地茶和古树茶的根系差在哪里？',
  '遮阴树能为茶园带来哪些好处？', '「一芽两叶」指的是什么？', '古树茶为什么产量低？', '遮阴树为什么能让古茶树更健康？',
  '西双版纳的雨季是哪几个月？', '生物多样性对茶的滋味有什么影响？', '茶农为什么不砍遮阴树？']

/** The board's quiz: ten questions of four options, eight with an explanation; English with question 7 untranslated. */
async function leafQuiz(request: APIRequestContext, token: string) {
  const cover = await upload(request, token, POLICY.image, 'cover.png', 'image/png', PNG)
  const title = unique('一片叶子背后的山 ')
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title, intro: '十道题，带你认识**云岭**的古树茶。<b>raw</b>',
    cover, timeLimitSec: 300, language: 'zh', shuffleQuestions: false })
  const quizId = quiz.quizId as string
  for (const [index, stem] of STEMS.entries()) {
    await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem, image: null, points: 5,
      ...(index === 2 || index === 5 ? {} : { explanation: `第 ${index + 1} 题的解析。` }),
      options: ['A', 'B', 'C', 'D'].map((letter, i) => ({ text: `选项 ${letter}`, image: null, correct: i === 1 })) })
  }
  await run(request, token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['en'] })
  const rows = await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'en' })
  const entries: { key: string; text: string }[] = [{ key: 'quiz.title', text: `${title} (English)` },
    { key: 'quiz.intro', text: 'Ten questions on **Yunling** tea.' }]
  for (const row of rows) {
    const no = Number(row.questionNo)
    if (no !== 7) entries.push({ key: `question:${String(row.questionId)}.stem`, text: `Question ${no}?` })
    if (row.explanation) entries.push({ key: `question:${String(row.questionId)}.explanation`, text: `Why ${no}.` })
    const options = (typeof row.options === 'string' ? JSON.parse(row.options) : row.options) as { optionId: string }[]
    options.forEach((option, i) => entries.push({ key: `option:${option.optionId}.text`, text: `Option ${i + 1}` }))
  }
  await run(request, token, 'QB_TRANSLATION_SAVE', { quizId, language: 'en', entries })
  return { quizId, title }
}

test('a real quiz of ten questions in two languages opens as board S9 draws it (S-2)', async ({ page, request }) => {
  const { email, token } = await sponsor(request, 'Saki')
  const { quizId, title } = await leafQuiz(request, token)
  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/quizzes/${quizId}`)

  // The questions open as their summary (QB1, the rows on the bank page); the state is a tag; the language switch at
  // the top.
  await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
  await expect(page.getByTestId('questions-summary')).toHaveText(/^10 questions/)
  await expect(page.getByTestId('editor-state')).toHaveAttribute('data-slot', 'badge')
  const switcher = page.getByTestId('editor-language')
  await expect(switcher.getByTestId('editor-language-zh')).toHaveText('中文 · main')
  await expect(switcher.getByTestId('editor-language-en')).toHaveText(/^English · \d+ to do/)

  // What Takers see: the start page on a phone, the introduction's Markdown rendered and its raw HTML dropped.
  const phone = page.getByTestId('editor-taker-sees')
  await expect(phone.getByTestId('taker-sees-title')).toHaveText(title)
  await expect(phone.getByTestId('taker-sees-intro').locator('strong')).toHaveText('云岭')
  await expect(phone.getByTestId('taker-sees-intro')).not.toContainText('**')
  await expect(phone.getByTestId('taker-sees-intro').locator('b')).toHaveCount(0)
  await expectAccessible(page, 'S9 real quiz, landing')

  // Question 7 opened in the bank page's panel (QB2–QB3), one row each.
  await page.getByTestId('bank-manage').click()
  await expect(page.getByTestId('bank-row-10')).toBeVisible()
  await expect(page.getByTestId('bank-row-7')).toContainText('遮阴树为什么能让古茶树更健康？')
  await page.getByTestId('bank-row-7').getByTestId('bank-row-stem').click()
  await expect(page.getByTestId('bank-panel').getByRole('heading', { level: 2 })).toHaveText('Question 7')
  await expect(page.getByTestId('bank-panel-stem')).toHaveValue('遮阴树为什么能让古茶树更健康？')
  await page.getByTestId('bank-panel-close').click()
  await page.getByTestId('bank-back').click()

  // The heading: no line under each field, the languages one row, "Close" saves it when changed.
  await page.getByTestId('tab-quiz').click()
  const heading = page.getByTestId('editor-section-quiz')
  await expect(heading.getByTestId('heading-title')).toHaveValue(title)
  await expect(heading.locator('[data-testid^="shown-at-"]')).toHaveCount(0)
  await expect(heading.getByTestId('heading-languages').getByTestId('translation-language-en')).toBeChecked()
  // The bin beside a language says what it removes.
  await expect(heading.getByTestId('heading-languages').getByTestId('translation-language-remove-en'))
    .toHaveAccessibleName('Remove English')
  await heading.getByTestId('heading-time-limit').fill('240')
  await heading.getByTestId('heading-save').click()
  await expect(heading).toHaveAttribute('data-open', 'false')
  await expect(page.getByTestId('summary-quiz')).toContainText('4')

  // English: the question still missing is what the next version lacks.
  await expect(page.getByTestId('editor-before-version')).toContainText('question 7')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('tab-questions').click()
  await expect(page.getByTestId('questions-summary')).toHaveText(/^10 questions/)
  await expectAccessible(page, 'S9 real quiz, 390')
})

test('the Sponsor translates the one English text left and saves a version with English (S9t)', async ({ page,
  request }) => {
  const { email, token } = await sponsor(request, 'Saki')
  const { quizId } = await leafQuiz(request, token)
  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/quizzes/${quizId}`)

  // English: only what is translated, only what needs doing - question 7's text.
  await expect(page.getByTestId('editor-language-en')).toHaveText('English · 1 to do')
  await page.getByTestId('editor-language-en').click()
  await expect(page.getByTestId('editor-outline').getByRole('link')).toHaveCount(3)
  await expect(page.getByTestId('translate-line')).toHaveText(/^English: \d+ texts, \d+ translated · not yet 1 · original changed 0$/)
  await expect(page.getByTestId('translate-filter-pending')).toHaveText('To do 1')
  await expect(page.getByTestId('translate-filter-pending')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('translate-left-out')).toContainText('English still lacks 1')
  const question = page.getByTestId('translate-question')
  await expect(question).toHaveCount(1)
  await expect(question).toHaveAttribute('data-no', '7')
  const stem = question.getByTestId('translation-text').first()
  await expect(stem).toHaveAttribute('data-state', 'missing')
  await expect(stem.getByTestId('translation-source')).toHaveText('遮阴树为什么能让古茶树更健康？')
  await expect(page.getByTestId('editor-question-phone').getByTestId('phone-stem')).toHaveText('Not translated yet')
  await expectAccessible(page, 'S9t English, to do')

  // Translated and left: saved to the draft, and English lacks nothing.
  await stem.getByTestId('translation-input').fill('Why are shade trees good for old tea trees?')
  await expect(page.getByTestId('editor-question-phone').getByTestId('phone-stem'))
    .toHaveText('Why are shade trees good for old tea trees?')
  await stem.getByTestId('translation-input').press('Tab')
  await expect(stem).toHaveAttribute('data-state', 'done')
  await expect(question.getByTestId('translate-question-state')).toHaveText('Done')
  await expect(page.getByTestId('editor-language-en')).toHaveText('English')
  await expect(page.getByTestId('translate-line')).toContainText('not yet 0 · original changed 0')
  await expect(page.getByTestId('translate-left-out')).toHaveCount(0)
  const [row] = (await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'en' }))
    .filter((r) => Number(r.questionNo) === 7)
  expect(row.stemText).toBe('Why are shade trees good for old tea trees?')
  expect(row.stemState).toBe('done')

  // The version takes English: no language is left out.
  await page.getByTestId('save-version').click()
  await expect(page.getByTestId('version-saved')).toBeVisible()
  await expect(page.getByTestId('version-incomplete')).toHaveCount(0)
  const versions = await query(request, token, 'qb.sponsor.quiz-versions', { quizId })
  expect(versions).toHaveLength(1)
  expect(String(versions[0].languages)).toContain('en')
})
