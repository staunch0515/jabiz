import { expectAccessible as expectAccessibleWith, setAppearance } from '@jabiz/ui/testing/playwright'
import { test as base, expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'

/** One grey pixel: YouTube's picture of any video in the tests (`VIDEO_PICTURE`). */
const GREY_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC', 'base64')

/** YouTube's pictures of videos (the app's `videoPoster`), answered by the tests: no test reaches YouTube. */
export const VIDEO_PICTURE = 'https://i.ytimg.com/**'

/**
 * The country the server would find for a browser of this locale (`zh-CN` China, `ja-JP` Japan, else the United States).
 * The test machine's address has none, and since platform D99 a first visit takes its language from the country, not
 * from the browser: a test written for a Chinese or Japanese browser is a visitor from there. A test that routes the
 * region itself afterwards decides instead (the later route wins). Not the mainland: before D99 the region was
 * unknown, and the tests count on videos from YouTube; `foreign-video` routes the mainland itself.
 */
export async function regionOfLocale(context: BrowserContext, locale: string | undefined) {
  const country = locale?.startsWith('zh') ? 'CN' : locale?.startsWith('ja') ? 'JP' : 'US'
  await context.route('**/api/client/region', (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ country, mainlandChina: false, known: true }) }))
}

/**
 * Playwright's test, the region answered by the browser's locale (`regionOfLocale`), failing any test during which a
 * page reported a Content-Security-Policy violation: the server
 * sends each SPA's policy (docs/design/17-apps-and-branches.md section 3.2) and the pages must work within it. YouTube's
 * pictures of videos are answered with one grey pixel (the same every run, for the pixel baselines too).
 */
