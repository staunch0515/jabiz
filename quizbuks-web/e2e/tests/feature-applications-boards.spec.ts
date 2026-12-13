import { signInAdmin } from './admin'
import { boardShot } from './boards'
import { operatorWithLead, signInOperatorDesk, sponsorOfOperator } from './operators'
import { expect, prepareQuizbuks, run, test, unique } from './support'

/*
 * Board O2 (sponsor canvas 1797166659-0d83, Q125): the operator's 「开通申请」, the queue beside the application chosen,
 * walked on the real pages for the pull request's screenshots: cash opened with the most per attempt, AI sent back with
 * a reason, and headquarters' read-only view. The rules are the backend's SponsorFeatureApplyIT.
 */
// The sign-in pages are signed in to in English (the helpers' words); the lead's account is in Chinese, so the
// Operator Management System shows them the board's language once signed in (D99).
test.use({ timezoneId: 'Asia/Tokyo', viewport: { width: 1440, height: 1000 } })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('O2 an operator opens cash with a limit and sends AI back with a reason', async ({ browser, page, request }) => {
  const operator = await operatorWithLead(request, 'Fea', 'zh')
  const tag = unique('云岭茶舍 ')
  const made = await sponsorOfOperator(request, operator, 'Ren', tag)
  await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'SPONSOR_CASH', rulesRead: true,
    note: '年底想办一次茶园摄影比赛，前三名给现金奖励。' })
  await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'AI', rulesRead: true })

  await signInOperatorDesk(page, operator)
  await page.goto('/operator/qb/reviews?tab=features')
  const rows = page.locator('[data-testid="queue-feature"]').filter({ hasText: tag })
  await expect(rows).toHaveCount(2)
  const application = page.getByTestId('feature-application')

  // Cash: the most per attempt with 「开通」.
  await rows.filter({ hasText: '现金' }).getByTestId('queue-feature-link').click()
  await expect(application).toHaveAttribute('data-status', 'PENDING')
  await expect(page.getByTestId('feature-application-what')).toHaveText('转账给学者的银行账户，发起方确认后付出。')
  await expect(page.getByTestId('feature-fact-reports')).toContainText('没有')
  await expect(page.getByTestId('feature-fact-last')).toContainText('没有申请过')
  await page.getByTestId('feature-application-limit-input').fill('3000')
  await boardShot(page, 'O2 开通申请 · 现金填上限', 'o2-cash-limit.png', { fullPage: true })
  await page.getByTestId('feature-application-grant').click()
  await expect(application).toHaveAttribute('data-status', 'GRANTED', { timeout: 30_000 })

  // AI: 「不通过…」 asks for the reason.
  await rows.filter({ hasText: 'AI' }).getByTestId('queue-feature-link').click()
  await expect(application).toHaveAttribute('data-status', 'PENDING')
  await page.getByTestId('feature-application-reject').click()
  await page.getByTestId('feature-application-reason').fill('请先完成企业实名认证，再申请 AI 出题。')
  await boardShot(page, 'O2 开通申请 · 不通过填原因', 'o2-reject-reason.png', { fullPage: true })
  await page.getByTestId('feature-application-reject').click()
  await expect(application).toHaveAttribute('data-status', 'REJECTED', { timeout: 30_000 })

  // Headquarters reads every operator's, by the operator chosen, and decides none.
  await run(request, made.token, 'QB_SPONSOR_FEATURE_APPLY', { feature: 'AI', rulesRead: true })
  const hq = await browser.newContext({ timezoneId: 'Asia/Tokyo', viewport: { width: 1440, height: 1000 } })
  try {
    const desk = await hq.newPage()
    await signInAdmin(desk)
    await desk.goto(`/admin/qb/reviews?tab=features&operator=${operator.operatorId}`)
    const row = desk.locator('[data-testid="queue-feature"]').filter({ hasText: tag })
    await expect(row).toHaveCount(1)
    await row.getByTestId('queue-feature-link').click()
    await expect(desk.getByTestId('feature-application-read-only')).toBeVisible()
    await expect(desk.getByTestId('feature-application-grant')).toHaveCount(0)
    await boardShot(desk, 'O2 开通申请 · 总部只读', 'o2-headquarters.png', { fullPage: true })
  } finally {
    await hq.close()
  }
})
