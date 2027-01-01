import { boardShot } from './boards'
import { decideReview, publicationOf, saveAndCheck } from './publishing'
import { fundedSponsor, taker } from './play'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * The postal code as a condition (docs/quizbuks/plans/impl/POSTAL.md; the boards confirmed 2027-01-02): a neighbourhood
 * shop aims a quiz at its own code and the ones around it, the map beside them lighting the chosen; a Learner who gives
 * one of them in their profile, with the country and the city, can start it.
 */
test.use({ locale: 'zh-CN' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a shop aims a quiz at the postal codes around it; a Learner living there can start it', async ({ page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Laundry basics', intro: null, timeLimitSec: 300,
    language: 'zh' })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Wool is washed in', points: 1,
    options: [{ text: 'Cold water', correct: true }, { text: 'Boiling water' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: unique('Laundry '), regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), timeLimitSec: 300, passScore: 1,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
  const publicationId = saved.publicationId as string

  await page.setViewportSize({ width: 1280, height: 1000 })
  await signIn(page, '/sponsor/', sponsor.email)
  await page.goto(`/sponsor/publications/${publicationId}?section=audience`)
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'audience')
  await page.getByTestId('audience-postal-on').click()
  await page.getByTestId('audience-postal-values').click()
  // For every country, so the picker asks which one's codes (limited to the US, the address would have to be there too).
  await page.getByTestId('audience-postal-country').click()
  await page.getByRole('option', { name: '美国', exact: true }).click()
  await page.getByTestId('audience-postal-own').fill('98122')
  await expect(page.getByTestId('audience-postal-codes').getByRole('button')).toHaveCount(8)
  for (const code of ['98122', '98102', '98112', '98144']) await page.getByTestId(`audience-postal-US:${code}`).click()
  await expect(page.getByTestId('audience-postal-map').locator('[data-lit="true"]')).toHaveCount(4)
  await expectAccessible(page, 'sponsor postal codes')
  await boardShot(page, 'postal picker', 'postal-sponsor-1280.png')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('audience-postal-codes')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('audience-postal-values').click()
  await expect(page.getByTestId('audience-postal-map')).toBeVisible()
  // The picker stays within a phone's screen and scrolls to its map.
  const map = page.getByTestId('audience-postal-map')
  await map.evaluate((element) => element.scrollIntoView({ block: 'end' }))
  await expect(map).toBeInViewport({ ratio: 0.9 })
  await boardShot(page, 'postal map on a phone', 'postal-map-390.png')
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('audience-postal-codes')).toHaveCount(0)
  await expect(page.getByTestId('audience-postal')).toContainText('98144')
  await boardShot(page, 'postal among the conditions', 'postal-conditions-1280.png')
  await saveAndCheck(page)
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]')).toContainText('邮编')
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, publicationId, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
    { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

  const me = await taker(request, 'Uma')
  await run(request, me.token, 'QB_PROFILE_SAVE', { displayName: 'Uma', countryCode: 'US', preferredCurrency: 'USD' })
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/p/${publicationId}`)
  await expect(page.getByTestId('detail-not-matched')).toBeVisible()
  await page.goto('/taker/account/profile')
  await page.getByTestId('profile-postal').fill('9812')
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('location-fields')).toContainText('这不是所选国家或地区的邮编。')
  await page.getByTestId('profile-postal').fill('98122')
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('profile-saved')).toBeVisible()
  await expectAccessible(page, 'app profile with the postal code')
  await boardShot(page, 'profile with the postal code', 'postal-profile-390.png')
  await page.goto(`/taker/p/${publicationId}`)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
})