export const test = base.extend<{ contentSecurityPolicy: void; videoPictures: void; region: void }>({
  region: [
    async ({ context, locale }, use) => {
      await regionOfLocale(context, locale)
      await use()
    },
    { auto: true },
  ],
  videoPictures: [
    async ({ page }, use) => {
      await page.route(VIDEO_PICTURE, (route) => route.fulfill({ contentType: 'image/png', body: GREY_PIXEL }))
      await use()
    },
    { auto: true },
  ],
  contentSecurityPolicy: [
    async ({ page }, use) => {
      const violations: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error' && message.text().includes('Content Security Policy')) {
          violations.push(message.text())
        }
      })
      await use()
      expect(violations, 'Content-Security-Policy violations').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/** The first administrator (JABIZ_BOOTSTRAP_ADMIN_* on the server). */
export const ADMIN = {
  userName: process.env.E2E_ADMIN_USER ?? 'admin',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'admin-password-1',
}

/** Where the server's mail is caught (Mailpit's API). */
const MAILPIT = (process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025').replace(/\/+$/, '')

/**
 * The sponsors' own mail server of the tests (Q29): a Mailpit offering STARTTLS and taking any login, on this machine
 * (the application trusts a server on this machine only, JABIZ_MAIL_SENDERS_TRUST_ALL_FOR_TESTS). The console's form
 * names its SMTP port; the mail it receives is read through its API.
 */
export const MERCHANT_MAIL = {
  smtpPort: Number(process.env.E2E_MERCHANT_SMTP_PORT ?? '1026'),
  api: (process.env.E2E_MERCHANT_MAILPIT_URL ?? 'http://localhost:8026').replace(/\/+$/, ''),
}

/** The password of every account the tests register. */
export const PASSWORD = 'quizbuks-e2e-password-1'

/** A name no earlier run used: the tables only grow. */
export function unique(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 3).toString(36)}`
}

/** A fresh address of the tests' own. */
export function address(prefix: string): string {
  return `${unique(prefix)}@example.com`.toLowerCase()
}

/** Signs in at an entry through the API; returns the access token. */
export async function tokenOf(request: APIRequestContext, userName: string, password: string, entry = 'admin') {
  const response = await request.post('/api/auth/login', { data: { userName, password, entry } })
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()).accessToken as string
}

export const adminToken = (request: APIRequestContext) => tokenOf(request, ADMIN.userName, ADMIN.password)

const APP_KINDS = ['TERMS_APP', 'PRIVACY']
const SPONSOR_KINDS = ['TERMS_SPONSOR', 'PRIVACY']

/**
 * What a person accepts with a process (Q7b): registration's second step the takers' terms and the privacy policy,
 * an application the sponsors' terms and the privacy policy, at the versions in effect (as the pages send them).
 */
const ACCEPTED_WITH: Record<string, string[]> = { QB_PROFILE_SAVE: APP_KINDS, QB_SPONSOR_APPLY: SPONSOR_KINDS }

/** The money and contract actions the server refuses until the texts in effect are accepted (Q7b, Q7-2). */
const GATED: Record<string, string[]> = { QB_TOPUP_START: SPONSOR_KINDS, QB_PUBLICATION_SUBMIT: SPONSOR_KINDS,
  QB_PAYOUT_ONBOARD: APP_KINDS }

/** The caller's standing with the kinds (`qb.me.consents`): a row per kind in effect. */
export async function consentsOf(request: APIRequestContext, token: string, kinds: string[]) {
  const response = await request.post('/api/queries/qb.me.consents', {
    headers: { Authorization: `Bearer ${token}` },
    data: { params: { kinds, at: new Date().toISOString() } },
  })
  expect(response.status(), await response.text()).toBe(200)
  return ((await response.json()).items ?? []) as { kind: string; versionNo: number; mustAccept: boolean }[]
}

/**
 * Accepts the texts in effect the caller has not accepted yet, as the prompt after signing in does: the tests that
 * are not about consent act as people who accepted (a run may publish a new version between two tests).
 */
export async function acceptDue(request: APIRequestContext, token: string, kinds: string[]) {
  const due = (await consentsOf(request, token, kinds)).filter((row) => row.mustAccept)
  if (due.length === 0) return
  const response = await request.post('/api/processes/QB_CONSENT_ACCEPT/latest', {
    headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': crypto.randomUUID() },
    data: { items: due.map((row) => ({ kind: row.kind, versionNo: row.versionNo })) },
  })
  expect(response.status(), await response.text()).toBe(200)
}

/** The versions in effect a page shows with registration's second step or an application. */
async function withAcceptance(request: APIRequestContext, token: string, name: string,
  input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const kinds = ACCEPTED_WITH[name]
  if (!kinds || 'termsVersionNo' in input || input.acceptTerms === false) return input
  const rows = await consentsOf(request, token, kinds)
  if (rows.length === 0) return input
  const version = (kind: string) => rows.find((row) => row.kind === kind)?.versionNo ?? null
  return { ...input, acceptTerms: true, termsVersionNo: version(kinds[0]), privacyVersionNo: version('PRIVACY') }
}

/** Runs a process; returns its output. */
export async function run(request: APIRequestContext, token: string, name: string, input: Record<string, unknown>) {
  if (GATED[name]) await acceptDue(request, token, GATED[name])
  for (let superseded = 0; ; superseded++) {
    const response = await request.post(`/api/processes/${name}/latest`, {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': crypto.randomUUID() },
      data: await withAcceptance(request, token, name, input),
    })
    const text = await response.text()
    const next = name === 'APPROVAL_DECIDE' && response.status() === 422 && text.includes('is SUPERSEDED')
      && superseded < 3 ? await supersedingRequest(request, input.requestId) : null
    if (next) {
      input = { ...input, requestId: next }
      continue
    }
    expect(response.status(), `${name}: ${text}`).toBe(200)
    return (JSON.parse(text) as { output: Record<string, unknown> }).output
  }
}

/**
 * The pending request that took the place of a superseded one, or null. Once a test has switched the AI on, the
 * AI's name of a Sponsor's company in another language arrives moments after applying and asks for the review again
 * with it (three languages, package 2: QB_SPONSOR_COMPANY_NAME_FILL), so the request a test was given may be
 * superseded by the time it decides it; the reviewer decides the one now pending, as the review page would show.
 */
async function supersedingRequest(request: APIRequestContext, requestId: unknown): Promise<string | null> {
  const admin = await adminToken(request)
  const found = await request.get(`/api/datasets/${encodeURIComponent(APPROVAL_REQUESTS)}/entities/${
    encodeURIComponent(String(requestId))}`, { headers: { Authorization: `Bearer ${admin}` } })
  if (found.status() !== 200) return null
  const old = await found.json() as { attributes: Record<string, unknown> }
  const pending = await rows(request, admin, APPROVAL_REQUESTS, [
    { field: 'subject', op: 'eq', value: old.attributes.subject },
    { field: 'entityId', op: 'eq', value: old.attributes.entityId },
    { field: 'status', op: 'eq', value: 'PENDING' }], 1)
  return pending[0]?.id ?? null
}

const APPROVAL_REQUESTS = 'urn:jabiz:dataset:platform:SysApprovalRequest'

/** The rows of a dataset matching the filters. */
export async function rows(request: APIRequestContext, token: string, dataset: string,
  filters: Record<string, unknown>[], limit = 100) {
  const response = await request.post(`/api/datasets/${encodeURIComponent(dataset)}/query`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { filters, limit },
  })
  expect(response.status(), await response.text()).toBe(200)
  return ((await response.json()).items ?? []) as { id: string; version: number; attributes: Record<string, unknown> }[]
}

export async function insert(request: APIRequestContext, token: string, dataset: string, attributes: Record<string, unknown>) {
  const response = await request.post(`/api/datasets/${encodeURIComponent(dataset)}/commit`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { changes: [{ action: 'INSERT', attributes }] },
  })
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json())[0] as { id: string }
}

const ROLES = 'urn:jabiz:dataset:platform:SecRole'
const CONTROL_CHANGES = 'urn:jabiz:dataset:platform:SysControlChange'

/**
 * The role of the tests' second administrator, who publishes what QB_SETUP proposes (four eyes, decision D40). It
 * holds `control.publish` only and asks for no second factor; the server's administration accepts it because the
 * end-to-end job adds it to QB_ADMIN_ROLES. Test-only (docs/quizbuks/plans/QP-pages.md section 10).
 */
export const PUBLISHER_ROLE = 'QB_E2E_PUBLISHER'

async function publisherToken(request: APIRequestContext, admin: string): Promise<string> {
  const found = await rows(request, admin, ROLES, [{ field: 'roleCode', op: 'eq', value: PUBLISHER_ROLE }], 1)
  let roleId = found[0]?.id
  if (!roleId) {
    roleId = (await insert(request, admin, ROLES, { roleCode: PUBLISHER_ROLE, labels: { en: 'E2E publisher' },
      enabled: true })).id
    await insert(request, admin, 'urn:jabiz:dataset:platform:SecRolePermission', {
      roleId, permission: 'control.publish' })
  }
  const userName = unique('publisher')
  const created = await run(request, admin, 'SEC_USER_CREATE', { userName, displayName: 'E2E publisher',
    password: PASSWORD })
  await insert(request, admin, 'urn:jabiz:dataset:platform:SecUserRole', { userId: created.userId, roleId })
  return tokenOf(request, userName, PASSWORD)
}

/**
 * Sets a controlled business parameter with four eyes (decision D40): the administrator proposes, the tests' second
 * administrator publishes. The change stays (the tables only grow): only set what every later run may live with, or
 * remember what was there first and put it back after the test ({@link rememberParams}).
 */
export async function setControlledParam(request: APIRequestContext, paramKey: string, value: string,
  valueKind?: Record<string, unknown>) {
  const admin = await adminToken(request)
  // A parameter QB_SETUP does not create (F-S4b's gates and grant limit) is created with its kind the first time.
  const change = await run(request, admin, 'CONTROL_CHANGE_PROPOSE', { targetEntity: 'SysParam',
    values: { paramKey, value, ...(valueKind ? { valueKind } : {}) }, reason: 'End-to-end test' })
  await run(request, await publisherToken(request, admin), 'CONTROL_CHANGE_PUBLISH', { changeId: change.changeId })
}

/** A controlled parameter as it stands now: its value and kind, or none while nobody has set it. */
async function paramNow(request: APIRequestContext, admin: string, key: string) {
  const [found] = await rows(request, admin, 'urn:jabiz:dataset:platform:SysParam',
    [{ field: 'paramKey', op: 'eq', value: key }], 1)
  return found ? { value: String(found.attributes.value), kind: found.attributes.valueKind as Record<string, unknown> }
    : null
}

/**
 * Remembers controlled parameters a test has to change, and returns what puts them back (call it in a `finally` or an
 * `afterEach`): the value they had, or `absent` where nobody had set them (the platform reads those as closed). The
 * parameters are global, and the suite runs with one worker: no other test reads them meanwhile, and a test that
 * puts them back leaves the next tests what they would have found without it, in whatever order they run.
 */
export async function rememberParams(request: APIRequestContext, keys: { key: string; absent: string }[]) {
  // One after the other, with one session: the platform limits how many passwords it hashes at once.
  const admin = await adminToken(request)
  const before: { key: string; absent: string; was: Awaited<ReturnType<typeof paramNow>> }[] = []
  for (const { key, absent } of keys) before.push({ key, absent, was: await paramNow(request, admin, key) })
  return async () => {
    for (const { key, absent, was } of before) {
      await setControlledParam(request, key, was?.value ?? absent, was?.kind)
    }
  }
}

/**
 * Runs a scheduled job now, as an operator re-runs a scheduled time (platform 17zs, D77: `POST /api/jobs/{job}/runs`,
 * the administrator's `job.run`): its latest scheduled time again, waiting for the run to end. For a job of items the
 * items are selected from the data as it is now, so whatever is due now is done (an item done at that time before is
 * replayed); a test need not wait for the schedule (F-F13).
 */
export async function runJobNow(request: APIRequestContext, job: string) {
  const admin = await adminToken(request)
  const headers = { Authorization: `Bearer ${admin}` }
  const listed = await request.get('/api/jobs', { headers })
  expect(listed.status(), await listed.text()).toBe(200)
  const definition = ((await listed.json()) as { name: string; rerunTimes?: string[] }[]).find((j) => j.name === job)
  const scheduledTime = definition?.rerunTimes?.[0]
  expect(scheduledTime, `a time of ${job} to run again`).toBeTruthy()
  let requestSeqId = 0
  // 409 JOB_BUSY while a scheduled run holds the job's lock: asked again until it is free.
  await expect.poll(async () => {
    const asked = await request.post(`/api/jobs/${encodeURIComponent(job)}/runs`, {
      headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() },
      data: { scheduledTime, reason: 'End-to-end test' },
    })
    if (asked.status() === 202) requestSeqId = (await asked.json()).requestSeqId
    else expect(asked.status(), await asked.text()).toBe(409)
    return asked.status()
  }, { message: `${job} accepted to run`, timeout: 30_000, intervals: [1_000] }).toBe(202)
  let outcome: string | undefined
  await expect.poll(async () => {
    const runs = await request.get(`/api/jobs/${encodeURIComponent(job)}/runs?requestSeqId=${requestSeqId}`, { headers })
    expect(runs.status(), await runs.text()).toBe(200)
    outcome = ((await runs.json()) as { outcome?: string }[])[0]?.outcome
    return outcome !== undefined
  }, { message: `${job} ran`, timeout: 60_000, intervals: [500] }).toBe(true)
  expect(outcome, `${job}'s run`).toBe('SUCCEEDED')
}

