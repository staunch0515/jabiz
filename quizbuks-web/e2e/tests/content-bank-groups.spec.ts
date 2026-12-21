import { completeQuiz, query } from './content'
import { approvedSponsor } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test } from './support'

/**
 * QB0–QB4, QB6 (boards 1797821444-da09, docs/quizbuks/plans/impl/QB-QUESTION-BANK.md): the question bank page against
 * the packaged server. The editor's questions section is a summary with 「管理题目」; on the bank page a group is made,
 * two questions moved into it from the batch bar (`QB_QUESTION_GROUP_SET`), the list filtered by the group, a question
 * opened at the right and its explanation saved when the box is left (`QB_QUESTION_SAVE`).
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor groups questions on the bank page and edits one in its panel', async ({ page, request }) => {
  const { email, token } = await approvedSponsor(request, 'Gina')
  const quiz = await completeQuiz(request, token, { questions: 4 })

  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  // QB1: the section is a summary; the questions are managed on the bank page.
  await page.goto(`/sponsor/quizzes/${quiz.quizId}?section=questions`)
  const summary = page.getByTestId('bank-summary')
  await expect(summary.getByTestId('bank-summary-figure-count')).toContainText('4')
  await summary.getByTestId('bank-manage').click()
  await expect(page).toHaveURL(new RegExp(`/sponsor/quizzes/${quiz.quizId}/questions$`))
  await expect(page.getByTestId('bank-title')).toContainText(quiz.title)
  await expect(page.getByTestId('bank-row-4')).toBeVisible()

  // A new group from the groups' column.
  await page.getByTestId('bank-group-new').click()
  const dialog = page.getByTestId('bank-group-dialog')
  await dialog.getByTestId('bank-group-name').fill('Roasting')
  await dialog.getByTestId('bank-group-save').click()
  await expect(dialog).toBeHidden()
  const groups = async () => (await query(request, token, 'qb.sponsor.quiz-question-groups', { quizId: quiz.quizId }))
    .filter((row) => row.groupId !== 'UNGROUPED')
  await expect.poll(async () => (await groups()).map((row) => row.name)).toEqual(['Roasting'])
  const [group] = await groups()
  await expect(page.getByTestId(`bank-group-${group.groupId}`)).toContainText('Roasting')

  // A new group is opened (empty); back to all the questions.
  await expect(page.getByTestId(`bank-group-${group.groupId}`)).toHaveAttribute('data-current', 'true')
  await page.getByTestId('bank-group-all').click()

  // QB4: two rows checked, moved into the group from the batch bar.
  await page.getByTestId('bank-check-1').click()
  await page.getByTestId('bank-check-2').click()
  await expect(page.getByTestId('bank-batch-count')).toContainText('2')
  await page.getByTestId('bank-batch-move').click()
  await page.getByTestId(`bank-batch-move-${group.groupId}`).click()
  await expect(page.getByTestId('bank-count')).toBeVisible()
  await expect(page.getByTestId('bank-row-1')).toContainText('Roasting')
  const rows = await query(request, token, 'qb.sponsor.quiz-questions', { quizId: quiz.quizId })
  expect(rows.filter((row) => row.groupId === group.groupId).map((row) => Number(row.questionNo)).sort()).toEqual([1, 2])

  // The group chosen on the left filters the list.
  await page.getByTestId(`bank-group-${group.groupId}`).click()
  await expect(page.getByTestId('bank-row-3')).toBeHidden()
  await expect(page.getByTestId('bank-row-1')).toBeVisible()

  // QB2: with the group chosen, an imported file's questions go into it (「放进哪个组」, `groupId`).
  const file = { format: 'quizbuks.quiz', formatVersion: 3, exportedAt: '2026-12-21T00:00:00Z',
    quiz: { kind: 'QUIZ', title: 'Roast', intro: null, timeLimitSec: null, cover: null, language: 'en' },
    materials: [], files: {}, translations: {},
    questions: [1, 2].map((n) => ({ stem: `Roast ${n}?`, image: null, points: 1, selection: null,
      options: [{ text: 'Yes', image: null, correct: true }, { text: 'No', image: null, correct: false }] })) }
  await page.getByTestId('bank-import-file').setInputFiles({ name: 'roast.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)) })
  const importing = page.getByTestId('bank-import-dialog')
  await expect(importing.getByTestId('bank-import-group')).toContainText('Roasting')
  await importing.getByTestId('bank-import-confirm').click()
  await expect(importing.getByTestId('bank-import-done')).toBeVisible()
  await expect.poll(async () => (await query(request, token, 'qb.sponsor.quiz-questions', { quizId: quiz.quizId }))
    .filter((row) => String(row.stem).startsWith('Roast ')).map((row) => row.groupId))
    .toEqual([group.groupId, group.groupId])
  await page.keyboard.press('Escape')
  await expect(importing).toBeHidden()
  await page.getByTestId('bank-group-all').click()

  // QB3: a question opened at the right, its explanation saved when the box is left.
  await page.getByTestId('bank-row-3').click()
  const panel = page.getByTestId('bank-panel')
  await expect(panel).toBeVisible()
  await panel.getByTestId('bank-panel-explanation').fill('Roasting brings out the oils.')
  await panel.getByTestId('bank-panel-points').focus()
  await expect(panel.getByTestId('bank-panel-saved')).not.toBeEmpty()
  await expectAccessible(page, 'question bank with a question open')
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  const third = (await query(request, token, 'qb.sponsor.quiz-questions', { quizId: quiz.quizId }))
    .find((row) => Number(row.questionNo) === 3)
  expect(third?.explained).toBeTruthy()

  // Versions keep the groups: a version saved now carries them (the server's rule; only checked to go through).
  await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId: quiz.quizId })
})
