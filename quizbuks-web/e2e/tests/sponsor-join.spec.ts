import { boardShot } from './boards'
import { contentAdmin } from './legal'
import { taker } from './play'
import { adminToken, expect, PASSWORD, prepareQuizbuks, rows, run, signIn, test, tokenOf, unique } from './support'

/*
 * An operator's own Sponsor joins the Sponsor app from the taker app (staging after the first launch, 2026-12-12):
 * `QB_OPERATOR_SAVE` makes the lead an approved Sponsor without the Sponsor role (no process grants it), so signing in
 * at /sponsor/ was refused (NO_ROLE). "My Sponsor account"'s own "Open … for Sponsors" now joins first, without a word
 * (they are a Sponsor already): the platform's join, which the sign-up guard lets an operator's own Sponsor through.
 */

const USERS = 'urn:jabiz:dataset:platform:SecUser'

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('an operator\'s lead opens the Sponsor app from My Sponsor account and can sign in there', async ({ page, request }) => {
  const name = 'Lead'
  const lead = await taker(request, name)
  const admin = await adminToken(request)
  const userId = String((await rows(request, admin, USERS, [{ field: 'userName', op: 'eq', value: lead.email }], 1))[0].id)
  const hq = await tokenOf(request, await contentAdmin(request), PASSWORD, 'admin')
  await run(request, hq, 'QB_OPERATOR_SAVE', { name: unique('Lead operator '), contactName: name,
    contactEmail: lead.email, leadUserId: userId })

  // Not joined: the Sponsor sign-in refuses the account.
  const refused = await request.post('/api/auth/login', { data: { userName: lead.email, password: PASSWORD, entry: 'sponsor' } })
  expect(refused.status()).toBeGreaterThanOrEqual(400)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', lead.email)
  await page.goto('/taker/my-sponsor')
  await expect(page.getByTestId('my-sponsor-status')).toHaveAttribute('data-status', 'APPROVED')
  const open = page.getByTestId('my-sponsor-console')
  await expect(open).toHaveText(/Open .+ for Sponsors/)
  await expect(page.getByTestId('my-sponsor')).not.toContainText(/apply|join/i)
  await boardShot(page, 'My Sponsor account, not joined yet', 'my-sponsor-join-390.png', { fullPage: true })

  // While joining: "Opening…", greyed. Refused: the page's own sentence in the hint's place, the button back.
  let answer!: (status: 'verify' | 'pass') => void
  const answered = new Promise<'verify' | 'pass'>((resolve) => { answer = resolve })
  await page.route('**/api/auth/account/entries/sponsor/join', async (route) => {
    if (await answered === 'pass') return route.continue()
    return route.fulfill({ status: 403, contentType: 'application/problem+json', body: JSON.stringify({
      title: 'Forbidden', status: 403, violations: [{ field: null, ruleCode: 'EMAIL_NOT_VERIFIED', message: '-' }] }) })
  })
  await open.click()
  await expect(page.getByRole('button', { name: 'Opening…' })).toBeDisabled()
  await boardShot(page, 'My Sponsor account, opening', 'my-sponsor-opening-390.png', { fullPage: true })
  answer('verify')
  await expect(page.getByTestId('my-sponsor-console-refused')).toHaveText(/verify your email address first/)
  await boardShot(page, 'My Sponsor account, refused', 'my-sponsor-refused-390.png', { fullPage: true })
  await page.unrouteAll({ behavior: 'wait' })

  await page.getByTestId('my-sponsor-console').click()
  await expect(page).toHaveURL(/\/sponsor\//)
  // Joined: the Sponsor sign-in takes the account; the same button is a plain link now.
  expect(await tokenOf(request, lead.email, PASSWORD, 'sponsor')).toBeTruthy()
  await page.goto('/taker/my-sponsor')
  await expect(page.getByTestId('my-sponsor-console')).toHaveText(/Open .+ for Sponsors/)
  await boardShot(page, 'My Sponsor account, joined', 'my-sponsor-joined-390.png', { fullPage: true })
})