/** F-S11: the country an address the address database does not know counts as (backend `QbParams`). */
export const REGION_UNKNOWN_IP_COUNTRY = 'qb.region.unknown-ip-country'

let prepared = false

/**
 * QuizBuks's initial data, as an operator sets it up (backend/quizbuks/CLAUDE.md section 7): the administrator runs
 * QB_SETUP (it adds only what never existed, so every run may do it), and a second administrator publishes what it
 * proposed (the business parameters and review rules). Once per test run.
 */
export async function prepareQuizbuks(request: APIRequestContext) {
  if (prepared) return
  const admin = await adminToken(request)
  await run(request, admin, 'QB_SETUP', {})
  // F-S11: the browser is on this machine, an address the platform does not know: it counts as the parameter says (mainland
  // China by default), which would keep every publication with a YouTube video from being answered. The tests' runs
  // count such an address as Japan; foreign-video.spec sets mainland China for its own checks and back.
  await run(request, admin, 'PARAM_SET', { key: REGION_UNKNOWN_IP_COUNTRY, value: 'JP' })
  // Page by page until none is left: QB_SETUP proposes more than one page (Q87 took it past 100), and a published
  // change leaves the filter, so each read starts again from the first page.
  let publisher: string | undefined
  for (let pass = 0; pass < 20; pass++) {
    const proposed = await rows(request, admin, CONTROL_CHANGES, [{ field: 'status', op: 'eq', value: 'PROPOSED' }])
    if (proposed.length === 0) break
    publisher ??= await publisherToken(request, admin)
    for (const change of proposed) {
      await run(request, publisher, 'CONTROL_CHANGE_PUBLISH', { changeId: change.id })
    }
  }
  // F-S4b: the default reward methods are empty after setup (a new Sponsor gets what a lit node opens); the tests
  // publish with the platform's Kudos, as before (backend RewardMethodsIT checks the empty default).
  await setControlledParam(request, 'qb.reward.default-methods', 'PLATFORM')
  // F-F10a: a run cut short while the Kudos reward switch was off (kudos-reward-ban.spec closes it for a moment) must
  // not leave it closed for the specs that publish with the platform's Kudos.
  const [kudos] = await rows(request, admin, 'urn:jabiz:dataset:platform:SysParam',
    [{ field: 'paramKey', op: 'eq', value: 'qb.reward.kudos.enabled' }], 1)
  if (kudos && String(kudos.attributes.value) !== 'true') {
    await setControlledParam(request, 'qb.reward.kudos.enabled', 'true')
  }
  // The terms and the privacy policy in effect, as before going live (Q7b); loaded when needed (it uses these helpers).
  await (await import('./legal')).termsInEffect(request)
  // F-S1: the default operator, without which nobody signs up as a sponsor.
  await (await import('./operators')).ensureDefaultOperator(request)
  prepared = true
}

