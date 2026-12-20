import { completeQuiz, query } from './content'
import { decideReview, livePublication, publicationOf, saveAndCheck } from './publishing'
import { fundedSponsor, searchHome, taker, untilLive } from './play'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'

/**
 * PUB-LINK-ONLY (boards S11q, S10q, S10qr, S10qt; docs/quizbuks/plans/impl/PUB-LINK-ONLY.md): a Sponsor chooses
 * 「只凭扫码或链接」 for a publication; once live its row says 「仅扫码/链接」 and has 「二维码」, which shows the link. A
 * Taker does not find it on the home (a publication of the same Sponsor on the home beside it is there) but opens its
 * link and starts it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a publication only by QR code or link is not on the home but starts from its link', async ({ page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request)
  const quiz = await completeQuiz(request, sponsor.token, { questions: 2 })
  const base = unique('Leaf ')
  const listed = await livePublication(request, sponsor.token, quiz.quizId, `${base} home`)

  // The other one: a draft like livePublication's, set to 「只凭扫码或链接」 on the page.
  const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name: `${base} link`,
    regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
    endAt: new Date(now + 7 * 86_400_000).toISOString(), passScore: 1, budgetCap: 500, maxWinners: 5,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 2, reward: 20 }] })
  const linkOnly = saved.publicationId as string

  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).not.toHaveURL(/\/login/)
  await page.goto(`/sponsor/publications/${linkOnly}?section=audience`)
  await expect(page.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'audience')
  await expect(page.getByTestId('publication-placement-FEED').getByRole('radio')).toBeChecked()
  await page.getByTestId('publication-placement-LINK_ONLY').click()
  await expect(page.getByTestId('publication-placement-LINK_ONLY').getByRole('radio')).toBeChecked()
  // No estimate: the green panel says who can answer instead.
  await expect(page.getByTestId('audience-link-only')).toBeVisible()
  await expectAccessible(page, 'sponsor publication placement')
  await saveAndCheck(page)
  await expect(page.locator('[data-testid="check-recap-row"][data-section="audience"]'))
    .toContainText('Only by QR code or link')
  expect((await publicationOf(request, sponsor.token, linkOnly)).placement).toBe('LINK_ONLY')

  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId: linkOnly })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsor.token, linkOnly, 'APPROVE')
  await expect.poll(async () => (await publicationOf(request, sponsor.token, linkOnly)).status,
    { message: 'the publication is live', timeout: 60_000 }).toBe('LIVE')

  // S10q: the tag and 「二维码」 on its row only; S10qr shows its link.
  await page.goto('/sponsor/publications')
  const row = page.locator(`[data-testid="publication-row"][data-publication="${linkOnly}"]`)
  const other = page.locator(`[data-testid="publication-row"][data-publication="${listed}"]`)
  await expect(row.getByTestId('publication-link-only')).toHaveText('QR / link only')
  await expect(other).toBeVisible()
  await expect(other.getByTestId('publication-link-only')).toHaveCount(0)
  await expect(other.getByTestId('publication-qr')).toHaveCount(0)
  await row.getByTestId('publication-qr').click()
  const dialog = page.getByTestId('link-qr-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('link-qr-image')).toBeVisible()
  await expect(dialog.getByTestId('link-qr-link')).toHaveValue(new RegExp(`/taker/p/${linkOnly}$`))
  await expect(dialog.getByTestId('link-qr-name')).toHaveText(`${base} link`)
  await expectAccessible(page, 'sponsor link-only QR')
  await dialog.getByTestId('link-qr-close').click()
  await expect(dialog).toHaveCount(0)

  // A Taker: the home's search finds the one on the home and not the other; its link opens and starts it.
  const me = await taker(request, 'Lux')
  await signIn(page, '/taker/', me.email)
  await expect(page).not.toHaveURL(/\/login/)
  for (const id of [listed, linkOnly]) await untilLive(request, me.token, id)
  await searchHome(page, base)
  await expect(page.locator(`[data-testid="feed-card"][data-publication="${listed}"]`)).toBeVisible()
  await expect(page.locator(`[data-testid="feed-card"][data-publication="${linkOnly}"]`)).toHaveCount(0)
  await page.goto(`/taker/p/${linkOnly}`)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
})
