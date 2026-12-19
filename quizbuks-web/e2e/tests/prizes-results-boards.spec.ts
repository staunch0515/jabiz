import type { APIRequestContext, Page } from '@playwright/test'
import { boardShot } from './boards'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods } from './publishing'
import { livePublication, publishedPage } from './sponsor-pages'
import { expect, expectAccessible, prepareQuizbuks, run, setAppearance, signIn, test } from './support'

/*
 * p4: the taker's prizes and results against the real server, in Chinese at 390 px, both appearances, with the boards'
 * data: ⑨ Prizes (cash 老街面馆, to collect at 云岭茶舍, digital sent by 雪乡文旅), ③b ResultFail (云岭茶舍 with two
 * more quizzes going), ㊶ PassShow and ⑩ Redeem (no bottom menu; ⑩'s "等店员交给你" after a printed code) and ⑯d
 * KudosCash (an owed reward confirmed before the Sponsor marks it paid, v226). The words, order and states are the
 * unit tests' (prizes.test.tsx, result.test.tsx, kudosMethod.test.tsx, pass-show.test.tsx); here they come from the
 * templates. The screenshots (`p4-*-390*.png`) are kept in the test's output for the pull request's table.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const DAY = 86_400_000

/** A one-question quiz of the sponsor's, paid `method`, live; `extra` adds to the save. */
async function paidBy(request: APIRequestContext, sponsor: { token: string; balance: number }, name: string,
  reward: number, extra: Record<string, unknown>) {
  return livePublication(request, sponsor, name, { tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
    { fromScore: 1, toScore: 1, reward }], ...extra }, { language: 'zh' })
}

/** The taker answers the publication's one question, right (`pass`) or not; returns the attempt. */
async function answer(request: APIRequestContext, token: string, publicationId: string, pass: boolean) {
  await untilLive(request, token, publicationId)
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const answers = pass ? questions.map((q) => ({ questionNo: q.no,
    selected: q.options.filter((o) => o.text === 'Rye').map((o) => o.no) })) : []
  await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers })
  return started.attemptId as string
}

/** A moment for the pictures and the placeholders' fade, then the board's shot. */
async function shot(page: Page, board: string, file: string, fullPage = false) {
  await page.waitForTimeout(1200)
  await boardShot(page, board, file, { fullPage })
}

