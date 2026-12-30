import type { APIRequestContext, Page } from '@playwright/test'
import { boardShot } from '../tests/boards'
import { totp } from '../tests/legal'
import { taker } from '../tests/play'
import { expect, linkIn, mailTo, PASSWORD, signIn, test } from '../tests/support'

/*
 * F-LAUNCH Q4 (docs/quizbuks/plans/impl/F-LAUNCH.md section 9): the application started on an empty database with the
 * sample handed to the requester (docs/quizbuks/first-launch-sample/, its end date moved by
 * tools/quizbuks/first-launch-e2e-config.sh) and no first administrator. Its content phase makes the operator, its
 * lead's Sponsor with the package's quiz, graph and publication, the official platform map with its official quizzes
 * and achievements, and names the map's nodes in the scholar and referral gates (the requester, 2026-12-13). A Taker
 * answers the official quiz that makes them a Taker, and sees the official Sponsor's page and home (the avatar and
 * cover of the package, the requester 2026-12-15; the spring quiz was removed the same day). The lead (operator-lead,
 * whose roles make nobody an administrator, so no operator's confirmation is needed) sets a password from the mailed
 * invitation, signs in at /admin/ and binds a second factor, and once the job jabiz.first-launch has granted the
 * configured role (QB_OPERATOR alone, which /admin/ does not take: role-separated accounts) signs in at /operator/
 * and sees their operator; then signs in at /sponsor/, where the sign-in offers the join (platform D104), takes it and
 * is in the Sponsor app with the same account. Mail is read from the tests' Mailpit.
 *
 * Its own configuration (first-launch.config.ts): the main suite needs a first administrator, this one must have none.
 */

const HANDLE = 'official'
/** The official quiz on the platform map's node the scholar gate names: a new Taker answers it first. */
const SCHOLAR_QUIZ = '怎样成为学者'
/**
 * The names the Taker reads: the browser is in English and the sample is in Chinese, Japanese and English, so the
 * pages show its English (the official content offers every language of the app, the requester 2026-12-13).
 */
const SHOWN: Record<string, string> = { [SCHOLAR_QUIZ]: 'How to become a Learner' }
const OPERATOR = '官方运营'
const LEAD = 'operator-lead@example.com'
/** The platform's invitation in the account's language (the sample's accounts are in Chinese). */
const INVITATION = /设定密码/
const MAILPIT = (process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025').replace(/\/+$/, '')
/**
 * The sample's questions in English, as the Taker answers them, and the correct option of each (the questions and
 * options are shown shuffled).
 */
const ANSWERS: Record<string, string> = {
  'What are the people who answer quizzes on QuizBuks called?': 'Learners',
  'What can you do once you are a Learner?': "Take Sponsors' quizzes and collect the reward when you pass",
  'In how many ways can a reward come?': 'Four: Kudos paid by the platform, cash, collecting in a shop, and digital prizes',
  'How many times can one person challenge a quiz that pays Kudos or a prize?': 'Once',
  'While you answer, will "Ask the AI" help pick your answers?': 'No, it answers questions about using the app and never helps answer a quiz',
  "What can you do if you no longer want to see a Sponsor's content?": 'Block that Sponsor; a block always works',
}

/** A publication of the sample, once the content phase has put it live (503 until then). */
async function livePublication(request: APIRequestContext, name: string): Promise<string> {
  let id = ''
  await expect.poll(async () => {
    // Names come in the reader's interface language (the one rule): ask in Chinese, the sample's own language.
    const response = await request.get('/api/public/queries/qb.public.sponsor-page-publications',
      { params: { 'p.handle': HANDLE }, headers: { 'Accept-Language': 'zh' } })
    if (!response.ok()) return response.status()
    const items = ((await response.json()).items ?? []) as { publicationId: string; name: string }[]
    id = items.find((item) => item.name === name)?.publicationId ?? ''
    return id ? 'live' : 'not yet'
  }, { message: `the first launch puts the sample publication ${name} live`, timeout: 300_000, intervals: [2_000] })
    .toBe('live')
  return id
}

/**
 * The TOTP codes this test used, by time step: the server takes a code once, and allows a step of drift, so a new one
 * is taken from a step after every one used.
 */
const used: number[] = []
const step = (time: number) => Math.floor(time / 30_000)

async function freshCode(secret: string): Promise<string> {
  const last = Math.max(-1, ...used)
  const wait = (last + 1) * 30_000 - Date.now() + 500
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  used.push(step(Date.now()) + 1)
  return totp(secret)
}

/** Waits until the Taker has lit the node the scholar gate names (the lighting follows the pass by an event). */
async function untilScholar(request: APIRequestContext, token: string) {
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.app.platform-gates', {
      headers: { Authorization: `Bearer ${token}` }, data: { params: { at: new Date().toISOString() } },
    })
    if (!response.ok()) return response.status()
    const rows = ((await response.json()).items ?? []) as { gate: string; enabled: boolean; gateOpen: boolean }[]
    const scholar = rows.find((row) => row.gate === 'scholar')
    return scholar?.enabled && scholar.gateOpen ? 'lit' : 'not yet'
  }, { message: 'the official quiz lights the scholar node', timeout: 60_000, intervals: [1_000] }).toBe('lit')
}

