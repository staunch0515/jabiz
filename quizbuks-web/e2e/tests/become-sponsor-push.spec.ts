import type { APIRequestContext, Page } from '@playwright/test'
import { boardShot } from './boards'
import { operatorWithLead, reviewerFor } from './operators'
import { fundedSponsor, taker } from './play'
import { boundPublicationOf, CAPITALS, operatorTree } from './tree'
import { expect, prepareQuizbuks, run, signIn, test } from './support'

/*
 * Q124 (boards ㉕+ ㉕+a ㉕+b ㉕+c ㉕+d ㉕+e ㉕+f ㉕+g, taker prototype v263) at 390 px in Chinese, for the pull request's
 * table: an operator's QR code (`/r/<code>`) before signing in (a stopped one: ㉕+c; one in use: the sign-in with ㉕+b's
 * card), the page with the code (㉕+) and without (㉕+a), a fail (㉕+f), a pass (㉕+d), the mailed sign-in link (㉕+e)
 * and a Sponsor already (㉕+g). The codes, the public template, the attempt and the result are the server's.
 *
 * The gate quiz is a controlled global parameter (`qb.become-sponsor.publication`): naming one here would make every
 * other test's Sponsor sign-up pass it first (the sign-up guard), so a quiz of this test stands in for it and the
 * App's template `qb.app.become-sponsor` is answered over the server's own answer for the gate's part only (gated, the
 * quiz, the attempt); the operator and the code come from the server. That the code decides the operator, the retries
 * and the pass record are BecomeSponsorIT's. The words and states are asserted in become/become-sponsor.test.tsx.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const NAME = { zh: '好好学习吧技能图', en: 'Platform skills' }

/** A quiz of three of {@link CAPITALS}, 怎样成为发起方, standing in for the gate quiz (a map's node, as the helper wants). */
async function standInQuiz(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request, '好好学习吧（样板）')
  const tree = await run(request, sponsor.token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: NAME })
  const saved = await run(request, sponsor.token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: NAME, nodes: [{ key: 'gate', name: { zh: '成为发起方', en: 'Become a Sponsor' },
      condition: { op: 'ALL', items: [{ passed: true }] } }] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, sponsor.token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, sponsor.token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  const nodeId = (saved.nodeIds as Record<string, string>).gate
  return (await boundPublicationOf(request, sponsor.token, String(tree.treeId), nodeId, '怎样成为发起方',
    { questions: 3, endInMs: 300 * 86_400_000 })).publicationId
}

/** The gate's part of `qb.app.become-sponsor` as the test has it; the rest is the server's answer. */
interface Gate {
  attemptId: string | null
  attemptStatus: string | null
  passed: boolean
  passedAt: string | null
  /** After the pass the page has no code: the operator the pass's code gave (the server's, read with the code). */
  operator?: Record<string, unknown>
  sponsorStatus?: string
}

async function asGate(page: Page, publicationId: string, gate: Gate) {
  await page.route(/\/api\/queries\/qb\.app\.become-sponsor(\?|$)/, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: Record<string, unknown>[] }
    const row = body.items?.[0] ?? {}
    body.items = [{ ...row, gated: true, publicationId, attemptId: gate.attemptId, attemptStatus: gate.attemptStatus,
      passed: gate.passed, passedAt: gate.passedAt, round: gate.attemptId ? 1 : null,
      ...(gate.passed ? gate.operator ?? {} : {}), ...(gate.sponsorStatus ? { sponsorStatus: gate.sponsorStatus } : {}) }]
    await route.fulfill({ response, json: body })
  })
}

