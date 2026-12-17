import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { operatorWithLead, reviewerFor, signInOperatorDesk, sponsorOfOperator } from './operators'
import { expect, expectAccessible, prepareQuizbuks, run, setAppearance, signIn, test, unique } from './support'

/*
 * Boards S30–32 (sponsor canvas 1797166659-0d83, Q125b): 「发起方资料 › 奖励方式与功能」 on the real pages. The Sponsor
 * applies for AI on the page; their operator opens cash with the most per attempt and sends 提供权益 back with a reason
 * (O2's two calls, through the API here: O2's own walk is feature-applications-boards.spec.ts); the Sponsor reads each
 * state, applies again, and the screenshots at 390 and 1280 px, light and dark, are kept for the pull request's table.
 * The words and states are the unit tests' (company.test.tsx); the rules are the backend's SponsorFeatureApplyIT.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Tokyo' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const row = (page: Page, feature: string) => page.getByTestId(`company-method-${feature}`)
const state = (page: Page, feature: string) => page.getByTestId(`company-method-${feature}-state`)

test('S30–32 a Sponsor applies, reads the operator\'s decisions and applies again', async ({ page, request }) => {
  test.setTimeout(240_000)
  const operator = await operatorWithLead(request, 'Fap', 'zh')
  const made = await sponsorOfOperator(request, operator, 'Lin', unique('云岭茶舍 '))
  const reviewer = await reviewerFor(request, made.token)

  // Cash opened with the most per attempt (「开通」: the limit, then the approval of the request that binds it).
  const cash = await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'SPONSOR_CASH', rulesRead: true,
    note: '年底想办一次茶园摄影比赛，前三名给现金奖励。' })
  const limited = await run(request, reviewer, 'QB_SPONSOR_FEATURE_LIMIT_SET', { featureRowId: cash.featureRowId,
    cashLimit: '300' })
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: limited.approvalRequestId, decision: 'APPROVE' })
  // 提供权益 sent back with a reason.
  const provider = await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'BENEFIT_PROVIDER',
    rulesRead: true })
  const reason = '公开主页上还没有可以提供的商品，先在「商品」里加好再申请。'
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: provider.approvalRequestId, decision: 'REJECT', reason })

  await page.setViewportSize({ width: 1280, height: 1000 })
  await signIn(page, '/sponsor/', made.email)
  await page.goto('/sponsor/company')
  // S0i: how applying works is behind the heading's ⓘ.
  await page.getByTestId('company-methods-how').hover()
  await expect(page.getByTestId('company-methods-how-bubble')).toContainText('一般一个工作日，结果也寄邮件给你')
  await page.mouse.move(0, 0)
  // The decisions arrive with the events: read again until both are there.
  await expect(async () => {
    await page.reload()
    await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 300/, { timeout: 2_000 })
    await expect(state(page, 'BENEFIT_PROVIDER')).toHaveText(/^未通过 · /, { timeout: 2_000 })
  }).toPass({ timeout: 60_000 })
  await expect(page.getByTestId('company-method-BENEFIT_PROVIDER-note')).toHaveText(`运营商的原因：${reason}`)
  await expect(page.getByTestId('company-method-BENEFIT_PROVIDER-apply')).toHaveText('再申请')
  // Open cash offers to change its limit (Q125b2); the rows given by default offer nothing.
  await expect(page.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveText('申请改上限')
  await expect(state(page, 'AI')).toHaveText('没有开通')

  // AI applied for on the page.
  await page.getByTestId('company-method-AI-apply').click()
  const form = page.getByTestId('company-apply')
  await expect(form.getByRole('heading')).toHaveText('申请开通「AI 出题」')
  await form.getByTestId('company-apply-note').fill('想把官网上的茶叶介绍做成三种语言的知识问答。')
  await form.getByTestId('company-apply-read').click()
  await boardShot(page, 'S30–32 发起方资料 · 申请开通（1280）', 's30-apply-1280.png', { fullPage: true })
  for (const appearance of ['light', 'dark'] as const) {
    await setAppearance(page, appearance)
    await expectAccessible(page, `S30–32 apply ${appearance}`)
  }
  await setAppearance(page, 'light')
  await form.getByTestId('company-apply-submit').click()
  await expect(form).toHaveCount(0)
  await expect(state(page, 'AI')).toHaveText(/^审核中 · .+申请$/)
  await expect(page.getByTestId('company-method-AI-note')).toHaveText('运营商审核完会寄邮件给你')
  await expect(page.getByTestId('company-method-AI-apply')).toHaveCount(0)
  await boardShot(page, 'S30–32 发起方资料 · 奖励方式与功能（1280）', 's30-methods-1280.png', { fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(state(page, 'AI')).toHaveText(/^审核中/)
  await boardShot(page, 'S30–32 发起方资料 · 奖励方式与功能（390）', 's30-methods-390.png', { fullPage: true })
  for (const appearance of ['light', 'dark'] as const) {
    await setAppearance(page, appearance)
    await expectAccessible(page, `S30–32 methods 390 ${appearance}`)
  }
  await setAppearance(page, 'light')

  // 再申请: the reason stays until the new application is in.
  await page.getByTestId('company-method-BENEFIT_PROVIDER-apply').click()
  await expect(form.getByRole('heading')).toHaveText('申请开通「提供权益」')
  await form.getByTestId('company-apply-read').click()
  await boardShot(page, 'S30–32 发起方资料 · 再申请（390）', 's30-apply-again-390.png', { fullPage: true })
  await form.getByTestId('company-apply-submit').click()
  await expect(form).toHaveCount(0)
  await expect(state(page, 'BENEFIT_PROVIDER')).toHaveText(/^审核中/)
  await expect(row(page, 'BENEFIT_PROVIDER')).not.toContainText('运营商的原因')
})

test('Q125b2 open cash is applied for again to change its limit (boards S32b, O2b)', async ({ browser, page,
  request }) => {
  test.setTimeout(240_000)
  const operator = await operatorWithLead(request, 'Fch', 'zh')
  const tag = unique('云岭茶舍 ')
  const made = await sponsorOfOperator(request, operator, 'Qiu', tag)
  const reviewer = await reviewerFor(request, made.token)
  const cash = await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'SPONSOR_CASH', rulesRead: true })
  const limited = await run(request, reviewer, 'QB_SPONSOR_FEATURE_LIMIT_SET', { featureRowId: cash.featureRowId,
    cashLimit: '3000' })
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: limited.approvalRequestId, decision: 'APPROVE' })

  await page.setViewportSize({ width: 1280, height: 1000 })
  await signIn(page, '/sponsor/', made.email)
  await page.goto('/sponsor/company')
  await expect(async () => {
    await page.reload()
    await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 3,000/, { timeout: 2_000 })
  }).toPass({ timeout: 60_000 })
  // ① and the form (S32b): the limit now, what the Sponsor would like, no box of the rules read.
  await page.getByTestId('company-method-SPONSOR_CASH-apply').click()
  const form = page.getByTestId('company-apply')
  await expect(form.getByRole('heading')).toHaveText('申请改「现金」的上限')
  await expect(form.getByTestId('company-apply-now')).toContainText('现在每次最多 3,000')
  await expect(form.getByTestId('company-apply-read')).toHaveCount(0)
  await form.getByTestId('company-apply-wanted').fill('5000')
  await form.getByTestId('company-apply-note').fill('年底的茶园摄影比赛，一等奖想给 5,000。')
  await boardShot(page, 'S32b 申请改上限（1280）', 's32b-apply-1280.png', { fullPage: true })
  for (const appearance of ['light', 'dark'] as const) {
    await setAppearance(page, appearance)
    await expectAccessible(page, `S32b apply ${appearance}`)
  }
  await setAppearance(page, 'light')
  await form.getByTestId('company-apply-submit').click()
  await expect(form).toHaveCount(0)
  // ② in review: the badge stays, the grey line under it, no button.
  await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 3,000/)
  await expect(page.getByTestId('company-method-SPONSOR_CASH-note'))
    .toHaveText(/^改上限审核中 · .+申请，想改成 5,000；运营商审核完会寄邮件给你$/)
  await expect(page.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await boardShot(page, 'S32b ② 改上限审核中（390）', 's32b-pending-390.png', { fullPage: true })

  // O2b: 「现金 · 改上限」, the limit now and what the Sponsor would like; the new limit starts from it.
  const deskContext = await browser.newContext({ timezoneId: 'Asia/Tokyo', viewport: { width: 1440, height: 1000 } })
  try {
    const desk = await deskContext.newPage()
    await signInOperatorDesk(desk, operator)
    await desk.goto('/operator/qb/reviews?tab=features')
    const queued = desk.locator('[data-testid="queue-feature"]').filter({ hasText: tag })
    await expect(queued).toContainText('现金 · 改上限')
    await queued.getByTestId('queue-feature-link').click()
    await expect(desk.getByTestId('feature-application')).toContainText('改「现金」的上限')
    await expect(desk.getByTestId('feature-fact-current')).toContainText('3,000')
    await expect(desk.getByTestId('feature-fact-wanted')).toContainText('5,000')
    await expect(desk.getByTestId('feature-application-limit-input')).toHaveValue('5000')
    await boardShot(desk, 'O2b 改上限', 'o2b-change.png', { fullPage: true })
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(desk, appearance)
      await expectAccessible(desk, `O2b ${appearance}`)
    }
    await setAppearance(desk, 'light')
    await desk.getByTestId('feature-application-grant').click()
    await expect(desk.getByTestId('feature-application-not-pending')).toBeVisible({ timeout: 30_000 })
  } finally {
    await deskContext.close()
  }

  // ④ changed.
  await expect(async () => {
    await page.reload()
    await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 5,000/, { timeout: 2_000 })
  }).toPass({ timeout: 60_000 })
  await expect(page.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveText('申请改上限')

  // ③ sent back: still open with 5,000, the reason in red, 「再申请」.
  const again = await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'SPONSOR_CASH',
    rulesRead: false })
  const reason = '摄影比赛的奖品先用 5,000 以内的现金加到店兑换，比赛结束后看情况再申请。'
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: again.approvalRequestId, decision: 'REJECT', reason })
  await expect(async () => {
    await page.reload()
    await expect(page.getByTestId('company-method-SPONSOR_CASH-note'))
      .toHaveText(new RegExp(`^改上限没通过 · .+。运营商的原因：${reason}$`), { timeout: 2_000 })
  }).toPass({ timeout: 60_000 })
  await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 5,000/)
  await expect(page.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveText('再申请')
  await boardShot(page, 'S32b ③ 改上限没通过（390）', 's32b-rejected-390.png', { fullPage: true })
  for (const appearance of ['light', 'dark'] as const) {
    await setAppearance(page, appearance)
    await expectAccessible(page, `S32b rejected ${appearance}`)
  }
})
