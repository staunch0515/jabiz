import type { APIRequestContext } from '@playwright/test'
import {
  address,
  
  expect,
  expectAccessible,
  linkIn,
  mailTo,
  MERCHANT_MAIL,
  prepareQuizbuks,
  run,
  signIn,
  test,
  unique,
} from './support'
import { fundedSponsor, taker } from './play'
import { publicationOf } from './publishing'
import { reviewerFor } from './operators'

/**
 * Invitation-only publications (docs/quizbuks/plans/Q25-invitations.md): the sponsor publishes for a list of
 * addresses instead of regions, adds an address in the console and sends the invitations; the mail's link signs the
 * invitee in and opens the publication, which nobody else sees or starts; the answer is recorded on the list.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A live invited publication of one question, without regions. */
async function invitedPublication(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request)
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: 'Invited capitals', intro: null,
    timeLimitSec: 300 })
  const quizId = quiz.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Capital of France?', points: 1,
    options: [{ text: 'Paris', correct: true }, { text: 'Lyon' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const name = unique('Invited ')
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name, regions: [], audience: 'INVITED',
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
      { fromScore: 1, toScore: 1, reward: Math.min(sponsor.balance, 100) }],
  })
  const publicationId = saved.publicationId as string
  // Invitations leave through the sponsor's own mail server (Q29): the tests' Mailpit with STARTTLS and any login.
  const server = await run(request, sponsor.token, 'QB_MAIL_SERVER_SET', { host: 'localhost',
    port: MERCHANT_MAIL.smtpPort, tls: 'STARTTLS', username: 'sora', password: 'sora-mail-password-1',
    fromAddress: 'sora@example.com', fromName: 'Sora Co' })
  expect(server.verified, `the Sponsor's mail server: ${server.error}`).toBe(true)
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => (await publicationOf(request, sponsor.token, publicationId)).status,
    { timeout: 60_000 }).toBe('LIVE')
  return { sponsor, publicationId, name }
}

/**
 * The invitation mail, at the sponsor's own mail server (Q29): the job sends queued mail every minute, so this waits
 * longer than one mail usually takes.
 */
async function invitationMail(request: APIRequestContext, to: string) {
  let last: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await mailTo(request, to, /invites you/i, MERCHANT_MAIL.api)
    } catch (error) {
      last = error
    }
  }
  throw last
}

test('an invited address answers through its mailed link; nobody else sees the publication', async ({ page, request }) => {
  test.setTimeout(300_000)
  const { sponsor, publicationId, name } = await invitedPublication(request)
  const invitee = address('invitee')

  // Not listed, no public page, and a taker who is not invited cannot start it.
  const other = await taker(request, 'Noa')
  const refused = await request.post('/api/processes/QB_ATTEMPT_START/latest', {
    headers: { Authorization: `Bearer ${other.token}` }, data: { publicationId } })
  expect(refused.status()).toBe(422)
  expect(await refused.text()).toContain('QB_NOT_INVITED')
  const publicPage = await request.get('/api/public/queries/qb.public.publication',
    { params: { 'p.publicationId': publicationId } })
  expect(((await publicPage.json()).items ?? []).length).toBe(0)

  // The sponsor adds the address in the console and sends the invitations.
  await signIn(page, '/sponsor/', sponsor.email)
  // The console's session is set once the dashboard shows; a navigation before that lands on the sign-in page.
  await expect(page.getByTestId('today-status')).toBeVisible()
  // F-F3c: the audience is the audience tab's; its list is one row there, leading to the Takers' invitation lists
  // (Q119e, board S19b).
  await page.goto(`/sponsor/publications/${publicationId}/audience`)
  await expect(page.getByTestId('publication-view')).toBeVisible()
  await expect(page.getByTestId('summary-audience')).toHaveText('Invited e-mail addresses only')
  await page.getByTestId('publication-invitations').click()
  await expect(page).toHaveURL(new RegExp(`/sponsor/scholars/invitations\\?publication=${publicationId}$`))
  const invitations = page.getByTestId('invitations-page')
  await expect(invitations.getByTestId('invited-pub').filter({ hasText: name })).toHaveAttribute('aria-current', 'page')
  const add = invitations.getByTestId('invite-add')
  await add.getByTestId('invite-add-addresses').fill(`${invitee}\nnot-an-address`)
  await add.getByTestId('invite-add-submit').click()
  // The whole call is refused for the one bad address: nothing is added until it is fixed.
  await expect(add.getByRole('alert')).toContainText('not-an-address')
  await add.getByTestId('invite-add-addresses').fill(invitee)
  await add.getByTestId('invite-add-submit').click()
  await expect(invitations.getByTestId('invite-row')).toHaveCount(1)
  await expect(invitations.getByTestId('invite-row')).toHaveAttribute('data-status', 'ADDED')
  await expect(invitations.getByTestId('invite-sum-listed')).toContainText('1')
  await expectAccessible(page, 'sponsor invitations')
  await expect(add.getByTestId('invite-send')).toHaveText('Send invitations · 1')
  await add.getByTestId('invite-send').click()
  await expect(invitations.getByTestId('invite-row')).toHaveAttribute('data-status', /QUEUED|SENT/)

  // The invitee opens the mailed link: signed in with the address, back on the publication, able to start.
  const mail = await invitationMail(request, invitee)
  expect(mail.subject).toContain('Invited capitals')
  // From the sponsor's own address and server, never from the platform's.
  expect(mail.from).toContain('sora@example.com')
  await expect(request.get(`${process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'}/api/v1/search`,
    { params: { query: `to:"${invitee}"` } }).then((r) => r.json())).resolves.toMatchObject({ messages: [] })
  const link = linkIn(mail.text, '/auth/email-link')
  expect(link.searchParams.get('to')).toBe(`/taker/p/${publicationId}`)
  await page.context().clearCookies()
  await page.goto(link.pathname + link.search)
  // A new address gives its name at the link before the account exists (Q113f-2; platform D84).
  const finish = page.getByTestId('complete-sign-up')
  await expect(finish).toBeVisible()
  await page.getByTestId('complete-sign-up-name').fill('Invitee')
  await finish.locator('button[type="submit"]').click()
  await expect(page.getByTestId('welcome')).toBeVisible()
  await page.getByTestId('profile-terms').click()
  await page.getByTestId('profile-save').click()
  await expect(page).toHaveURL(new RegExp(`/p/${publicationId}$`))
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(page.getByTestId('detail-invited')).toBeVisible()
  await expectAccessible(page, 'invited publication')
  await page.getByTestId('detail-start').click()
  await expect(page.getByTestId('play-progress')).toContainText('Question 1 of 1 ·')
  await page.getByRole('radio', { name: 'Paris' }).click()
  await page.getByTestId('play-submit').click()
  await page.getByTestId('play-confirm').getByRole('button', { name: 'Submit answers' }).click()
  await expect(page.getByTestId('result-score')).toHaveText('1 / 1 points · passed')

  // The sponsor sees the answer on the list.
  await expect.poll(async () => {
    const rows = await request.post('/api/queries/qb.sponsor.invitations', {
      headers: { Authorization: `Bearer ${sponsor.token}` }, data: { params: { publicationId }, limit: 10 } })
    return ((await rows.json()).items ?? [])[0]?.status
  }, { timeout: 30_000 }).toBe('ANSWERED')
})
