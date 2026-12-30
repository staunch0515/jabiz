import { decideReview, publicationOf, saveAndCheck } from './publishing'
import { fundedSponsor, taker } from './play'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * Customer matching (docs/quizbuks/plans/Q47-audience.md): the sponsor aims a draft at takers who like pets in the
 * wizard's step "Customer matching" and counts them (a rounded number); a taker who has told nothing sees the quiz
 * but is asked for their profile, tells the app they like pets, and can then start it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor aims a quiz at a profile; a Learner who matches it can start it', async ({ page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Pet care basics', intro: null,
    timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'How often should a dog drink water?',
    points: 1, options: [{ text: 'Whenever it wants', correct: true }, { text: 'Once a week' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Pets ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId, name,
    regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
  const publicationId = saved.publicationId as string

  // The sponsor: the section "Customer matching", a condition, its count, and the summary.
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/publications/${publicationId}?section=audience`)
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'audience')
  // Q119p (S11): the regions are the first row; a condition is added from 「＋ 加条件」 and its values from its chip.
  await expect(page.getByTestId('audience-regions')).toBeVisible()
  await page.getByTestId('audience-interest-on').click()
  await page.getByTestId('audience-interest-values').click()
  await page.getByTestId('audience-interest-PETS').click()
  await page.keyboard.press('Escape')
  await expectAccessible(page, 'sponsor customer matching')
  // Counted by itself (no button). Rounded, never a small exact number: other runs may have added takers who like pets.
  await expect(page.getByTestId('audience-count-result')).toHaveText(/Fewer than 20 Learners|About \d[\d,]* Learners/,
    { timeout: 30_000 })
  await saveAndCheck(page)
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]')).toContainText('Interests: Pets')
  await expect(page.getByTestId('publication-ready')).toBeVisible()

  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
    { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

  // A taker who told nothing: the page, but no start; the feed leaves it out.
  const me = await taker(request, 'Pip')
  await signIn(page, '/taker/', me.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/taker/p/${publicationId}`)
  await expect(page.getByTestId('detail-not-matched')).toBeVisible()
  await expect(page.getByTestId('detail-start')).toHaveCount(0)
  await expectAccessible(page, 'app quiz not matched')

  // Telling the app they like pets.
  await page.getByTestId('detail-complete-profile').click()
  // Q121f (board ㉗b): the details are part of the profile, saved with its one "Save".
  await expect(page).toHaveURL(/\/taker\/account\/profile$/)
  const details = page.getByTestId('profile-details')
  await details.getByTestId('details-interest-PETS').click()
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('profile-saved')).toBeVisible()
  await expectAccessible(page, 'app profile details')

  await page.goto(`/taker/p/${publicationId}`)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
})

/**
 * Custom items (Q119d, docs/quizbuks/plans/impl/Q119d.md): the Sponsor makes a question of their own on "Takers ›
 * Custom items" and aims a quiz at one of its answers; a Taker who has not answered it is prompted on the home, answers
 * on the Sponsor's page of questions, and can then start the quiz. The answer is never asked at the start.
 */
test('a Sponsor aims a quiz at a custom item; a Learner answers it and can start the quiz', async ({ page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Tea basics', intro: null,
    timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which tea is not fermented?',
    points: 1, options: [{ text: 'Green tea', correct: true }, { text: 'Black tea' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: unique('Tea '), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
  const publicationId = saved.publicationId as string

  // The Sponsor's item, made on its page.
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto('/sponsor/scholars/custom-items')
  await page.getByTestId('custom-item-new').click()
  // Q119q (board S19c): the editor's title is the item's short name; the list names the item by it.
  await page.getByTestId('custom-item-name-input').fill('Tea drunk most')
  await page.getByTestId('custom-item-question').fill('Which tea do you drink most?')
  const options = page.getByTestId('custom-item-option')
  await options.nth(0).fill('Green')
  await options.nth(1).fill('Black')
  await expect(page.getByTestId('custom-item-preview')).toContainText('Which tea do you drink most?')
  await expectAccessible(page, 'sponsor custom item')
  await page.getByTestId('custom-item-save').click()
  const row = page.getByTestId('custom-item').filter({ hasText: 'Tea drunk most' })
  await expect(row).toBeVisible()
  const key = await row.getAttribute('data-key')
  expect(key).toMatch(/^c-[0-9a-f]{32}$/)

  // The condition: the item's first option ("Green", o1), in the group of custom items.
  await page.goto(`/sponsor/publications/${publicationId}?section=audience`)
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'audience')
  await page.getByTestId('audience-add-custom').getByTestId(`audience-${key}-on`).click()
  await page.getByTestId(`audience-${key}-values`).click()
  await page.getByTestId(`audience-${key}-o1`).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('audience-prompt-note')).toBeVisible()
  await expect(page.getByTestId('audience-count-result')).toHaveText(/Fewer than 20 Learners|About \d[\d,]* Learners/,
    { timeout: 30_000 })
  await saveAndCheck(page)
  // The Sponsor's pages name the item by its short name (Q119q); Takers are asked the question.
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]')).toContainText('Tea drunk most: Green')
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
    { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

  // The Taker: prompted on the home (other runs' Sponsors may come first: the line is the quiz ending first).
  const me = await taker(request, 'Tam')
  await signIn(page, '/taker/', me.email)
  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.getByTestId('home-prompt')).toBeVisible({ timeout: 30_000 })
  await page.goto(`/taker/questions/p/${publicationId}`)
  const question = page.getByTestId('custom-question').filter({ hasText: 'Which tea do you drink most?' })
  await expect(question.getByTestId('questions-opens')).toBeVisible()
  await expectAccessible(page, 'app sponsor questions')
  await question.getByText('Green').click()
  await page.getByTestId('questions-save').click()
  // The save says the quiz it opened, and leads home to take it on.
  await expect(page.getByTestId('questions-state')).toContainText('Saved · 1 more quiz you can take on')
  await expect(page.getByTestId('questions-home')).toBeVisible()

  // Answered: listed in the profile, and the quiz starts.
  await page.goto('/taker/account/profile')
  await expect(page.getByTestId('answered-sponsor').first()).toBeVisible()
  await page.goto(`/taker/p/${publicationId}`)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
})

