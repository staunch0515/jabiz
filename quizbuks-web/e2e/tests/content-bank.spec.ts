import { query, sponsor } from './content'
import { decideReview } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, takerInJapan } from './wallet'

/**
 * F-S6b (docs/quizbuks/plans/impl/F-S6.md §3.5): the editor of a large question bank against the packaged server: a
 * quiz file's questions imported in two batches (`QB_QUIZ_IMPORT_QUESTIONS`), one batch undone, the list searched a
 * page at a time, one question moved (`QB_QUESTION_MOVE`) and several given the same points at once
 * (`QB_QUESTION_POINTS_SET`). F-S6c: the translations tab of a large bank, a page at a time. F-S7: difficulties set
 * in bulk in the editor and a publication drawing one question of each, answered by a Taker.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A quiz file (Q16's format) of `count` questions only, in English. */
function quizFile(count: number) {
  return {
    format: 'quizbuks.quiz', formatVersion: 3, exportedAt: new Date().toISOString(),
    quiz: { kind: 'QUIZ', title: 'Bank', intro: null, timeLimitSec: null, cover: null, language: 'en' },
    materials: [],
    questions: Array.from({ length: count }, (_, i) => ({ stem: `Bank Q${i + 1}`, image: null, points: 1,
      selection: null, options: [{ text: 'Right', image: null, correct: true },
        { text: 'Wrong', image: null, correct: false }] })),
    files: {},
  }
}

test('a Sponsor imports a large bank in batches, undoes one, moves a question and sets its points', async ({ page,
  request }) => {
  const { email, token } = await sponsor(request, 'Bianca')
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title: unique('Bank '), intro: null, cover: null,
    timeLimitSec: null, language: 'en' })
  const quizId = quiz.quizId as string
  // One question more than a batch holds, and two more: two batches.
  const [limits] = await query(request, token, 'qb.sponsor.quiz-limits', {})
  const batch = Number(limits.importBatch)
  const total = batch + 3

  await signIn(page, '/sponsor/', email)
  // Signed in before going on: signIn only submits the form (a sponsor not yet approved lands on the profile).
  await expect(page).not.toHaveURL(/\/login/)
  // QB2: the questions are managed on the quiz's bank page; an empty bank offers adding, importing and the AI (QB6).
  await page.goto(`/sponsor/quizzes/${quizId}/questions`)
  await expect(page.getByTestId('bank-empty')).toBeVisible()

  await page.getByTestId('bank-import-file').setInputFiles({ name: 'bank.quizbuks.json',
    mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(quizFile(total))) })
  const dialog = page.getByTestId('bank-import-dialog')
  await expect(dialog.getByTestId('bank-import-summary')).toContainText(`${total} questions in 2 batches`)
  await dialog.getByTestId('bank-import-confirm').click()
  await expect(dialog.getByTestId('bank-import-done')).toContainText(`${total} questions imported in 2 batches`,
    { timeout: 60_000 })
  await dialog.locator('[data-slot="button"]', { hasText: 'Close' }).click()
  await expect(page.getByTestId('bank-count-text')).toContainText(`${total} questions`)

  // The newest batch (3 questions) undone: all removed, none changed.
  const batches = page.getByTestId('bank-import-batch')
  await expect(batches).toHaveCount(2)
  await batches.first().getByTestId('bank-import-batch-undo').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('bank-undo-result')).toContainText('3 questions removed; 0 kept')
  await expect(page.getByTestId('bank-count-text')).toContainText(`${batch} questions`)
  await expect(batches.first().getByTestId('bank-import-batch-undone')).toBeVisible()
  await expectAccessible(page, 'question bank')

  // QB3: question 3 opened at the right; the panel's "Move to question N…" puts it first (`QB_QUESTION_MOVE`); the
  // order is the server's.
  await page.getByTestId('bank-row-3').getByTestId('bank-row-stem').click()
  const panel = page.getByTestId('bank-panel')
  await expect(panel.getByTestId('bank-panel-stem')).toHaveValue('Bank Q3')
  await panel.getByTestId('bank-panel-move-to').click()
  await page.getByTestId('question-move-place-input').fill('1')
  await page.getByTestId('question-move-confirm').click()
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Question 1')
  await expect(page.getByTestId('bank-row-1').getByTestId('bank-row-stem')).toHaveText('Bank Q3')
  const moved = await query(request, token, 'qb.sponsor.quiz-questions', { quizId, q: 'Bank Q3' })
  expect(Number(moved.find((row) => row.stem === 'Bank Q3')?.questionNo)).toBe(1)

  // The same question, now first, given 3 points; saved when the box is left.
  await panel.getByTestId('bank-panel-points').fill('3')
  await panel.getByTestId('bank-panel-stem').focus()
  // "Saved · <time>", not "Saving": the save is done before the server is asked.
  await expect(panel.getByTestId('bank-panel-saved')).toHaveText(/^Saved ·/)
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  const rows = await query(request, token, 'qb.sponsor.quiz-questions', { quizId })
  expect(Number(rows[0].points)).toBe(3)
  expect(rows.slice(1).every((row) => Number(row.points) === 1)).toBe(true)
})