interface MailSummary {
  ID: string
  Subject: string
  To: { Address: string }[]
}

/** The newest mail to an address whose subject matches, waiting for it to arrive (at the platform's Mailpit unless told). */
export async function mailTo(request: APIRequestContext, to: string, subject: RegExp,
  mailpit: string = MAILPIT): Promise<{ subject: string; text: string; from: string }> {
  let found: MailSummary | undefined
  await expect.poll(async () => {
    const response = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:"${to}"` } })
    if (!response.ok()) return false
    const messages = ((await response.json()).messages ?? []) as MailSummary[]
    found = messages.find((m) => subject.test(m.Subject))
    return !!found
  }, { message: `a mail to ${to} with a subject like ${subject}`, timeout: 30_000 }).toBe(true)
  const message = await request.get(`${mailpit}/api/v1/message/${found!.ID}`)
  expect(message.ok()).toBe(true)
  const body = await message.json()
  const from = body.From as { Name?: string; Address?: string } | undefined
  return { subject: body.Subject as string, text: `${body.Text ?? ''}\n${body.HTML ?? ''}`,
    from: `${from?.Name ?? ''} <${from?.Address ?? ''}>` }
}

/** The mails Mailpit holds for an address, newest first. */
export async function mailsTo(request: APIRequestContext, to: string, mailpit: string = MAILPIT): Promise<MailSummary[]> {
  const response = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:"${to}"` } })
  expect(response.ok()).toBe(true)
  return ((await response.json()).messages ?? []) as MailSummary[]
}