/** Answers the publication's questions right, from its page, and checks the result. */
async function answer(page: Page, publicationId: string, name: string, count: number) {
  await page.goto(`/taker/p/${publicationId}`)
  await expect(page.getByTestId('detail-name')).toHaveText(SHOWN[name] ?? name)
  await page.getByTestId('detail-start').click()
  await expect(page).toHaveURL(/\/play\/[^/]+$/)
  for (let i = 1; i <= count; i++) {
    await expect(page.getByTestId('play-progress')).toContainText(`Question ${i} of ${count} ·`)
    const stem = (await page.getByTestId('play-question').innerText()).trim()
    const right = Object.entries(ANSWERS).find(([question]) => stem.includes(question))?.[1]
    expect(right, `a question of the sample: ${stem}`).toBeDefined()
    const saved = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_SAVE/') && r.ok())
    await page.getByRole('radio', { name: right, exact: true }).click()
    await saved
    if (i < count) await page.getByTestId('play-next').click()
  }
  await page.getByTestId('play-submit').click()
  await page.getByTestId('play-confirm').getByRole('button', { name: 'Submit answers' }).click()
  await expect(page).toHaveURL(/\/result\/[^/]+$/)
  await expect(page.getByTestId('result-score')).toHaveText(`${count} / ${count} points · passed`)
  await expect(page.getByTestId('result-score')).toHaveAttribute('data-passed', 'true')
}

/** Fills in and sends a sign-in page's password form (`/admin/login`, `/operator/login`). */
/**
 * Signs the lead in. Their account is in Chinese (the sample's), and since platform D99 the mailed links carry the
 * account's language (`ui=zh`), which the pages of this origin then keep as the person's choice: the lead's pages are
 * in Chinese, whatever the browser says.
 */
async function submitPassword(page: Page, userName: string) {
  await page.getByPlaceholder('用户名', { exact: true }).fill(userName)
  await page.getByPlaceholder('密码', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: '登录', exact: true }).click()
}

