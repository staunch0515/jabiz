import type { APIRequestContext, Page } from '@playwright/test'
import { boardShot } from './boards'
import { completeQuiz, query } from './content'
import { reviewerFor } from './operators'
import { allowRewardMethods } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, run, setAppearance, signIn, test } from './support'
import { approvedSponsor, earnReward, takerInJapan } from './wallet'

/*
 * T1 PR B: the four method pages under ⑯ 学分 (boards ⑯c ⑯d ⑯e ⑯f; docs/quizbuks/plans/impl/T1.md) against the real
 * server, in Chinese at a phone's width, both appearances. One taker passes four quizzes, each paid a different way:
 * by the platform, in cash the sponsor marks paid (confirmed on ⑯d), at the sponsor's place (the code waits on ⑯e) and
 * as a shared link (⑯f). The words, order and states are the unit tests' (kudosMethod.test.tsx); here the rows come
 * from the templates, the confirm button really confirms, and axe checks each page. The screenshots (`*-390.png`) are
 * kept in the test's output for the pull request's table.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Tokyo', hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

type Method = 'SPONSOR_CASH' | 'OFFLINE_REDEEM' | 'DIGITAL_PRIZE'

/** A sponsor allowed `method` publishes a one-question quiz paid that way; the taker passes it. */
async function passPaidBy(request: APIRequestContext, takerToken: string, method: Method, company: string) {
  const sponsor = await approvedSponsor(request, 'Sora', `${company} ${Date.now()}`)
  await allowRewardMethods(request, sponsor.token, ['PLATFORM', method])
  const quiz = await completeQuiz(request, sponsor.token, { questions: 1 })
  const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
  const now = Date.now()
  const name = `${{ SPONSOR_CASH: '雪乡的一天', OFFLINE_REDEEM: '一片叶子背后的山', DIGITAL_PRIZE: '北海道的冬天' }[method]} ${now % 10_000}`
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, rewardMethod: method,
    redeemDescription: method === 'OFFLINE_REDEEM' ? '试饮装一份' : null,
    digitalDelivery: method === 'DIGITAL_PRIZE' ? 'SHARED' : null,
    digitalDescription: method === 'DIGITAL_PRIZE' ? '一个月会员' : null,
    digitalContent: method === 'DIGITAL_PRIZE' ? 'https://capitals.example/premium?code=WELCOME-2026' : null,
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 500 }] })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.app.publication', {
      headers: { Authorization: `Bearer ${takerToken}` },
      data: { params: { publicationId, at: new Date().toISOString(), country: 'JP' } },
    })
    if (!response.ok()) return false
    return ((await response.json()).items ?? [])[0]?.canStart === true
  }, { message: 'the publication goes live', timeout: 30_000 }).toBe(true)
  const started = await run(request, takerToken, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const answers = questions.map((q) => ({ questionNo: q.no,
    selected: q.options.filter((o) => o.text.startsWith('Right')).map((o) => o.no) }))
  await run(request, takerToken, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers })
  const result = await run(request, takerToken, 'QB_ATTEMPT_RESULT', { attemptId: started.attemptId })
  return { sponsor, name, attemptId: started.attemptId as string, cash: result.cash as { cashRewardId: string } | null }
}

async function openMethod(page: Page, method: string) {
  await page.goto(`/taker/wallet/kudos/${method}`)
  await expect(page.getByTestId('kudos-method')).toHaveAttribute('data-method', method)
  await expect(page.getByTestId('kudos-method-figures')).toBeVisible()
}

/** A tall screen, then a moment for the rows' pictures and the placeholders' fade. */
async function shot(page: Page, board: string, file: string) {
  await page.setViewportSize({ width: 390, height: 1100 })
  await page.waitForTimeout(1200)
  await boardShot(page, board, file)
  await page.setViewportSize({ width: 390, height: 844 })
}