for (const appearance of ['light', 'dark'] as const) {
  const suffix = appearance === 'light' ? '' : '-dark'
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`boards ⑨ ③b ㊶ ⑩ ⑯d with real prizes (${appearance})`, async ({ page, request }) => {
    test.setTimeout(480_000)
    await setAppearance(page, appearance)

    const noodles = await fundedSponsor(request, '老街面馆（样板）')
    const tea = await fundedSponsor(request, '云岭茶舍（样板）')
    const snow = await fundedSponsor(request, '雪乡文旅（样板）')
    await publishedPage(request, tea.token, '一杯好茶')
    await allowRewardMethods(request, noodles.token, ['PLATFORM', 'SPONSOR_CASH'])
    await allowRewardMethods(request, tea.token, ['PLATFORM', 'OFFLINE_REDEEM'])
    await allowRewardMethods(request, snow.token, ['PLATFORM', 'DIGITAL_PRIZE'])
    const cash = await paidBy(request, noodles, '一碗面的讲究', 500, { rewardMethod: 'SPONSOR_CASH' })
    const leaf = await paidBy(request, tea, '一片叶子背后的山', 100, { rewardMethod: 'OFFLINE_REDEEM',
      prizeName: '古树普洱试饮装 1 份', redeemDescription: '古树普洱试饮装 1 份。到店出示即可，每人限领一次。' })
    const winter = await paidBy(request, snow, '冬天去雪乡要注意什么', 120, { rewardMethod: 'DIGITAL_PRIZE',
      digitalDelivery: 'SPONSOR_SENT', prizeName: '雪乡电子门票 1 张', digitalDescription: '雪乡电子门票 1 张。发到你的邮箱',
      digitalSendDays: 3 })
    // ③b: the quiz failed, and the two more 云岭茶舍 has going.
    const failing = await paidBy(request, tea, '一碗茶的讲究', 50, {})
    await paidBy(request, tea, '饮茶习惯与选茶指南', 50, { endAt: new Date(Date.now() + 6 * DAY + 3_600_000).toISOString() })
    await paidBy(request, tea, '一杯好茶的水温与时间', 200, { rewardMethod: 'OFFLINE_REDEEM', prizeName: '品鉴杯 1 只',
      redeemDescription: '品鉴杯 1 只。到店领取', endAt: new Date(Date.now() + 12 * DAY + 3_600_000).toISOString() })

    const me = await taker(request, '陈')
    const cashAttempt = await answer(request, me.token, cash, true)
    await answer(request, me.token, leaf, true)
    await answer(request, me.token, winter, true)
    const failed = await answer(request, me.token, failing, false)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ⑨: cash, then to collect, then digital; the cash prize by its yen.
    await page.goto('/taker/history/prizes')
    const rows = page.getByTestId('prize-row')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toHaveAttribute('data-kind', 'CASH')
    await expect(rows.nth(1)).toHaveAttribute('data-kind', 'REDEEM')
    await expect(rows.nth(2)).toHaveAttribute('data-kind', 'DIGITAL')
    await expect(rows.nth(0).getByTestId('prize-name')).toHaveText('现金 ¥500')
    await expect(rows.nth(0).getByTestId('prize-status')).toContainText('待收 · 值 500 学分 · 编码 ')
    await expect(rows.nth(0).getByTestId('prize-when')).toHaveText('收到后到结果页确认')
    await expect(rows.nth(1).getByTestId('prize-name')).toHaveText('古树普洱试饮装 1 份')
    await expect(rows.nth(1).getByTestId('prize-status')).toHaveText('待领取 · 值 100 学分')
    await expect(rows.nth(2).getByTestId('prize-name')).toHaveText('雪乡电子门票 1 张')
    await expect(rows.nth(2).getByTestId('prize-status')).toHaveText('待发来 · 值 120 学分')
    await expect(rows.nth(2).getByTestId('prize-when')).toContainText('发起方')
    // P14: 出示领奖码 is its words only, as ⑨ draws it.
    await expect(rows.nth(1).getByTestId('pass-show').locator('svg')).toHaveCount(0)
    await expectAccessible(page, at('app prizes, three kinds (p4 ⑨)'))
    await shot(page, '⑨ Prizes', `p4-09-Prizes-390${suffix}.png`)

    // ③b: the Sponsor's row (their initial), the quiz, the two sentences, 接着答 and the foot.
    await page.goto(`/taker/result/${failed}`)
    await expect(page.getByTestId('result-none')).toBeVisible()
    // ⑦e (v289): the bar says 答题结果; under it the Sponsor's row.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('答题结果')
    await expect(page.getByTestId('result-sponsor')).toHaveText('云岭茶舍（样板）')
    await expect(page.getByTestId('result-sponsor-row').getByTestId('sponsor-initial')).toHaveText('云')
    await expect(page.getByTestId('result-name')).toHaveText('一碗茶的讲究')
    const more = page.getByTestId('result-more')
    // The two still open to this taker (the one passed and this one are not).
    await expect(more.getByRole('heading')).toHaveText('云岭茶舍（样板）还有 2 个进行中')
    await expect(more.getByTestId('result-more-row')).toHaveCount(2)
    // P14: the soonest to end first, as ③b lists them (6 days, then 12).
    await expect(more.getByTestId('result-more-row').first()).toContainText('饮茶习惯与选茶指南')
    await expect(more.getByTestId('result-more-all')).toHaveText('看全部 2 个')
    await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
    await expectAccessible(page, at('app result not passed (p4 ③b)'))
    await shot(page, '③b ResultFail', `p4-03b-ResultFail-390${suffix}.png`, true)

    // ㊶: the pass, without the bottom menu.
    await page.goto('/taker/history/prizes')
    await rows.nth(1).getByTestId('pass-show').click()
    await expect(page.getByTestId('pass-page')).toBeVisible()
    await expect(page.getByTestId('pass-digits')).toBeVisible()
    // ㊶: the six digits in the page font, 36 px, 800, no letter spacing.
    const digits = await page.getByTestId('pass-digits').evaluate((el) => {
      const style = getComputedStyle(el)
      return { size: style.fontSize, weight: style.fontWeight, spacing: style.letterSpacing,
        sameFont: style.fontFamily === getComputedStyle(document.body).fontFamily }
    })
    expect({ ...digits, spacing: digits.spacing === '0px' ? 'normal' : digits.spacing })
      .toEqual({ size: '36px', weight: '800', spacing: 'normal', sameFont: true })
    await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
    await expect(page.getByTestId('page-fab')).toHaveCount(0)
    await expectAccessible(page, at('app pass (p4 ㊶)'))
    await shot(page, '㊶ PassShow', `p4-41-PassShow-390${suffix}.png`)

    // ⑩: the printed counter code: the prize to collect, then "等店员交给你".
    const printed = await run(request, tea.token, 'QB_REDEEM_CODE_ISSUE', { kind: 'PRINTED', renew: true })
    await page.goto(`/taker/redeem/${encodeURIComponent(printed.redeemKey as string)}`)
    await expect(page.getByTestId('redeem-page')).toHaveAttribute('data-kind', 'PRINTED')
    await expect(page.getByTestId('redeem-prize-name')).toHaveText('古树普洱试饮装 1 份')
    // ⑩: 「领取」 black with white text, as ⑨'s 出示领奖码.
    const collect = await page.getByTestId('redeem-collect').evaluate((el) => {
      const probe = document.createElement('span')
      probe.className = 'bg-foreground text-background'
      document.body.append(probe)
      const want = getComputedStyle(probe)
      const got = getComputedStyle(el)
      const same = got.backgroundColor === want.backgroundColor && got.color === want.color
      probe.remove()
      return same
    })
    expect(collect).toBe(true)
    await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
    await expectAccessible(page, at('app redeem (p4 ⑩)'))
    await shot(page, '⑩ Redeem', `p4-10-Redeem-390${suffix}.png`)
    await page.getByTestId('redeem-collect').click()
    const done = page.getByTestId('redeem-done')
    await expect(done).toHaveAttribute('data-status', 'CLAIMED')
    await expect(done).toContainText('等店员交给你')
    await expect(done.getByTestId('redeem-done-text')).toContainText('店员在柜台点"已交给学者"后就完成了')
    await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
    await shot(page, '⑩ Redeem waiting', `p4-10-RedeemWaiting-390${suffix}.png`)

    // ⑯d: owed and not marked paid, "确认收到" settles it.
    await page.goto('/taker/wallet/kudos/SPONSOR_CASH')
    const owed = page.getByTestId('kudos-reward').filter({ hasText: '一碗面的讲究' })
    await expect(owed).toHaveAttribute('data-state', 'DUE')
    await expect(owed.getByTestId('kudos-reward-line')).toContainText('待收 ¥500（值 500 学分）· 编码 ')
    // The code is never split across lines; the sub line has no space after the full-width bracket.
    await expect(owed.getByTestId('kudos-reward-code-text')).toHaveCSS('white-space', 'nowrap')
    await expect(owed.getByTestId('kudos-reward-sub')).toContainText('老街面馆（样板）· ')
    await expect(owed.getByTestId('kudos-reward-waiting')).toHaveCount(0)
    await expectAccessible(page, at('app Kudos paid in cash, owed (p4 ⑯d)'))
    await shot(page, '⑯d KudosCash', `p4-16d-KudosCash-390${suffix}.png`)
    await owed.getByTestId('kudos-reward-confirm').click()
    await expect(owed).toHaveAttribute('data-state', 'CONFIRMED')
    await expect(owed.getByTestId('kudos-reward-confirm')).toHaveCount(0)
    const result = await run(request, me.token, 'QB_ATTEMPT_RESULT', { attemptId: cashAttempt })
    expect((result.cash as { status: string }).status).toBe('CONFIRMED')
  })
}
