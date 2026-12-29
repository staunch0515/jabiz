import { completeQuiz, query } from './content'
import { approvedSponsor, publicationOf } from './publishing'
import { expect, prepareQuizbuks, run, signIn, test } from './support'

/**
 * QB5 (board PubEditDrawGroups, 1797821444-da09): a publication drawing each Taker's questions by group. The quiz's
 * questions are grouped through the processes the bank page calls, a version saved; the draft's quiz section offers
 * four draws, 「按分组抽」 one row a group with its count, and the counts are saved as `pickByGroup` (their sum the
 * `pickCount`).
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor draws each Learner\'s questions by group', async ({ page, request }) => {
  const { email, token } = await approvedSponsor(request, 'Dora')
  const quiz = await completeQuiz(request, token, { questions: 4 })
  const created = await run(request, token, 'QB_QUESTION_GROUP_CREATE', { quizId: quiz.quizId, name: 'Beans' })
  const groupId = created.itemId as string
  const questions = await query(request, token, 'qb.sponsor.quiz-questions', { quizId: quiz.quizId })
  await run(request, token, 'QB_QUESTION_GROUP_SET', { quizId: quiz.quizId, groupId,
    questionIds: questions.filter((row) => Number(row.questionNo) <= 2).map((row) => row.questionId) })
  await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId: quiz.quizId })
  const [version] = await query(request, token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId })
  const draft = (await run(request, token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: `Groups ${Date.now() % 10_000}`, regions: ['GLOBAL'] })).publicationId as string

  await signIn(page, '/sponsor/', email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/publications/${draft}?section=quiz`)
  await expect(page.getByTestId('publication-draw-all')).toBeVisible()
  await page.getByTestId('publication-draw-group').getByRole('radio').click()
  await expect(page.getByTestId(`publication-group-quota-${groupId}`)).toContainText('Beans')
  await page.getByTestId(`publication-group-quota-${groupId}-input`).fill('1')
  await page.getByTestId('publication-group-quota-UNGROUPED-input').fill('1')
  await expect(page.getByTestId('publication-group-total')).toContainText('2')
  // The draft saves itself; the saved counts are the server's.
  await expect.poll(async () => {
    const row = await publicationOf(request, token, draft)
    const byGroup = typeof row.pickByGroup === 'string' ? JSON.parse(row.pickByGroup) : row.pickByGroup ?? null
    return { pickCount: Number(row.pickCount), pickByGroup: byGroup }
  }, { timeout: 20_000 }).toEqual({ pickCount: 2, pickByGroup: { [groupId]: 1, UNGROUPED: 1 } })
})
