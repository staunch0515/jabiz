import type { APIRequestContext } from '@playwright/test'
import { adminToken, expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'

/*
 * 2026-11-28 (the requester): the sponsor's row at the top of a start page and of a result has the sponsor's slogan
 * (their page's headline, "标语" in the console) under the name, not the word "Sponsor", and all of the row leads to
 * their mini site; the result has no block for the sponsor's page further down any more.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The sponsor's page, published through its review, with the given slogan; returns its handle. */
async function publishedPage(request: APIRequestContext, token: string, slogan: string) {
  const handle = `row-${unique('').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-20)}`
  await run(request, token, 'QB_SPONSOR_PAGE_SAVE', { handle, language: 'en', headline: slogan,
    website: 'https://example.com/shop' })
  const submitted = await run(request, token, 'QB_SPONSOR_PAGE_SUBMIT', {})
  if (submitted.status === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => (await request.get(`/api/public/queries/qb.public.sponsor-page?p.handle=${handle}`))
    .json().then((body) => (body.items ?? []).length), { message: 'the page is published', timeout: 30_000 }).toBe(1)
  return handle
}

/** A live publication of a one-question quiz of the sponsor's. */
async function livePublication(request: APIRequestContext, sponsor: { token: string; balance: number }, name: string) {
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: `${name} quiz`, timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which bread?', points: 1,
    options: [{ text: 'Rye', correct: true }, { text: 'None' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.floor(sponsor.balance / 4) }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

test('the start page and the result name the sponsor with their slogan, all of the row to their page', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const publicationId = await livePublication(request, sponsor, unique('Slogan run '))
  const me = await taker(request, 'Rin')
  await untilLive(request, me.token, publicationId)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/p/${publicationId}`)
  const row = page.getByTestId('detail-author')
  await expect(row.getByTestId('detail-sponsor-slogan')).toHaveText('Fresh bread daily')
  await expect(row).not.toContainText('Sponsor')
  await expectAccessible(page, 'app start page with the sponsor\'s slogan')
  // Anywhere on the row: the slogan itself leads to the mini site.
  await row.getByTestId('detail-sponsor-slogan').click()
  await expect(page).toHaveURL(new RegExp(`/taker/s/${handle}$`))

  // The result: the same row at its top, the quiz's name under it, no block for the sponsor's page further down.
  const started = await run(request, me.token, 'QB_ATTEMPT_START', { publicationId })
  await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers: [] })
  await page.goto(`/taker/result/${started.attemptId}`)
  const summary = page.getByTestId('result-summary')
  await expect(summary.getByTestId('detail-sponsor-slogan')).toHaveText('Fresh bread daily')
  await expect(summary.getByTestId('result-name')).toBeVisible()
  await expect(page.getByTestId('sponsor-visit')).toHaveCount(0)
  await expectAccessible(page, 'app result with the sponsor\'s slogan')
  await summary.getByTestId('detail-author').click()
  await expect(page).toHaveURL(new RegExp(`/taker/s/${handle}$`))
})
