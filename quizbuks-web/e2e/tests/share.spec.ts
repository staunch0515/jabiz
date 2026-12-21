import type { APIRequestContext } from '@playwright/test'
import {
  address,
  
  expect,
  expectAccessible,
  linkIn,
  mailTo,
  PASSWORD,
  prepareQuizbuks,
  run,
  test,
  unique,
} from './support'
import { fundedSponsor } from './play'
import { reviewerFor } from './operators'

/**
 * A publication's share link (docs/quizbuks/plans/Q15-share-link.md): the sponsor copies it, a visitor opens it
 * without an account, sees the quiz, gives only an e-mail address, opens the mailed link, gives the country (and
 * accepts the terms in effect) and is back on the publication's page, able to start.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A live publication of one question, open to every region. */
async function sharedPublication(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Shared capitals', intro: null,
    timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Capital of France?', points: 1,
    options: [{ text: 'Paris', correct: true }, { text: 'Lyon' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Shared ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.min(sponsor.balance, 100) }],
  })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return { publicationId, name }
}

test('a visitor starts from a share link: one button to signing in by e-mail, and back to the quiz', async ({ page, request }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const shared = await sharedPublication(request)
  // The page may wait for the publication to go on.
  await expect.poll(async () => (await request.get('/api/public/queries/qb.public.publication', {
    params: { 'p.publicationId': shared.publicationId } })).json()
    .then((page) => page.items?.length ?? 0), { timeout: 60_000 }).toBe(1)

  await page.goto(`/taker/p/${shared.publicationId}`)
  await expect(page.getByRole('heading', { name: shared.name })).toBeVisible()
  await expectAccessible(page, 'share page')
  const email = address('shared')
  // ②c (v265): one full-width button to the sign-in page (㉞b), which keeps the way back here.
  await page.getByTestId('share-sign-in-start').click()
  await expect(page).toHaveURL(/\/taker\/login\?next=/)
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await expect(page.getByTestId('continue-link-sent')).toContainText(email)

  const mail = await mailTo(request, email, /sign-in link/i)
  const link = linkIn(mail.text, '/auth/email-link')
  expect(link.searchParams.get('to')).toBe(`/taker/p/${shared.publicationId}`)
  await page.goto(link.pathname + link.search)
  // A new address gives its name at the link before the account exists, on the welcome step (T3, board ㉟b; D84,
  // D91), the same after a share link: the name, where they live, the country the browser's (en-US); the terms in
  // effect are accepted here.
  await expect(page.getByTestId('welcome')).toBeVisible()
  await page.getByTestId('profile-name').fill('Mio')
  await expect(page.getByTestId('profile-country')).toContainText('United States')
  await expect(page.getByTestId('profile-cities')).toBeVisible()
  await page.getByTestId('profile-terms').click()
  await page.getByTestId('welcome-password-input').fill(PASSWORD)
  await expectAccessible(page, 'share welcome')
  await page.getByTestId('profile-save').click()

  await expect(page).toHaveURL(new RegExp(`/p/${shared.publicationId}$`))
  await expect(page.getByTestId('detail-start')).toBeVisible()

  // The name sponsors may see is the one given at the link, never the address.
  await page.goto('/taker/account/profile')
  await expect(page.getByTestId('profile-name')).toHaveValue('Mio')
})

test('an old link\'s ?lang= chooses nothing and leaves the address (Q59b, replaced by the rule of 2026-12-14)', async ({
  browser, request,
}) => {
  test.setTimeout(180_000)
  const shared = await sharedPublication(request)
  await expect.poll(async () => (await request.get('/api/public/queries/qb.public.publication', {
    params: { 'p.publicationId': shared.publicationId } })).json()
    .then((page) => page.items?.length ?? 0), { timeout: 60_000 }).toBe(1)
  // A browser in English, in the United States, that never opened the app, with a poster printed before 2026-12-14: its
  // ?lang=ja chooses nothing (the interface goes first by country, then only by the user's choice, and everything a
  // Taker sees follows it).
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } })
  await context.route('**/api/client/region', (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ country: 'US', mainlandChina: false, known: true }) }))
  const page = await context.newPage()
  await page.goto(`/taker/p/${shared.publicationId}?lang=ja`)
  await expect(page.getByRole('heading', { name: shared.name })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(new URL(page.url()).search).toBe('')
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language'))).not.toBe('ja')
  await expectAccessible(page, 'share page opened by a Japanese link')
  await context.close()
})
