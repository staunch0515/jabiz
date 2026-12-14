import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { operatorWithLead, reviewerFor, sponsorOfOperator } from './operators'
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
  await expect(page.getByTestId('company-methods-how')).toContainText('一般一个工作日，结果也寄邮件给你')
  // The decisions arrive with the events: read again until both are there.
  await expect(async () => {
    await page.reload()
    await expect(state(page, 'SPONSOR_CASH')).toHaveText(/^已开通 · 每次最多 300/, { timeout: 2_000 })
    await expect(state(page, 'BENEFIT_PROVIDER')).toHaveText(/^未通过 · /, { timeout: 2_000 })
  }).toPass({ timeout: 60_000 })
  await expect(page.getByTestId('company-method-BENEFIT_PROVIDER-note')).toHaveText(`运营商的原因：${reason}`)
  await expect(page.getByTestId('company-method-BENEFIT_PROVIDER-apply')).toHaveText('再申请')
  // The first launch's defaults (digital prizes and in-store redemption on staging) or none: either way the rows
  // that need no application offer none.
  await expect(page.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveCount(0)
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