/**
 * Q119r (board S11 「加条件」): the conditions that are not answers. The Sponsor aims a quiz at a city picked from the
 * list and at the account's language; a Taker who picks that city on the profile (㉗) and uses English starts it, one
 * with no city is told they do not match.
 */
test('a Sponsor aims a quiz at a city and a language; a Learner in that city can start it', async ({ page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Osaka streets', intro: null,
    timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which castle is in Osaka?',
    points: 1, options: [{ text: 'Osaka Castle', correct: true }, { text: 'Himeji Castle' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: unique('Osaka '), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
  const publicationId = saved.publicationId as string

  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/publications/${publicationId}?section=audience`)
  await expect(page.getByTestId('audience-regions')).toBeVisible()
  await page.getByTestId('audience-city-on').click()
  await page.getByTestId('audience-city-values').click()
  await page.getByTestId('audience-city-find').fill('Osaka')
  await page.getByTestId('audience-city-JP:大阪').click()
  await page.keyboard.press('Escape')
  await page.getByTestId('audience-language-on').click()
  await page.getByTestId('audience-language-values').click()
  await page.getByTestId('audience-language-en').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('audience-city-values')).toHaveText('Osaka')
  await expectAccessible(page, 'sponsor city and language conditions')
  await saveAndCheck(page)
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]')).toContainText('City: Osaka · Language used: English')

  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
    { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

  // No city: not matched.
  const me = await taker(request, 'Kei')
  await signIn(page, '/taker/', me.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/taker/p/${publicationId}`)
  await expect(page.getByTestId('detail-not-matched')).toBeVisible()
  // Osaka picked on the profile (㉗): the save writes its code, and the quiz can be started.
  await page.goto('/taker/account/profile')
  await page.getByTestId('profile-city-Osaka').click()
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('profile-saved')).toBeVisible()
  await page.goto(`/taker/p/${publicationId}`)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
})

/**
 * P30 (board S11 「在我这里」): the Sponsor aims a quiz at Takers who answered one of the Sponsor's own quizzes. A Taker who
 * submitted that quiz's publication can start it; one who did nothing with this Sponsor is told they do not match.
 */
test('a Sponsor aims a quiz at Learners who answered one of its quizzes', async ({ browser, baseURL, page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request)
  const now = Date.now()
  const liveQuiz = async (title: string) => {
    const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title, intro: null, timeLimitSec: 300 })
    const quizId = quiz.quizId as string
    await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which leaf makes green tea?',
      points: 1, options: [{ text: 'Camellia sinensis', correct: true }, { text: 'Mint' }] })
    const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
    const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
      name: unique(`${title} `), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
      endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
    return { quizId, publicationId: saved.publicationId as string }
  }
  const live = async (publicationId: string) => {
    const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
    if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
    await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
      { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')
  }

  // The first quiz, live; one Taker answers it.
  const leafTitle = unique('One leaf ')
  const leaf = await liveQuiz(leafTitle)
  await live(leaf.publicationId)
  const answered = await taker(request, 'Ann')
  const started = await run(request, answered.token, 'QB_ATTEMPT_START', { publicationId: leaf.publicationId })
  await run(request, answered.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId,
    publicationId: leaf.publicationId, answers: [] })

  // The next one, for those who answered the first: 「＋ 加条件」 › 在我这里 › 答过某个知识问答, its value the quiz.
  const next = await liveQuiz(unique('Second steep '))
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/publications/${next.publicationId}?section=audience`)
  await expect(page.getByTestId('audience-regions')).toBeVisible()
  await expect(page.getByTestId('audience-add-here')).toBeVisible()
  await page.getByTestId('audience-hereAnswered-on').click()
  await page.getByTestId('audience-hereAnswered-values').click()
  await page.getByTestId(`audience-hereAnswered-${leaf.quizId}`).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('audience-hereAnswered')).toContainText('With me')
  await expect(page.getByTestId('audience-hereAnswered-values')).toHaveText(leafTitle)
  await expectAccessible(page, 'sponsor conditions with me')
  await expect(page.getByTestId('audience-count-result')).toHaveText(/Fewer than 20 Learners|About \d[\d,]* Learners/,
    { timeout: 30_000 })
  await saveAndCheck(page)
  // P29b (S11c): the check lists who can answer in its recap row (the old summary table is gone).
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]'))
    .toContainText(`Answered one of my quizzes: ${leafTitle}`)
  await live(next.publicationId)

  // Who answered the first can start it; who did nothing with this Sponsor cannot.
  await signIn(page, '/taker/', answered.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/taker/p/${next.publicationId}`)
  await expect(page.getByTestId('detail-start')).toBeVisible()
  const stranger = await taker(request, 'Bo')
  const other = await (await browser.newContext({ baseURL })).newPage()
  await signIn(other, '/taker/', stranger.email)
  await expect(other).not.toHaveURL(/\/login/)
  await other.goto(`/taker/p/${next.publicationId}`)
  await expect(other.getByTestId('detail-not-matched')).toBeVisible()
  await other.context().close()
})
