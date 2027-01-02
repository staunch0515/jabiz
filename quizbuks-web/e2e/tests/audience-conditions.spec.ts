import { boardShot } from './boards'
import { contentAdmin } from './legal'
import { ensureDefaultOperator } from './operators'
import { decideReview, publicationOf, saveAndCheck } from './publishing'
import { fundedSponsor, taker } from './play'
import {
  expect, expectAccessible, PASSWORD, prepareQuizbuks, run, signIn, test, tokenOf, unique,
} from './support'

/**
 * Conditions are data (docs/quizbuks/plans/impl/AUDIENCE-PLUGINS.md): headquarters add one in the administration, and
 * with no release it is in the price list, in the Sponsor's list of conditions, in the Learner's profile, and decides
 * who may start the quiz. The computed one (topicLevel) shows its bounded parameters in the Sponsor's wizard.
 */
test.use({ locale: 'zh-CN' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a condition added in the administration reaches the price list, the Sponsor and the Learner', async ({ page,
  request }) => {
  test.setTimeout(240_000)
  const name = unique('养宠物 ')
  const admin = await contentAdmin(request, 'Nina')
  // The pages are read in Chinese here: the administrator's account says so.
  const chinese = await request.post('/api/auth/account/locale', { data: { locale: 'zh' },
    headers: { Authorization: `Bearer ${await tokenOf(request, admin, PASSWORD)}` } })
  expect(chinese.ok()).toBe(true)
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.goto('/admin/login')
  await page.getByPlaceholder('用户名', { exact: true }).fill(admin)
  await page.getByPlaceholder('密码', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
  await page.goto('/admin/qb/audience/rules/new')
  for (const [language, text] of [['zh', name], ['ja', `${name} ja`], ['en', `${name} en`]])
    await page.getByTestId(`condition-name-${language}`).fill(text)
  const options = page.getByTestId('condition-option')
  for (const [i, texts] of [['养狗', '犬', 'A dog'], ['养猫', '猫', 'A cat']].entries())
    for (const [j, language] of ['zh', 'ja', 'en'].entries())
      await options.nth(i).getByTestId(`condition-option-${language}`).fill(texts[j])
  await expect(page.getByTestId('condition-preview')).toContainText('养狗')
  await expectAccessible(page, 'admin new audience condition')
  await boardShot(page, 'a new condition', 'condition-new-1280.png')
  await page.getByTestId('condition-save').click()
  const row = page.getByTestId('audience-rule-row').filter({ hasText: name })
  await expect(row).toBeVisible()
  await boardShot(page, 'the conditions', 'condition-list-1280.png')
  const ruleKey = (await row.getAttribute('data-rule'))!
  expect(ruleKey).toMatch(/^q-[0-9a-f]{16}$/)

  try {
    // The price list has a line for it, blank: no price, no charge.
    const operatorId = await ensureDefaultOperator(request)
    await page.goto('/admin/qb/audience/prices')
    await page.getByTestId('price-list-operator-id').fill(operatorId)
    await expect(page.locator(`[data-testid="price-list-price"][data-rule="${ruleKey}"]`)).toHaveValue('')
    await boardShot(page, 'the prices', 'condition-prices-1280.png')

    const sponsor = await fundedSponsor(request)
    const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Dog walks', intro: null, timeLimitSec: 300 })
    await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId: quiz.quizId, stem: 'Do dogs need walks?', points: 1,
      options: [{ text: 'Yes', correct: true }, { text: 'No' }] })
    const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId: quiz.quizId })
    const now = Date.now()
    const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
      name: unique('Dogs '), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
      endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
    const publicationId = saved.publicationId as string
    await signIn(page, '/sponsor/', sponsor.email)
    await expect(page).not.toHaveURL(/\/login/)
    await page.goto(`/sponsor/publications/${publicationId}?section=audience`)
    await page.getByTestId(`audience-${ruleKey}-on`).click()
    await page.getByTestId(`audience-${ruleKey}-values`).click()
    await page.getByTestId(`audience-${ruleKey}-editor`).getByText('养狗', { exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId(`audience-${ruleKey}`)).toContainText('养狗')
    // The computed condition: its parameters in the same list; taken off again, it is not what this quiz asks for.
    await page.getByTestId('audience-topicLevel-on').click()
    await expect(page.getByTestId('audience-topicLevel-values')).toBeVisible()
    await expectAccessible(page, 'sponsor computed condition')
    await boardShot(page, 'a computed condition', 'condition-computed-1280.png')
    await page.getByTestId('audience-topicLevel-off').click()
    await boardShot(page, 'the chosen conditions', 'condition-sponsor-1280.png')
    await saveAndCheck(page)
    await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]')).toContainText(`${name}：养狗`)
    const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
    if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
    await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
      { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

    const me = await taker(request, 'Vic')
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', me.email)
    await expect(page).not.toHaveURL(/\/login/)
    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.getByTestId('detail-not-matched')).toBeVisible()
    await page.goto('/taker/account/profile')
    const question = page.getByTestId(`details-${ruleKey}`)
    await question.getByText('养猫', { exact: true }).click()
    await page.getByTestId('profile-save').click()
    await expect(page.getByTestId('profile-saved')).toBeVisible()
    await page.goto(`/taker/p/${publicationId}`)
    await expect(page.getByTestId('detail-not-matched')).toBeVisible()
    await page.goto('/taker/account/profile')
    await question.getByText('养狗', { exact: true }).click()
    await question.scrollIntoViewIfNeeded()
    await boardShot(page, 'the question in the profile', 'condition-profile-390.png')
    await page.getByTestId('profile-save').click()
    await expect(page.getByTestId('profile-saved')).toBeVisible()
    await page.goto(`/taker/p/${publicationId}`)
    await page.getByTestId('detail-start').click()
    await expect(page).toHaveURL(/\/play\/[^/]+$/)
  } finally {
    // Off offer again, so runs against the same database do not pile up questions in every profile.
    await page.setViewportSize({ width: 1280, height: 1000 })
    await page.goto(`/admin/qb/audience/rules/${ruleKey}`)
    await page.getByTestId('condition-enabled').click()
    await page.getByTestId('condition-save').click()
    await expect(row.getByTestId('audience-rule-enabled')).not.toBeChecked()
  }
})