test('a first launch from the sample: a Learner answers, the lead accepts the invitation, sees the operator and joins /sponsor/', async ({
  browser, page, request,
}) => {
  test.setTimeout(600_000)
  // A Taker: the scholar gate is named, so the official quiz makes them a Taker (its node lit).
  const scholarQuiz = await livePublication(request, SCHOLAR_QUIZ)
  const me = await taker(request, 'Fumi')
  await signIn(page, '/taker/', me.email)
  await answer(page, scholarQuiz, SCHOLAR_QUIZ, 6)
  await untilScholar(request, me.token)
  // The official Sponsor's page and the home with the package's avatar and cover, for the pull request.
  // In the English interface, then the Japanese (the account's language is the interface's, D99).
  await page.setViewportSize({ width: 390, height: 844 })
  for (const language of ['en', 'ja'] as const) {
    const saved = await request.post('/api/auth/account/locale', { headers: { Authorization: `Bearer ${me.token}` },
      data: { locale: language } })
    expect(saved.ok()).toBeTruthy()
    await page.goto(`/taker/s/${HANDLE}`)
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The "···" (report, share) comes once the page knows one of its publications: wait for it (boards ㉑).
    await expect(page.getByTestId('sponsor-page-more')).toBeVisible()
    await boardShot(page, `official page (${language})`, `official-page-${language}-390.png`, { fullPage: true })
    if (language === 'en') {
      await page.goto('/taker/')
      await expect(page.getByTestId('feed-card').first()).toBeVisible()
      await boardShot(page, 'home (en)', 'official-home-en-390.png')
    }
  }

  // The lead: the invitation (sent once the content is in place), a password, the second factor, the roles.
  const lead = await browser.newContext()
  try {
    const desk = await lead.newPage()
    // The job runs every ten seconds here, at most once a lock's 30 seconds, from the end of the content phase.
    await expect.poll(async () => {
      const response = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${LEAD}"` } })
      const messages = response.ok() ? ((await response.json()).messages ?? []) as { Subject: string }[] : []
      return messages.some((m) => INVITATION.test(m.Subject))
    }, { message: 'the lead is invited', timeout: 180_000, intervals: [2_000] }).toBe(true)
    const invitation = await mailTo(request, LEAD, INVITATION)
    const link = linkIn(invitation.text, '/auth/invitation')
    expect(link.pathname).toBe('/admin/auth/invitation')
    // The link carries the account's language (D99): the page opens in Chinese in an English browser.
    expect(link.searchParams.get('ui')).toBe('zh')
    await desk.goto(link.pathname + link.search)
    await expect(desk.locator('html')).toHaveAttribute('lang', /^zh/)
    await desk.getByPlaceholder('新密码', { exact: true }).fill(PASSWORD)
    await desk.getByPlaceholder('再次输入新密码', { exact: true }).fill(PASSWORD)
    await desk.getByTestId('invitation').locator('button[type="submit"]').click()
    await expect(desk.getByTestId('invitation-state')).toBeVisible()
    await expect(desk.getByTestId('invitation-hint')).toHaveCount(0)

    // The waiting role asks for a second factor: the first sign-in binds it.
    await desk.goto('/admin/login')
    await submitPassword(desk, LEAD)
    await expect(desk.getByTestId('mfa-enroll')).toBeVisible()
    await desk.getByTestId('mfa-start').click()
    const secret = (await desk.getByTestId('mfa-secret').innerText()).trim()
    await desk.getByTestId('mfa-code').fill(await freshCode(secret))
    await desk.getByTestId('mfa-confirm').click()
    await desk.getByTestId('mfa-saved').click()
    // No second sign-in at /admin/: the lead's only configured role is QB_OPERATOR (role-separated accounts), which
    // the administration entry does not take, so once the job has granted it (within seconds of the binding) the
    // entry refuses them; the operators' entry is theirs.

    // Within a minute the job grants the configured roles: the operators' entry, which takes QB_OPERATOR and not the
    // waiting role, then asks for the second factor instead of refusing the account.
    await expect.poll(async () => {
      const response = await request.post('/api/auth/login', { data: { userName: LEAD, password: PASSWORD,
        entry: 'operator' } })
      return response.ok() ? (await response.json()).status : `HTTP ${response.status()}`
    }, { message: 'the lead holds QB_OPERATOR', timeout: 180_000, intervals: [5_000] }).toBe('MFA_REQUIRED')

    await desk.goto('/operator/login')
    await submitPassword(desk, LEAD)
    const deskCode = desk.locator('input[autocomplete="one-time-code"]')
    await deskCode.fill(await freshCode(secret))
    await deskCode.press('Enter')
    await expect(desk).not.toHaveURL(/\/login/)
    await desk.goto('/operator/qb/operator')
    const home = desk.getByTestId('operator-home')
    await expect(home).toContainText(OPERATOR)
    // The lead is the operator's own Sponsor.
    await expect(home.getByTestId('operator-own-sponsor')).toBeVisible()

    // ...who holds no Sponsor role yet (staging 2026-12-23: refused at /sponsor/ like a wrong password). Platform D104:
    // once the password and the code are right, the Sponsor app's sign-in offers the join, and the same account is in.
    await desk.goto('/sponsor/login')
    await expect(desk.locator('html')).toHaveAttribute('lang', /^zh/)
    const name = desk.getByTestId('login-user-name')
    const form = desk.locator('form').filter({ has: name })
    await name.fill(LEAD)
    await form.locator('input[type="password"]').fill(PASSWORD)
    await form.locator('button[type="submit"]').click()
    const sponsorCode = desk.locator('input[autocomplete="one-time-code"]')
    await sponsorCode.fill(await freshCode(secret))
    await sponsorCode.press('Enter')
    const join = desk.getByTestId('join-step')
    await expect(join.getByTestId('join-offer')).toHaveText('这个账号还不是发起方。加入后即可用同一账号登录。')
    await expect(desk.getByRole('heading', { name: '加入发起方', exact: true })).toBeVisible()
    await boardShot(desk, 'sponsor sign-in offers the join (zh)', 'sponsor-join-zh.png')
    await join.getByRole('button', { name: '加入并登录', exact: true }).click()
    await expect(desk).not.toHaveURL(/\/sponsor\/login/)
    // The first launch published the legal texts, so a lead who has accepted none lands on the consent prompt
    // (D-Q7-5); the shell is drawn only for the instant before the consents load, too short to assert on.
    await expect(desk.getByTestId('consent-gate')).toBeVisible()
    await desk.getByTestId('consent-accept').click()
    await expect(desk.getByTestId('shell-header')).toBeVisible()
  } finally {
    await lead.close()
  }
})