/** Starts from the page, answers every question right or wrong, submits; the result leads back to the page. */
async function challenge(page: Page, gate: Gate, right: boolean) {
  const started = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_START/') && r.ok())
  await page.getByTestId('become-sponsor-start').click()
  const output = await (await started).json() as { output?: { attemptId?: string }; attemptId?: string }
  gate.attemptId = String(output.output?.attemptId ?? output.attemptId)
  gate.attemptStatus = 'IN_PROGRESS'
  for (let n = 1; n <= 3; n++) {
    await expect(page.getByTestId('play-progress')).toContainText(`第 ${n} 题 / 共 3 题`)
    const shown = (await page.getByTestId('play-question').textContent()) ?? ''
    const question = CAPITALS.find((candidate) => shown.includes(candidate.stem))!
    const saved = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_SAVE/') && r.ok())
    await page.getByRole('radio', { name: right ? question.right : question.wrong }).click()
    await saved
    if (n < 3) {
      const moved = page.waitForResponse((r) => r.url().includes('/api/processes/QB_ATTEMPT_SAVE/') && r.ok())
      await page.getByTestId('play-next').click()
      await moved
    }
  }
  // As the server will have it once submitted.
  gate.attemptStatus = 'SUBMITTED'
  gate.passed = right
  gate.passedAt = right ? new Date().toISOString() : null
  await page.getByTestId('play-submit').click()
  await page.getByTestId('play-confirm').getByRole('button', { name: '提交答案' }).click()
  // ㉕+d ㉕+f: the result of the gate quiz is the page of becoming a Sponsor.
  await expect(page).toHaveURL(/\/taker\/become-sponsor$/)
  await expect(page.getByTestId('become-sponsor-score')).toHaveAttribute('data-passed', String(right))
}

