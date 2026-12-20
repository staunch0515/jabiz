import { completeQuiz } from './content'
import { fundedSponsor } from './play'
import { livePublication } from './publishing'
import {
  expect,
  expectAccessible,
  linkIn,
  mailTo,
  PASSWORD,
  prepareQuizbuks,
  run,
  signIn,
  test,
  tokenOf,
  unique,
  openTakerSettings,
} from './support'

/*
 * A sponsor in the taker app (Q68, docs/quizbuks/plans/Q68-sponsor-in-app.md): a sponsor who also uses the app (the
 * same address, joined at the app's entry) finds their own account from the header, reads the figures of their
 * publication on, and pauses and resumes it; nothing that moves Kudos is there.
 */

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor reads their publication in the app and pauses and resumes it', async ({ page, request }) => {
  const sponsor = await fundedSponsor(request)
  const quiz = await completeQuiz(request, sponsor.token, { title: unique('In-app quiz ') })
  const name = unique('In the app ')
  await livePublication(request, sponsor.token, quiz.quizId, name)

  // The same address continues at the app (Q113f-2; platform D84): its mailed link joins it to the app's entry.
  const asked = await request.post('/api/auth/email-link', { data: { email: sponsor.email, entry: 'app', locale: 'en' } })
  expect(asked.status(), await asked.text()).toBe(202)
  const mail = await mailTo(request, sponsor.email, /link/i)
  const token = linkIn(mail.text, '/auth/email-link').searchParams.get('token')!
  const check = await request.post('/api/auth/email-link/check', { data: { token } })
  // A join link answers its address too (17zz35, D84): the page shows which account joins; since 17zz40 also
  // when and from which browser the link was asked for.
  const answer = await check.json()
  expect(answer).toMatchObject({ signUp: false, join: true, email: sponsor.email })
  expect(typeof answer.requestedAt).toBe('string')
  const joined = await request.post('/api/auth/email-link/confirm', { data: { token } })
  expect(joined.status(), await joined.text()).toBe(200)
  const app = await tokenOf(request, sponsor.email, PASSWORD, 'app')
  await run(request, app, 'QB_PROFILE_SAVE', { displayName: 'Sora', countryCode: 'JP', preferredCurrency: 'JPY' })

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', sponsor.email)
  await expect(page.getByTestId('home')).toBeVisible()
  // ⑦e (v289): the Sponsor account is in the menu only.
  await page.getByTestId('head-avatar').click()
  await page.getByTestId('drawer-my-sponsor').click()
  await expect(page).toHaveURL(/\/my-sponsor$/)
  await expect(page.getByTestId('my-sponsor-status')).toHaveAttribute('data-status', 'APPROVED')
  await expect(page.getByTestId('my-sponsor-figures')).toBeVisible()
  const row = page.getByTestId('my-sponsor-publication').filter({ hasText: name })
  await expect(row).toHaveAttribute('data-status', 'LIVE')
  await expect(row.getByTestId('my-sponsor-counts')).toContainText('Answered: 0')
  await expectAccessible(page, 'app Sponsor page')
  // F-F4: the settings have the way to the Sponsor's page too (the header's icon stays).
  await openTakerSettings(page)
  await page.getByTestId('account-menu-my-sponsor').click()
  await expect(page).toHaveURL(/\/my-sponsor$/)

  await row.getByTestId('my-sponsor-pause').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Pause' }).click()
  await expect(row).toHaveAttribute('data-status', 'PAUSED')
  await row.getByTestId('my-sponsor-resume').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Resume' }).click()
  await expect(row).toHaveAttribute('data-status', 'LIVE')

  // What moves Kudos stays in the console: the app's sign-in may not top up.
  const topUp = await request.post('/api/processes/QB_TOPUP_START/latest', {
    headers: { Authorization: `Bearer ${app}` }, data: { amount: 1000 },
  })
  expect(topUp.status()).toBe(403)
})