test('a Sponsor translates a large bank a page at a time (F-S6c)', async ({ page, request }) => {
  const { email, token } = await sponsor(request, 'Bruno')
  const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title: unique('Translated bank '), intro: null,
    cover: null, timeLimitSec: null, language: 'en' })
  const quizId = quiz.quizId as string
  // More than a page (50) of questions, and a language to translate them into.
  await run(request, token, 'QB_QUIZ_IMPORT_QUESTIONS', { quizId, document: quizFile(60), files: {} })
  await run(request, token, 'QB_QUIZ_LANGUAGES_SET', { quizId, languages: ['ja'] })

  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/quizzes/${quizId}`)
  // Q119b: Japanese chosen at the top of the page, then the questions' section in it.
  await page.getByTestId('editor-language-ja').click()
  // S-2 (board S9): the editor opens on the questions.
  await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
  // S9t: only what needs doing at first; every question under "All".
  await expect(page.getByTestId('translate-filter-pending')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('translate-filter-all').click()
  const questions = page.getByTestId('translation-questions')
  await expect(questions.getByTestId('translations-page')).toHaveText('Page 1 of 2')
  // Each question with its two options.
  await expect(questions.getByTestId('translation-text')).toHaveCount(150)
  await questions.getByTestId('translations-next').click()
  await expect(questions.getByTestId('translations-page')).toHaveText('Page 2 of 2')
  await expect(questions.getByTestId('translate-question').first()).toHaveAttribute('data-no', '51')
  const row = questions.getByTestId('translation-text').first()
  await expect(row.getByTestId('translation-source')).toHaveText('Bank Q51')
  await expect(row).toHaveAttribute('data-state', 'missing')
  await expectAccessible(page, 'translations page 2')

  // S9t: saved when the box is left; the page stays on page 2.
  await row.getByTestId('translation-input').fill('バンク 問 51')
  await row.getByTestId('translation-input').press('Tab')
  await expect(questions.getByTestId('translation-text').first()).toHaveAttribute('data-state', 'done')
  await expect(questions.getByTestId('translation-text').first().getByTestId('translation-input'))
    .toHaveValue('バンク 問 51')
  await expect(questions.getByTestId('translations-page')).toHaveText('Page 2 of 2')
  const [saved] = await query(request, token, 'qb.sponsor.quiz-translations', { quizId, language: 'ja',
    q: 'Bank Q51' })
  expect(saved.stemText).toBe('バンク 問 51')
  expect(saved.stemState).toBe('done')

  // Only what needs doing: the question translated has its options still to do; question 1 has everything.
  await page.getByTestId('translate-filter-pending').click()
  await expect(questions.getByTestId('translations-page')).toHaveText('Page 1 of 2')
})

/** F-S6d: the most API requests opening the editor on its questions may make, whatever the size of the bank. */
const EDITOR_REQUESTS_BOUND = 25

test('opening the editor costs the same requests for 1000 questions as for 3 (F-S6d)', async ({ page, request }) => {
  test.setTimeout(240_000)
  const { email, token } = await sponsor(request, 'Bea')
  const [limits] = await query(request, token, 'qb.sponsor.quiz-limits', {})
  const batch = Number(limits.importBatch)
  const quizOf = async (count: number) => {
    const quiz = await run(request, token, 'QB_QUIZ_SAVE', { title: unique(`Size ${count} `), intro: null,
      cover: null, timeLimitSec: null, language: 'en' })
    const quizId = quiz.quizId as string
    for (let done = 0; done < count; done += batch) {
      await run(request, token, 'QB_QUIZ_IMPORT_QUESTIONS', { quizId, document: quizFile(Math.min(batch,
        count - done)), files: {} })
    }
    return quizId
  }
  const small = await quizOf(3)
  const large = await quizOf(1000)

  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  // The landing page's own requests finish before counting starts.
  await page.waitForLoadState('networkidle')
  /** The `/api/` requests from opening the editor until its questions tab has rendered and the page is idle. */
  const opened = async (quizId: string, count: number) => {
    const requests: string[] = []
    const record = (r: { url: () => string }) => {
      const url = new URL(r.url())
      if (url.pathname.startsWith('/api/')) requests.push(url.pathname)
    }
    page.on('request', record)
    await page.goto(`/sponsor/quizzes/${quizId}`)
    // S-2 (board S9): the editor opens on the questions.
    await expect(page.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
    // QB1: the questions' section is a summary of the bank (its questions are on the bank page).
    await expect(page.getByTestId('questions-summary')).toContainText(`${count.toLocaleString('en')} questions`)
    await page.waitForLoadState('networkidle')
    page.off('request', record)
    return requests
  }
  const few = await opened(small, 3)
  const many = await opened(large, 1000)
  console.log(`F-S6d: opening the editor: ${few.length} requests for 3 questions, ${many.length} for 1000`)
  expect(many.length).toBeLessThanOrEqual(EDITOR_REQUESTS_BOUND)
  expect(many.length).toBe(few.length)
  expect([...many].sort()).toEqual([...few].sort().map((path) => path.replace(small, large)))
})

test("a Sponsor sets each question's difficulty and a publication draws one of each for a Learner (F-S7)", async ({ page,
  request }) => {
  const funded = await fundedSponsor(request, 1000, 'Dita')
  const quiz = await run(request, funded.token, 'QB_QUIZ_SAVE', { title: unique('Levels '), intro: null, cover: null,
    timeLimitSec: 300, language: 'en' })
  const quizId = quiz.quizId as string
  for (const stem of ['Easy A?', 'Easy B?', 'Hard A?', 'Hard B?']) {
    await run(request, funded.token, 'QB_QUESTION_SAVE', { quizId, stem, points: 1, options: [
      { text: `Right ${stem}`, correct: true }, { text: `Wrong ${stem}`, correct: false }] })
  }

  await signIn(page, '/sponsor/', funded.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/quizzes/${quizId}`)
  // A new quiz shuffles its questions (A2-14).
  await page.getByTestId('tab-quiz').click()
  await expect(page.getByRole('switch', { name: 'Shuffle the questions' })).toBeChecked()
  // QB4: on the bank page, two questions at a time given a difficulty from the batch bar.
  await page.goto(`/sponsor/quizzes/${quizId}/questions`)
  await expect(page.getByTestId('bank-row-4')).toBeVisible()
  const setLevel = async (numbers: number[], level: string) => {
    for (const no of numbers) await page.getByTestId(`bank-check-${no}`).click()
    await page.getByTestId('bank-batch-difficulty').click()
    await page.getByTestId(`bank-batch-difficulty-${level}`).click()
    await expect(page.getByTestId('bank-count')).toBeVisible()
  }
  await setLevel([1, 2], 'EASY')
  await setLevel([3, 4], 'HARD')
  await expect.poll(async () => (await query(request, funded.token, 'qb.sponsor.quiz-questions', { quizId }))
    .map((row) => row.difficulty)).toEqual(['EASY', 'EASY', 'HARD', 'HARD'])
  const levels = await query(request, funded.token, 'qb.sponsor.quiz-questions', { quizId })
  expect(levels.map((row) => row.difficulty)).toEqual(['EASY', 'EASY', 'HARD', 'HARD'])
  await expectAccessible(page, 'question difficulties')

  await run(request, funded.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const [version] = await query(request, funded.token, 'qb.sponsor.quiz-versions', { quizId })
  expect(Number(version.easyCount)).toBe(2)
  expect(Number(version.hardCount)).toBe(2)
  const now = Date.now()
  const saved = await run(request, funded.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: unique('One of each '), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), passScore: 2, pickByDifficulty: { EASY: 1, HARD: 1 },
    budgetCap: 500, maxWinners: 5, tiers: [{ fromScore: 0, toScore: 1, reward: 0 },
      { fromScore: 2, toScore: 2, reward: 10 }] })
  expect(saved.problems).toEqual([])
  expect(saved.fullScore).toBe(2)
  const publicationId = saved.publicationId as string
  await run(request, funded.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  await decideReview(request, funded.token, publicationId, 'APPROVE')
  await page.goto(`/sponsor/publications/${publicationId}/questions`)
  await expect(page.getByTestId('summary-by-difficulty')).toContainText('Easy 1 · Hard 1')
  await expect(page.getByTestId('summary-question-order')).toContainText('Shuffled for each Learner')

  // The Taker gets one easy and one hard question, numbered 1 and 2, and full marks pay the top tier.
  const taker = await takerInJapan(request, 'Levi')
  const started = await run(request, taker.token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; stem: string; options: { no: number; text: string }[] }[]
  expect(questions.map((q) => q.no)).toEqual([1, 2])
  expect(questions.filter((q) => q.stem.startsWith('Easy'))).toHaveLength(1)
  expect(questions.filter((q) => q.stem.startsWith('Hard'))).toHaveLength(1)
  const result = await run(request, taker.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
    answers: questions.map((q) => ({ questionNo: q.no,
      selected: q.options.filter((o) => o.text.startsWith('Right')).map((o) => o.no) })) })
  expect(result.score).toBe(2)
  expect(result.rewardStatus).toBe('PAID')
})