test('boards ㉕+ ㉕+a–㉕+g at 390 px (Q124)', async ({ page, browser, request, baseURL }) => {
  test.setTimeout(400_000)
  const quiz = await standInQuiz(request)
  const operator = await operatorWithLead(request, '东京学习推进社')
  const stopped = await run(request, operator.operatorToken, 'QB_OPERATOR_PUSH_CODE_ISSUE', { replace: false })
  const code = String((await run(request, operator.operatorToken, 'QB_OPERATOR_PUSH_CODE_ISSUE', { replace: true })).code)
  expect(code).not.toBe(String(stopped.code))
  // The helper makes the operator's name unique ("东京学习推进社 operator …"): the name as the public template has it.
  const pushed = await request.get(`/api/public/queries/qb.public.push-code?p.code=${code}&limit=1&count=false`)
  expect(pushed.status()).toBe(200)
  const operatorName = String((await pushed.json()).items[0].operatorName)
  expect(operatorName).toContain('东京学习推进社')

  // ㉕+c: a stopped code's link before signing in, answered by the public template.
  await page.goto(`/taker/r/${stopped.code}`)
  await expect(page.getByTestId('become-sponsor-stopped-title')).toHaveText('此链接已停用')
  await boardShot(page, '㉕+c BecomeSponsorStopped', 'BecomeSponsorStopped-390.png', { fullPage: true })

  // ㉕+b: the code in use leads to the sign-in, the code kept in the address.
  await page.goto(`/taker/r/${code}`)
  await expect(page).toHaveURL(new RegExp(`/taker/login\\?next=${encodeURIComponent(`/become-sponsor?op=${code}`)
    .replace(/[?]/g, '\\?')}`))
  const card = page.getByTestId('signin-become-sponsor')
  await expect(card).toContainText('登录后就能挑战')
  await expect(page.getByTestId('signin-become-sponsor-meta')).toContainText(operatorName)
  await boardShot(page, '㉕+b BecomeSponsorSignIn', 'BecomeSponsorSignIn-390.png', { fullPage: true })

  // ㉕+: signed in, the page with the code: the band and the operator are the server's.
  const first = await taker(request, '林')
  const failing: Gate = { attemptId: null, attemptStatus: null, passed: false, passedAt: null }
  await asGate(page, quiz, failing)
  await signIn(page, '/taker/', first.email)
  await page.goto(`/taker/become-sponsor?op=${code}`)
  await expect(page.getByTestId('become-sponsor-ref')).toContainText(operatorName)
  await expect(page.getByTestId('become-sponsor-rules')).toBeVisible()
  await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
  await boardShot(page, '㉕+ BecomeSponsorRef', 'BecomeSponsorRef-390.png', { fullPage: true })
  const operatorRow = await page.getByTestId('become-sponsor-operator').textContent()
  expect(operatorRow).toContain(`成为 ${operatorName} 的发起方`)

  // ㉖+: the settings' row to becoming a Sponsor, for one who is no Sponsor.
  await page.goto('/taker/settings')
  await expect(page.getByTestId('account-menu-become-sponsor')).toContainText('成为发起方')
  await expect(page.getByTestId('account-menu-my-sponsor')).toHaveCount(0)
  await boardShot(page, '㉖+ SettingsBecomeSponsor', 'SettingsBecomeSponsor-390.png', { fullPage: true })
  await page.goto(`/taker/become-sponsor?op=${code}`)
  await expect(page.getByTestId('become-sponsor-rules')).toBeVisible()

  // ㉕+f: all wrong.
  await challenge(page, failing, false)
  await expect(page.getByTestId('become-sponsor-gap')).toBeVisible()
  await boardShot(page, '㉕+f BecomeSponsorFailed', 'BecomeSponsorFailed-390.png', { fullPage: true })

  // ㉕+a: another person, in the App without a code.
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai', hasTouch: true })
  const other = await context.newPage()
  try {
    const second = await taker(request, '王')
    const passing: Gate = { attemptId: null, attemptStatus: null, passed: false, passedAt: null,
      operator: { operatorName, operatorReason: 'PUSH', operatorPlatform: false } }
    await asGate(other, quiz, passing)
    await signIn(other, '/taker/', second.email)
    await other.goto('/taker/become-sponsor')
    await expect(other.getByRole('heading', { level: 1 })).toHaveText('怎样成为发起方')
    await expect(other.getByTestId('become-sponsor-ref')).toHaveCount(0)
    await expect(other.getByTestId('become-sponsor-rules')).toBeVisible()
    await boardShot(other, '㉕+a BecomeSponsorApp', 'BecomeSponsorApp-390.png', { fullPage: true })

    // ㉕+d: all right.
    await challenge(other, passing, true)
    await expect(other.getByTestId('become-sponsor-mail')).toBeVisible()
    await boardShot(other, '㉕+d BecomeSponsorPassed', 'BecomeSponsorPassed-390.png', { fullPage: true })

    // ㉕+e: mailed. The server joins the Sponsor entry and mails only after a pass of the gate quiz it knows (the
    // parameter is not set here: the join stays closed, SponsorApplyGuard), so both are answered as they are then.
    // The join, the mail and its link are SponsorSignUpGateIT's.
    await other.route('**/api/auth/account/entries/sponsor/join', (route) => route.fulfill({ status: 204 }))
    await other.route('**/api/processes/QB_BECOME_SPONSOR_LINK_SEND/**',
      (route) => route.fulfill({ json: { output: {} } }))
    await other.getByTestId('become-sponsor-mail').click()
    await expect(other.getByTestId('become-sponsor-sent')).toContainText('已寄到')
    await boardShot(other, '㉕+e BecomeSponsorMailSent', 'BecomeSponsorMailSent-390.png', { fullPage: true })

    // ㉕+g: a Sponsor already.
    passing.sponsorStatus = 'PENDING'
    await other.goto(`/taker/become-sponsor?op=${code}`)
    await expect(other.getByTestId('become-sponsor-already')).toBeVisible()
    await boardShot(other, '㉕+g AlreadySponsor', 'AlreadySponsor-390.png', { fullPage: true })

    // ㉖+: a Sponsor's row is "发起方账户". The account is answered as a Sponsor's (the stand-in, as ㉕+g's status).
    await other.route(/\/api\/queries\/qb\.app\.my-sponsor(\?|$)/, (route) => route.fulfill({ json: { offset: 0,
      limit: 1, items: [{ company: '王的学习社', contactName: '王', avatar: null, reviewStatus: 'PENDING',
        approvedAt: null }] } }))
    await other.goto('/taker/settings')
    await expect(other.getByTestId('account-menu-my-sponsor')).toContainText('发起方账户')
    await expect(other.getByTestId('account-menu-become-sponsor')).toHaveCount(0)
    await boardShot(other, '㉖+ SettingsSponsorAccount', 'SettingsSponsorAccount-390.png', { fullPage: true })
  } finally {
    await other.unrouteAll({ behavior: 'ignoreErrors' })
    await context.close()
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})