/** A mail's HTML as sent (to look at it as the reader sees it). */
export async function mailHtml(request: APIRequestContext, id: string, mailpit: string = MAILPIT): Promise<string> {
  const message = await request.get(`${mailpit}/api/v1/message/${id}`)
  expect(message.ok()).toBe(true)
  return (await message.json()).HTML as string
}

/** The first address in a mail that leads to `path` (`/auth/verify-email`), as a URL. */
export function linkIn(text: string, path: string): URL {
  const links = [...text.matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map((m) => m[0].replace(/&amp;/g, '&'))
  const link = links.find((candidate) => new URL(candidate).pathname.endsWith(path))
  expect(link, `a link to ${path} in:\n${text}`).toBeDefined()
  return new URL(link!)
}

/** Registers at an entry's sign-up page (`base` is the SPA's prefix: `/` or `/sponsor/`). */
export async function signUp(page: Page, base: string, email: string, name: string) {
  await page.goto(`${base}signup`)
  // By the field's name, not its placeholder: the app's open entry look (Q113f) labels the field inside its box.
  // The app names it "Email" (㉞2), the Sponsor pages keep the platform's "E-mail address".
  await page.getByLabel(/^(E-mail address|Email)$/).fill(email)
  await page.getByLabel('Your name', { exact: true }).fill(name)
  // The Sponsor console names it "Password" (17zz42, board S1b); the app "New password".
  await page.getByLabel('New password', { exact: true }).or(page.getByLabel('Password', { exact: true })).fill(PASSWORD)
  // The Sponsor console asks for the password once (Q119h, board S1b).
  const repeat = page.getByLabel('Repeat the new password', { exact: true })
  if (await repeat.count()) await repeat.fill(PASSWORD)
  await page.getByRole('button', { name: 'Create the account' }).click()
  await expect(page.getByTestId('sign-up-sent')).toBeVisible()
}

/** Opens the mailed verification link (it must lead to the entry's own front end) and verifies the address. */
export async function verifyByMail(page: Page, email: string, base: string) {
  const mail = await mailTo(page.request, email, /verify|confirm|address/i)
  const link = linkIn(mail.text, '/auth/verify-email')
  expect(link.pathname).toBe(`${base}auth/verify-email`)
  await page.goto(link.pathname + link.search)
  await page.getByTestId('verify-start').click()
  // An account that registered itself confirms with its password that whoever reads the mailbox registered it
  // (decision D36 item 3).
  await expect(page.getByTestId('verify-password-hint')).toBeVisible()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Verify my address' }).click()
  await expect(page.getByTestId('verify-state').locator('[data-state]')).toHaveAttribute('data-state', 'done')
}

/**
 * A user who registered at an entry and verified the address through the mailed link, both through the API (for
 * tests about what comes after). Returns the address; the password is {@link PASSWORD}. A Sponsor's account is in
 * `locale`, the language of their mail and of the pages its links open (D99).
 */
export async function verifiedUser(request: APIRequestContext, entry: 'app' | 'sponsor', name: string,
  locale: 'zh' | 'ja' | 'en' = 'en') {
  if (entry === 'app') return takerWithPassword(request, name)
  const email = address(entry)
  const registered = await request.post('/api/auth/register', {
    data: { email, password: PASSWORD, displayName: name, locale, entry },
  })
  expect(registered.status(), await registered.text()).toBe(202)
  const mail = await mailTo(request, email, /verify|confirm|address|验证你的邮箱|メールアドレス/i)
  const token = linkIn(mail.text, '/auth/verify-email').searchParams.get('token')!
  const check = await request.post('/api/auth/verify-email/check', { data: { token } })
  expect(check.status(), await check.text()).toBe(200)
  const body = (await check.json()).passwordRequired ? { token, password: PASSWORD } : { token }
  const verified = await request.post('/api/auth/verify-email', { data: body })
  expect(verified.status(), await verified.text()).toBeLessThan(300)
  return email
}

/**
 * A Taker who signed up the one way the app has (Q113f-2; platform D84): "continue" with the address, the mailed link,
 * and the name and the password on finishing (board ㉟b2, platform D101). Verified; the password is {@link PASSWORD}.
 * Returns the address.
 */
export async function takerByLink(request: APIRequestContext, name: string, email = address('app')) {
  const asked = await request.post('/api/auth/email-link', { data: { email, entry: 'app', locale: 'en' } })
  expect(asked.status(), await asked.text()).toBe(202)
  const mail = await mailTo(request, email, /link/i)
  const token = linkIn(mail.text, '/auth/email-link').searchParams.get('token')!
  const opened = await request.post('/api/auth/email-link/confirm', { data: { token, displayName: name, locale: 'en',
    password: PASSWORD } })
  expect(opened.status(), await opened.text()).toBe(200)
  return email
}

/**
 * A Taker the tests that sign in on the page use: since board ㉟b2 (platform D101) the link's sign-up sets the
 * password, so this is {@link takerByLink} (it was that plus "forgot your password"). Returns the address; the
 * password is {@link PASSWORD}.
 */
export async function takerWithPassword(request: APIRequestContext, name: string) {
  return takerByLink(request, name)
}

/**
 * Makes the page see its account as one that never set a password (㉙b, ㉖e). Since board ㉟b2 every link sign-up sets
 * one; accounts without come from Google / Facebook / LINE (no identity provider in the test system) or from before
 * ㉟b2, so the account's own answer (`/api/auth/me`) says so here; everything else is the server's.
 */
export async function withoutPassword(page: Page) {
  await page.route('**/api/auth/me', async (route) => {
    const answer = await route.fetch()
    if (!answer.ok()) return route.fulfill({ response: answer })
    return route.fulfill({ response: answer, json: { ...(await answer.json()), passwordSet: false,
      passwordChangedAt: null } })
  })
}

/**
 * Signs in on an entry's own sign-in page and waits until the sign-in has landed (the page has left the sign-in page),
 * so that what the test opens next is opened signed in. A page opened while the sign-in was still on its way was
 * opened signed out: each test used to wait for it on its own, and one that did not failed now and then.
 */
export async function signIn(page: Page, base: string, email: string) {
  await submitSignIn(page, base, email)
  // The entries' prefixes (`/taker/`, `/sponsor/`) are plain paths: nothing in them to escape.
  await expect(page).not.toHaveURL(new RegExp(`${base}login(?:[?#]|$)`))
}

/**
 * Fills in and sends the sign-in form without waiting for its outcome: for a test of a sign-in that is refused (or
 * held at another step), which stays on the sign-in page.
 */
export async function submitSignIn(page: Page, base: string, email: string) {
  await page.goto(`${base}login`)
  await keepShownLanguage(page)
  await fillSignIn(page, email)
}

/**
 * The tests' accounts are registered through the API in English, and since platform D99 a signed-in account's
 * language wins over the country's guess. A test's browser language is the language its person chose before signing
 * in (a test that chose one on the page keeps it), which D99 saves to the account at this sign-in: a Chinese browser
 * routed to China, and an English one routed there (`foreign-video`), each read their own.
 */
async function keepShownLanguage(page: Page) {
  await page.waitForFunction(() => localStorage.getItem('jabiz.language.source') !== null, null, { timeout: 5_000 })
    .catch(() => undefined)
  const changed = await page.evaluate(() => {
    if (localStorage.getItem('jabiz.language.source') === 'choice') return false
    const browser = navigator.language.slice(0, 2)
    const language = ['zh', 'ja', 'en'].includes(browser) ? browser : 'en'
    const shown = localStorage.getItem('jabiz.language')
    localStorage.setItem('jabiz.language', language)
    localStorage.setItem('jabiz.language.source', 'choice')
    return shown !== language
  })
  if (changed) await page.reload()
}

/** Fills in and sends the sign-in form of the page already open (a sign-in the app led to, `/login?next=…`). */
export async function fillSignIn(page: Page, email: string) {
  // The app has one "continue" (Q113f-2): the address, then the password. This device "signed in with a password
  // last" (only the way is kept, never the address), so no link is mailed, as for a returning Taker.
  if (await page.getByTestId('continue-email').or(page.getByTestId('login-user-name')).first()
    .getAttribute('data-testid') === 'continue-email') {
    await page.evaluate(() => window.localStorage.setItem('jabiz.signInMethod.app', 'password'))
    await page.getByTestId('continue-email').fill(email)
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await page.getByTestId('continue-password').fill(PASSWORD)
    await page.getByTestId('continue-password-step').locator('form button[type="submit"]').click()
    return
  }
  // The app and the console ask for the address (Q50); in Chinese a mailed link comes first, so the fields are found
  // by the password form they belong to, in any interface language.
  const name = page.getByTestId('login-user-name')
  const form = page.locator('form').filter({ has: name })
  await name.fill(email)
  await form.locator('input[type="password"]').fill(PASSWORD)
  await form.locator('button[type="submit"]').click()
}

/**
 * Opens an area of the Sponsor app (F-F3; Q119a: the six areas of the top row, `company` the pages under the Sponsor's
 * name, `sponsor/src/shell/areas.ts`), then one of its tabs (`page-tab-<tab>`) and one of the tab's views
 * (`page-view-<view>`). On a phone the areas are in the drawer at the top left. The money's accounts have no view row
 * (Q119f, board S25): their `wallet`, `account` and `ai` open from the card's "details".
 */
export async function openArea(page: Page, area: string, tab?: string, view?: string) {
  const avatar = page.getByTestId('avatar-menu-open')
  // Signed in just now, the frame may not be drawn yet: wait for the name's menu, there at every width.
  await expect(avatar).toBeVisible()
  if (area === 'company') {
    await avatar.click()
    await page.getByTestId(`name-menu-${tab ?? 'profile'}`).click()
  } else {
    // Q119w: chosen by the width, not by what is drawn: just after a resize the frame may still show the other layout
    // (it follows the width a render later), so the drawer's button may be about to go (CI a11y: 90 s on a gone button).
    if ((page.viewportSize()?.width ?? PHONE_BREAKPOINT) >= PHONE_BREAKPOINT) {
      await page.getByTestId(`menu-${area}`).click()
    } else {
      await page.getByTestId('shell-drawer-open').click()
      await page.getByTestId('shell-drawer').getByTestId(`drawer-${area}`).click()
    }
    if (tab) await page.getByTestId(`page-tab-${tab}`).click()
  }
  if (view && area === 'money' && tab === 'accounts') {
    // The accounts' detail pages have no entry on the accounts page (board S25 draws none): opened by their address.
    await page.goto(`/sponsor/money/${view}`)
  } else if (view) {
    await page.getByTestId(`page-view-${view}`).click()
  }
}

/** Narrower than this the Sponsor app's frame is a phone's, its areas in the drawer (`useIsMobile` of @jabiz/ui). */
const PHONE_BREAKPOINT = 768

/**
 * Searches the Sponsor's publications by name and waits until the rows shown are the search's (Q119w): the list asks
 * after a pause in the typing and keeps what it showed meanwhile, saying it is busy. A menu opened before would close.
 */
export async function searchPublications(page: Page, text: string) {
  await page.getByTestId('publication-search').fill(text)
  await expect(page.getByTestId('publication-results')).toHaveAttribute('aria-busy', 'false')
}

/** The five areas of the taker app (F-F4). */
export type TakerArea = 'home' | 'search' | 'history' | 'messages' | 'scan' | 'me'

/**
 * The frame's entry for an area of the taker app (Q113 §9.2): the four of the bottom menu on a phone and of the left
 * column on a wide screen (the page draws both and shows one by the width); scanning is the floating button of a
 * phone's first-level page and the left column's main button; "Me" is the left column's, on a phone the drawer's
 * (use {@link openTakerArea}).
 */
export function takerArea(page: Page, area: TakerArea) {
  if (area === 'scan') return page.locator('[data-testid="page-fab"]:visible, [data-testid="side-rail-scan"]:visible')
  // T5: the left column carries ⑭'s rows; "Me" is its 主页 row.
  if (area === 'me') return page.locator('[data-testid="side-rail-row-me"]:visible')
  return page.locator(`[data-testid="bottom-bar-${area}"]:visible, [data-testid="side-rail-${area}"]:visible`)
}

/**
 * ③ ③b ③c have no bottom menu (board check 2026-12-08): a taker leaves a result by the back gesture; a test goes to
 * the home, whose menu and avatar lead on.
 */
export async function leaveResult(page: Page) {
  if (!/\/taker\/result\//.test(page.url()) || await takerArea(page, 'home').count() > 0) return
  await page.goto('/taker/')
  await expect(page.getByTestId('home')).toBeVisible()
}

/**
 * Goes to an area as a taker does: its entry; on a phone "Me" through the avatar's drawer, and scanning from the
 * home's floating button when the page shown is one under another (it has none).
 */
export async function openTakerArea(page: Page, area: TakerArea) {
  await leaveResult(page)
  const entry = takerArea(page, area)
  if (await entry.count() > 0) return entry.first().click()
  if (area === 'scan') {
    await takerArea(page, 'home').click()
    return takerArea(page, 'scan').click()
  }
  if (area === 'me') {
    if (await page.getByTestId('head-avatar').count() === 0) await takerArea(page, 'home').click()
    await page.getByTestId('head-avatar').click()
    return page.getByTestId('drawer-me').click()
  }
  return entry.click()
}

/**
 * Opens the drawer from the avatar. A drawer just followed to a page is still fading out (`data-state="closed"`) for a
 * moment, and a tap on the avatar then is lost with it (seen locally coming back to the home from ⑮): wait until it is
 * gone, and tap again if the drawer still does not open.
 */
async function openTakerDrawer(page: Page) {
  await expect(page.locator('[role="dialog"][data-state="closed"]')).toHaveCount(0)
  await expect(async () => {
    if (await page.locator('[role="dialog"][data-state="open"]').count() === 0) await page.getByTestId('head-avatar').click()
    await expect(page.getByTestId('drawer-settings')).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
}

/**
 * Opens a row of the taker app's drawer (⑭; T1: Kudos is the drawer's `kudos`, sharing its `share`) from the home on a
 * phone; a wide screen has no drawer and these rows no entry of the left column: their address.
 */
export async function openTakerDrawerRow(page: Page, row: 'kudos' | 'share', path: string) {
  await leaveResult(page)
  if (await page.getByTestId('head-avatar').count() === 0 && await takerArea(page, 'home').isVisible()) {
    await takerArea(page, 'home').click()
  }
  if (await page.getByTestId('head-avatar').isVisible().catch(() => false)) {
    await openTakerDrawer(page)
    return page.getByTestId(`drawer-${row}`).click()
  }
  return page.goto(`/taker${path}`)
}

/**
 * Opens the taker app's settings (Q113d-2): the drawer's "Settings" on a phone (from the home, which has the avatar);
 * a wide screen has no drawer, and the settings no entry of the left column: its address.
 */
export async function openTakerSettings(page: Page) {
  await leaveResult(page)
  if (await page.getByTestId('head-avatar').count() === 0 && await takerArea(page, 'home').isVisible()) {
    await takerArea(page, 'home').click()
  }
  if (await page.getByTestId('head-avatar').isVisible().catch(() => false)) {
    await openTakerDrawer(page)
    await page.getByTestId('drawer-settings').click()
  } else {
    await page.goto('/taker/settings')
  }
  await expect(page.getByTestId('me-settings')).toBeVisible()
}

/** Signs out of the taker app: the drawer, then the button at the bottom of it (Q113 §9.2). */
export async function signOutTaker(page: Page) {
  await leaveResult(page)
  if (await page.getByTestId('head-avatar').count() === 0) await takerArea(page, 'home').click()
  await page.getByTestId('head-avatar').click()
  await page.getByTestId('drawer-sign-out').click()
}

/** Signs out of the Sponsor app from the avatar menu at the top right (F-F3). */
export async function signOutSponsor(page: Page) {
  await page.getByTestId('avatar-menu-open').click()
  await page.getByTestId('sign-out').click()
}

/** Clears the browser's sessions, so that the next {@link signIn} on the same entry shows its form again. */
export async function signOut(page: Page) {
  await page.context().clearCookies()
  await page.evaluate(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
}

/**
 * No WCAG 2.2 A/AA violations on the page as it is now, once its animations have settled (soft: every page of a test
 * is checked): the platform's check (`@jabiz/ui/testing/playwright`, ROADMAP 16v-1), asserted with this run's
 * `expect`.
 */
export async function expectAccessible(page: Page, name: string) {
  // Scrolled down, the taker app's bottom menu is faded to 0.3 on its way out (Q113 §9.1a, as on x.com): a passing
  // state of the scrolling, which axe would read as text too faint. The page is checked with its frame shown (at the
  // top), then put back where it was.
  const at = await page.evaluate(() => {
    const y = window.scrollY
    if (y > 0) window.scrollTo(0, 0)
    return y
  })
  if (at > 0) {
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[data-slot="bottom-bar"]')]
      .every((bar) => getComputedStyle(bar).opacity === '1')), { message: 'the bottom menu is shown' }).toBe(true)
  }
  await expectAccessibleWith(page, name, { expect })
  if (at > 0) await page.evaluate((y) => window.scrollTo(0, y), at)
}

/**
 * Both appearances pass axe on the page as it is now (the page is left in the light one). `setAppearance` only
 * chooses for the pages loaded from then on (an init script), so the page in front is switched at once too, as its
 * appearance provider does it (the `dark` class of <html>); without that the second check would be of the light page.
 */
export async function accessibleInBoth(page: Page, name: string) {
  for (const appearance of ['light', 'dark'] as const) {
    await setAppearance(page, appearance)
    await setDark(page, appearance === 'dark')
    await expectAccessible(page, `${name} (${appearance})`)
  }
  await setDark(page, false)
  await setAppearance(page, 'light')
}

/** Chooses the appearance before any page loads (the platform keeps it in localStorage as `jabiz.appearance`). */
export { setAppearance }

/**
 * Switches the dark appearance as the appearance provider does (the `dark` class of <html>), with transitions off so a
 * picture or a check never catches colours half-way (#924 round 2: a dark button caught mid-fade looked disabled).
 */
export async function setDark(page: Page, dark: boolean) {
  await page.evaluate((on) => {
    if (!document.getElementById('e2e-still')) {
      const style = document.createElement('style')
      style.id = 'e2e-still'
      style.textContent = '*, *::before, *::after { transition: none !important }'
      document.head.append(style)
    }
    document.documentElement.classList.toggle('dark', on)
    void getComputedStyle(document.body).color
  }, dark)
}
