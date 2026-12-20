import type { APIRequestContext } from '@playwright/test'
import { boardShot } from './boards'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods } from './publishing'
import { livePublication } from './sponsor-pages'
import { expect, linkIn, mailTo, PASSWORD, prepareQuizbuks, run, signIn, test, tokenOf } from './support'

/*
 * Taker canvas v290/v291 with real data, in Chinese at 390 px, for the pull request's table: ⑥ answered (a quiz
 * without a cover shows the Sponsor's round picture), ⑯ kudos with records, ⑮ the profile after answering, and the
 * Sponsor's funds-short signal (⑦e's red dot on the avatar, ⑭b's 「资金不足」 on the drawer's row). The words and
 * states are the unit tests' (history, wallet, profile and frame tests); here they come from the server.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The taker answers the publication's one question, right (`pass`) or not. */
async function answer(request: APIRequestContext, token: string, publicationId: string, pass: boolean) {
  await untilLive(request, token, publicationId)
  const started = await run(request, token, 'QB_ATTEMPT_START', { publicationId })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  const answers = pass ? questions.map((q) => ({ questionNo: q.no,
    selected: q.options.filter((o) => o.text === 'Rye').map((o) => o.no) })) : []
  await run(request, token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers })
}

test('⑥ ⑯ ⑮ with answers, and a Sponsor short of funds (⑦e ⑭b)', async ({ page, request }) => {
  test.setTimeout(420_000)
  const tea = await fundedSponsor(request, '云岭茶舍（样板）')
  await allowRewardMethods(request, tea.token, ['PLATFORM'])
  const one = await livePublication(request, tea, '一片叶子背后的山', { tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
    { fromScore: 1, toScore: 1, reward: 50 }] }, { language: 'zh' })
  const two = await livePublication(request, tea, '一碗茶的讲究', { tiers: [{ fromScore: 0, toScore: 0, reward: 0 },
    { fromScore: 1, toScore: 1, reward: 30 }] }, { language: 'zh' })

  const me = await taker(request, '陈')
  await answer(request, me.token, one, true)
  await answer(request, me.token, two, false)
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  // ⑥: two rows; neither quiz has a cover, so the thumbnail is the Sponsor's round picture (their initial).
  await page.goto('/taker/history')
  const rows = page.getByTestId('history-row')
  await expect(rows).toHaveCount(2)
  for (const row of await rows.all()) {
    await expect(row.getByTestId('history-cover').locator('img')).toHaveCount(0)
    await expect(row.getByTestId('history-cover')).toContainText('云')
  }
  await expect(page.getByTestId('head-avatar')).toHaveAccessibleName('我的（打开菜单）')
  await page.waitForTimeout(800)
  await boardShot(page, '⑥ Answered (data, no cover)', 'Answered-data-390.png', { fullPage: true })

  // ⑯: the reward folded into Kudos, with its record.
  await page.goto('/taker/wallet')
  await expect(page.getByTestId('wallet-total')).toContainText('50')
  await expect(page.getByTestId('ledger-row').first()).toBeVisible()
  await page.waitForTimeout(800)
  await boardShot(page, '⑯ Wallet (data)', 'Wallet-data-390.png', { fullPage: true })

  // ⑮: the profile after answering.
  await page.goto('/taker/account')
  await expect(page.getByTestId('profile-heatmap')).toBeVisible()
  // ⑦c 7: the recent rows without a cover show the Sponsor's round picture too.
  await expect(page.getByTestId('profile-recent-row').first().getByTestId('thumb-blank')).toContainText('云')
  await page.waitForTimeout(800)
  await boardShot(page, '⑮ Profile (data)', 'Profile-data-390.png', { fullPage: true })

  // ⑦e ⑭b (v291): the Sponsor, joined to the app, while a publication is short of funds. The state is the
  // dashboard's figure; a real shortfall needs a failed payment, so the figure is set here (the unit tests cover
  // both states from the same figure).
  const asked = await request.post('/api/auth/email-link', { data: { email: tea.email, entry: 'app', locale: 'en' } })
  expect(asked.status(), await asked.text()).toBe(202)
  const mail = await mailTo(request, tea.email, /link/i)
  const token = linkIn(mail.text, '/auth/email-link').searchParams.get('token')!
  expect((await request.post('/api/auth/email-link/confirm', { data: { token } })).status()).toBe(200)
  const app = await tokenOf(request, tea.email, PASSWORD, 'app')
  await run(request, app, 'QB_PROFILE_SAVE', { displayName: '云岭', countryCode: 'CN', preferredCurrency: 'JPY' })
  await page.context().clearCookies()
  await page.evaluate(() => { window.localStorage.clear(); window.sessionStorage.clear() })
  await page.route('**/api/queries/qb.sponsor.dashboard**', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    for (const item of body.items ?? []) item.fundsShort = 1
    await route.fulfill({ response, json: body })
  })
  await signIn(page, '/taker/', tea.email)
  await expect(page.getByTestId('home')).toBeVisible()
  const avatar = page.getByTestId('head-avatar')
  await expect(avatar).toHaveAccessibleName('我的（打开菜单），发起方资金不足')
  const dot = avatar.getByTestId('head-avatar-funds-short')
  await expect(dot).toBeVisible()
  const box = (await dot.boundingBox())!
  expect(box.width).toBeCloseTo(11, 0)
  expect((await avatar.locator('[data-avatar]').boundingBox())!.width).toBeCloseTo(36, 0)
  await boardShot(page, '⑦e Avatar · funds short', 'AvatarFundsShort-390.png')
  await avatar.click()
  const drawer = page.getByTestId('drawer')
  await expect(drawer.getByTestId('drawer-sponsor-live')).toHaveText('进行中 2')
  await expect(drawer.getByTestId('drawer-sponsor-funds-short')).toHaveText('资金不足')
  await expect.poll(() => drawer.evaluate((sheet) => sheet.getAnimations({ subtree: true }).length)).toBe(0)
  await boardShot(page, '⑭b DrawerSponsor · funds short', 'DrawerSponsorFundsShort-390.png')
})
