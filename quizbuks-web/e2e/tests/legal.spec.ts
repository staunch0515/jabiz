import { announceVersion, FAQ, legalAdmin, publishVersion, withdrawVersion } from './legal'
import {
  adminToken,
  consentsOf,
  expect,
  insert,
  PASSWORD,
  prepareQuizbuks,
  run,
  signIn,
  test,
  tokenOf,
  unique,
  verifiedUser,
  takerArea } from './support'
import { payoutSwitches } from './wallet'

/*
 * Terms, privacy and help (docs/quizbuks/plans/Q7-messages-legal.md, Q7b): anybody reads the help centre and the texts
 * in effect; a new taker accepts the terms on the welcome step; after a change of substance a taker accepts again on
 * signing in (a rewording asks nothing), and the server refuses money and contract actions until then.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('anybody reads the help centre and the texts in effect, never a question not published', async ({ page,
  request }) => {
  const admin = await adminToken(request)
  const shown = unique('How do I earn Kudos ')
  const hidden = unique('Draft question ')
  await insert(request, admin, FAQ, { audience: 'APP', category: 'REWARDS', question: { en: shown },
    answer: { en: 'Answer quizzes **right**.' }, seq: 1, published: true })
  await insert(request, admin, FAQ, { audience: 'ALL', category: 'REWARDS', question: { en: hidden },
    answer: { en: 'Not yet.' }, seq: 2, published: false })
  const sponsorOnly = unique('How do I top up ')
  await insert(request, admin, FAQ, { audience: 'SPONSOR', category: 'BILLING', question: { en: sponsorOnly },
    answer: { en: 'From the wallet.' }, seq: 1, published: true })

  await page.goto('/taker/help')
  await page.getByTestId('help-search').fill(shown)
  const entry = page.getByTestId('faq-entry').filter({ hasText: shown })
  await expect(entry).toBeVisible()
  // Board ㊲: a question opens its own page with its answer (Q122b).
  await entry.click()
  await expect(page).toHaveURL(/\/taker\/help\/q\/[^/]+$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(shown)
  await expect(page.getByTestId('faq-answer').locator('strong')).toHaveText('right')
  await page.goBack()
  await page.getByTestId('help-search').fill(hidden)
  await expect(page.getByTestId('help-empty')).toBeVisible()
  await expect(page.getByText(hidden)).toHaveCount(0)
  await page.getByTestId('help-search').fill(sponsorOnly)
  await expect(page.getByTestId('help-empty')).toBeVisible()
  // Signed out, "Still stuck? E-mail us" asks to sign in first.
  await expect(page.getByTestId('help-mail')).toHaveAttribute('href', /\/taker\/login\?next=%2Fhelp$/)

  // The help has no row of text links (Q122b2): the texts are rows of About.
  await expect(page.getByTestId('footer-rows')).toHaveCount(0)
  await page.goto('/taker/about')
  await page.getByTestId('about-row-terms').click()
  await expect(page).toHaveURL(/\/legal\/terms$/)
  await expect(page.getByTestId('legal-text')).toBeVisible()
  await expect(page.getByTestId('legal-body')).toContainText('TEST PLACEHOLDER')
  // English governs (2026-12-30): an English reader reads the governing text, with no note.
  await expect(page.getByTestId('legal-governing')).toHaveCount(0)

  await page.goto('/sponsor/help')
  await page.getByTestId('help-search').fill(sponsorOnly)
  await expect(page.getByTestId('faq-entry').filter({ hasText: sponsorOnly })).toBeVisible()
  await page.goto('/sponsor/legal/sponsor-terms')
  await expect(page.getByTestId('legal-text')).toBeVisible()

  // The drafts are never public: only the four public templates answer without a token.
  const draft = await request.post('/api/datasets/urn:jabiz:dataset:default:QbLegalDoc/query', { data: {} })
  expect(draft.status()).toBe(401)
  expect((await request.get('/api/public/queries/qb.admin.consents')).status()).toBe(404)
})

test('a new Learner accepts the terms in effect on the welcome step', async ({ page, request }) => {
  const email = await verifiedUser(request, 'app', 'Nao')
  await signIn(page, '/taker/', email)
  await expect(page).toHaveURL(/\/welcome$/)
  await expect(page.getByTestId('profile-save')).toBeDisabled()
  await page.getByTestId('profile-terms').click()
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('home')).toBeVisible()
  const token = await tokenOf(request, email, PASSWORD, 'app')
  expect((await consentsOf(request, token, ['TERMS_APP', 'PRIVACY'])).map((row) => row.mustAccept))
    .toEqual([false, false])
})

test('after a change of substance a Learner accepts again on signing in; a rewording asks nothing', async ({ page,
  request }) => {
  const email = await verifiedUser(request, 'app', 'Rio')
  const taker = await tokenOf(request, email, PASSWORD, 'app')
  // Registration's second step, accepting the texts in effect (the helper sends their versions).
  await run(request, taker, 'QB_PROFILE_SAVE', { displayName: 'Rio', countryCode: 'JP', preferredCurrency: 'JPY' })
  const { token: content } = await legalAdmin(request)

  await publishVersion(request, content, 'TERMS_APP', false, unique('wording '))
  await signIn(page, '/taker/', email)
  await expect(page.getByTestId('home')).toBeVisible()
  await expect(page.getByTestId('consent-gate')).toHaveCount(0)
  // Payout accounts are offered only while transfers (or bank withdrawals) are on (E-2).
  const restoreSwitches = await payoutSwitches(request, true)
  try {
    // T1 (⑯): Kudos, opened before the change (the page has read the texts already).
    await page.goto('/taker/wallet')
    await expect(page.getByTestId('wallet')).toBeVisible()
    await expect(page.getByTestId('consent-gate')).toHaveCount(0)

    const version = await publishVersion(request, content, 'TERMS_APP', true, unique('substance '))
    // Money and contracts wait (opening a payout account here), whatever the pages do.
    const refused = await request.post('/api/processes/QB_PAYOUT_ONBOARD/latest', {
      headers: { Authorization: `Bearer ${taker}`, 'Idempotency-Key': crypto.randomUUID() }, data: {} })
    expect(refused.status()).toBe(422)
    expect(await refused.text()).toContain('QB_CONSENT_REQUIRED')

    // The page read the texts before the change: the server's refusal brings the prompt up at once (review M3).
    await page.getByTestId('wallet-method').click()
    await page.getByTestId('payout-onboard').click()
    const gate = page.getByTestId('consent-gate')
    await expect(gate).toBeVisible()
    await expect(gate.getByTestId('consent-item-TERMS_APP')).toContainText(`version ${version}`)
    await expect(gate.getByTestId('consent-changes')).toContainText('Changed for the tests')
    await expect(takerArea(page, 'home')).toHaveCount(0)
    // ㊺c (Q122c): no box to tick, the button is the agreement.
    await page.getByTestId('consent-accept').click()
    await expect(gate).toHaveCount(0)
    await expect(page.getByTestId('payout-onboard')).toBeVisible()
    const after = await request.post('/api/processes/QB_PAYOUT_ONBOARD/latest', {
      headers: { Authorization: `Bearer ${taker}`, 'Idempotency-Key': crypto.randomUUID() }, data: {} })
    expect(await after.text()).not.toContain('QB_CONSENT_REQUIRED')
  } finally {
    await restoreSwitches()
  }
})

test('a version announced by mistake is withdrawn before it takes effect, and the pages say so', async ({ page,
  request }) => {
  const { token: content } = await legalAdmin(request)
  // A month ahead: well within the announcement horizon (qb.legal.max-announce-days, 180 by default).
  const later = new Date(Date.now() + 30 * 24 * 3600_000).toISOString()
  const announced = await announceVersion(request, content, 'COMMERCE_NOTICE', unique('mistake '), later)
  const withdrawn = await withdrawVersion(request, content, String(announced.versionId), 'Announced by mistake')
  expect(withdrawn.versionNo).toBe(announced.versionNo)

  // Read afterwards (the public answers are cached by the browser for a few minutes).
  await page.goto('/sponsor/legal/commerce')
  await expect(page.getByTestId('legal-history')).toBeVisible()
  await expect(page.getByTestId('legal-upcoming')).toHaveCount(0)
  const row = page.getByTestId(`legal-history-${announced.versionNo}`)
  await expect(row.getByTestId('legal-withdrawn')).toBeVisible()
  await row.getByRole('link').click()
  await expect(page.getByTestId('legal-withdrawn-note')).toBeVisible()
})