for (const appearance of ['light', 'dark'] as const) {
  const suffix = appearance === 'light' ? '' : '-dark'
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`the four method pages with real rewards (${appearance})`, async ({ page, request }) => {
    test.setTimeout(420_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 390, height: 844 })
    const me = await takerInJapan(request, '林小满')
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // Nothing yet: the page says so with ⑦c's one line (⑯d's empty case).
    await openMethod(page, 'SPONSOR_CASH')
    await expect(page.getByTestId('kudos-empty')).toContainText('还没有发起方直接付现金的奖励')
    await expect(page.getByTestId('kudos-empty')).toContainText('答这种奖励的知识问答合格，就会记在这里')
    await expect(page.getByTestId('kudos-method-earned')).toHaveText('0')
    await shot(page, '⑯d empty', `T1-16d-KudosCashEmpty-390${suffix}.png`)

    // ⑦d: while the rows are on their way, grey bones in their place.
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route('**/api/queries/qb.app.{kudos,history}', async (route) => {
      await held
      await route.continue()
    })
    await page.goto('/taker/wallet/kudos/PLATFORM')
    await expect(page.getByTestId('kudos-method-loading')).toHaveAttribute('data-phase', /.+/)
    await expect(page.getByTestId('kudos-rewards-loading')).toBeVisible()
    await shot(page, '⑯c loading', `T1-16c-KudosLoading-390${suffix}.png`)
    release()
    await page.unroute('**/api/queries/qb.app.{kudos,history}')

    // Four rewards, each paid a different way.
    const platform = await earnReward(request, me.token, 500)
    const cash = await passPaidBy(request, me.token, 'SPONSOR_CASH', '雪乡文旅')
    const redeem = await passPaidBy(request, me.token, 'OFFLINE_REDEEM', '云岭茶舍')
    const digital = await passPaidBy(request, me.token, 'DIGITAL_PRIZE', '北国书房')
    // ⑯d before the Sponsor pays: no button yet, ⑯'s record wording where it will be.
    await openMethod(page, 'SPONSOR_CASH')
    const owedRow = page.getByTestId('kudos-reward').filter({ hasText: cash.name })
    await expect(owedRow).toHaveAttribute('data-state', 'DUE')
    await expect(owedRow.getByTestId('kudos-reward-waiting')).toHaveText('等发起方付款')
    await expect(owedRow.getByTestId('kudos-reward-confirm')).toHaveCount(0)
    await expectAccessible(page, at('app Kudos paid in cash, not yet paid (T1 ⑯d)'))
    await shot(page, '⑯d waiting', `T1-16d-KudosCashWaiting-390${suffix}.png`)
    // The sponsor hands the cash over and says so; the taker confirms it on ⑯d.
    await run(request, cash.sponsor.token, 'QB_CASH_REWARD_MARK_PAID', { cashRewardId: cash.cash!.cashRewardId,
      note: '柜台当面给出' })

    // ⑯c: the platform's reward with where it stands.
    await openMethod(page, 'PLATFORM')
    await expect(page.getByTestId('kudos-method-earned')).toHaveText('500')
    const platformRow = page.getByTestId('kudos-reward').filter({ hasText: platform })
    await expect(platformRow).toHaveAttribute('data-state', /.+/)
    await expect(platformRow.getByTestId('kudos-reward-line')).toContainText('500')
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expectAccessible(page, at('app Kudos paid by the platform (T1 ⑯c)'))
    await shot(page, '⑯c', `T1-16c-KudosPlatform-390${suffix}.png`)

    // ⑯d: marked paid, so the row asks for the confirmation; confirmed, it says so in the done colour.
    await openMethod(page, 'SPONSOR_CASH')
    const cashRow = page.getByTestId('kudos-reward').filter({ hasText: cash.name })
    await expect(cashRow).toHaveAttribute('data-state', 'MARKED_PAID')
    await expect(cashRow.getByTestId('kudos-reward-waiting')).toHaveCount(0)
    await expect(cashRow.getByTestId('kudos-reward-line')).toContainText('¥500')
    await expectAccessible(page, at('app Kudos paid in cash (T1 ⑯d)'))
    await shot(page, '⑯d', `T1-16d-KudosCash-390${suffix}.png`)
    await cashRow.getByTestId('kudos-reward-confirm').click()
    await expect(cashRow).toHaveAttribute('data-state', 'CONFIRMED')
    await expect(cashRow.getByTestId('kudos-reward-confirm')).toHaveCount(0)
    await expect(cashRow.getByTestId('kudos-reward-line')).toHaveAttribute('data-tone', 'done')
    await shot(page, '⑯d confirmed', `T1-16d-KudosCashConfirmed-390${suffix}.png`)

    // ⑯e: the prize waits at the sponsor's place; 领奖码 shows the code.
    await openMethod(page, 'OFFLINE_REDEEM')
    const redeemRow = page.getByTestId('kudos-reward').filter({ hasText: redeem.name })
    await expect(redeemRow.getByTestId('kudos-reward-code')).toHaveAttribute('href', /\/taker\/scan\/pass\//)
    await expectAccessible(page, at('app Kudos at the sponsor (T1 ⑯e)'))
    await shot(page, '⑯e', `T1-16e-KudosRedeem-390${suffix}.png`)

    // ⑯f: the shared link is the taker's at once.
    await openMethod(page, 'DIGITAL_PRIZE')
    const digitalRow = page.getByTestId('kudos-reward').filter({ hasText: digital.name })
    await expect(digitalRow).toBeVisible()
    await expect(digitalRow.getByTestId('kudos-reward-line')).toBeVisible()
    await expectAccessible(page, at('app Kudos as digital prizes (T1 ⑯f)'))
    await shot(page, '⑯f', `T1-16f-KudosDigital-390${suffix}.png`)

    // Each row opens its result.
    await digitalRow.getByTestId('kudos-reward-open').click()
    await expect(page).toHaveURL(new RegExp(`/taker/result/${digital.attemptId}$`))
  })
}
