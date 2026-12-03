import type { APIRequestContext, Page, Route } from '@playwright/test'
import { adminToken, expect, prepareQuizbuks, run, signIn, test } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods } from './publishing'
import { publishedPage } from './sponsor-pages'
import { PDF, POLICY, png, upload } from './content'

/*
 * Q121b (boards ② Main, ②b MainLoading and ㉓'s "···" menu and report sheet): the start page at 390 px in Chinese, for
 * the pull request's table. The sponsor, its page's slogan, the quiz, its materials and products and the publication
 * are made through the API; what takes an operator-approved map, an achievement, a referral offer and other Takers
 * (the map's and the achievement's rows, "已有 12 人获得", "41 人已答", the share card and its grey line) is added to the
 * answers of the publication's templates, the rest of them as the server gave them.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const HOUR = 3_600_000

/** The board's quiz: ten questions of five points, 40 of 50 to pass, five minutes, the prize from 40. */
async function boardPublication(request: APIRequestContext, sponsorToken: string) {
  const quiz = await run(request, sponsorToken, 'QB_QUIZ_SAVE', { title: '一片叶子背后的山', language: 'zh',
    intro: '从西双版纳的一片茶叶说起：气候与海拔怎样塑造古树茶，台地茶与古树茶有什么不同，遮阴树又如何守护山里的生物多样性。',
    timeLimitSec: 300, shuffleQuestions: true })
  const quizId = quiz.quizId as string
  await run(request, sponsorToken, 'QB_MATERIAL_SAVE', { quizId, kind: 'VIDEO_LINK', title: '走进布朗山的古茶园',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 95 })
  const pdf = await upload(request, sponsorToken, POLICY.pdf, 'guide.pdf', 'application/pdf', PDF)
  const files = ['古树茶入门手册', '海拔与气候', '采摘季节表', '遮阴树图鉴', '台地茶与古树茶', '冲泡指南', '茶山地图', '常见问题']
  for (const title of files) {
    await run(request, sponsorToken, 'QB_MATERIAL_SAVE', { quizId, kind: 'PDF', title, pdf })
  }
  for (let no = 1; no <= 10; no++) {
    await run(request, sponsorToken, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 5,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  const image = await upload(request, sponsorToken, 'qb.sponsor-page-image', 'tea.png', 'image/png',
    png(256, [120, 150, 90]))
  const products: string[] = []
  // A quiz shows at most three of the Sponsor's products (QB_QUIZ_PRODUCTS); the board's "还有 9 件商品" has no
  // quiz behind it, so the page shows the three without that row.
  const names = ['古树普洱生茶 357g 饼', '布朗山晒红 100g', '手工竹编茶则']
  for (const [i, name] of names.entries()) {
    const saved = await run(request, sponsorToken, 'QB_PRODUCT_SAVE', { name, description: null, image,
      price: 3800 + i * 400, currency: 'JPY', shopUrl: `https://example.com/shop/${i + 1}`, listed: true })
    products.push(saved.productId as string)
  }
  await run(request, sponsorToken, 'QB_QUIZ_PRODUCTS_SET', { quizId, quizProducts: products, questionProducts: [] })
  const version = await run(request, sponsorToken, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsorToken, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name: '一片叶子背后的山', regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 6 * HOUR + 30 * 60_000).toISOString(),
    timeLimitSec: 300, passScore: 40, rewardMethod: 'OFFLINE_REDEEM',
    redeemDescription: '古树普洱试饮装 1 份。到店扫柜台二维码，或出示领奖码。', maxWinners: 50,
    tiers: [{ fromScore: 0, toScore: 39, reward: 0 }, { fromScore: 40, toScore: 50, reward: 100 }],
  })
  expect(saved.problems).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsorToken, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
      decision: 'APPROVE' })
  }
  return publicationId
}

/** What the board shows that this test cannot make itself (see the top), over the server's own answer. */
const BOARD_ROW = {
  completions: 41,
  winners: 12,
  treeId: '0190f0f0-0000-7000-8000-000000000121',
  treeName: { zh: '茶山', ja: '茶山', en: 'Tea mountain' },
  nodeName: { zh: '古茶树', ja: '古茶樹', en: 'Ancient tea trees' },
  nodeLit: false,
  nodesInTree: 32,
  litInTree: 15,
  achievementId: '0190f0f0-0000-7000-8000-000000000122',
  achievementName: { zh: '古树茶寻访者', ja: '古樹茶を訪ねる人', en: 'Ancient tea seeker' },
  achievementIssuer: '云岭茶舍（样板）',
  referral: JSON.stringify({ quota: 50, method: 'OFFLINE_REDEEM', amount: 100, description: '古树普洱试饮装 1 份',
    referrerRequires: 'PASSED', refereeRules: [], days: 7 }),
}

/** A screenshot kept in the test's output folder under the name of the pull request's table, and attached. */
async function shot(page: Page, name: string, file: string, fullPage = false) {
  const path = test.info().outputPath(file)
  await page.screenshot({ path, fullPage })
  await test.info().attach(name, { path, contentType: 'image/png' })
}

test.describe('the start page boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('② the page, ㉓ the "···" menu and the report sheet, ②b while it loads', async ({ page, request }) => {
    test.setTimeout(300_000)
    // A player that waits for the viewer's tap, as the board draws it (the play button and the length).
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const tea = await fundedSponsor(request, '云岭茶舍（样板）')
    await allowRewardMethods(request, tea.token, ['PLATFORM', 'OFFLINE_REDEEM'])
    await publishedPage(request, tea.token, '一叶一山 · 第 3 期')
    const publicationId = await boardPublication(request, tea.token)
    const me = await taker(request, 'Board')
    await untilLive(request, me.token, publicationId)

    let hang = false
    const held: Route[] = []
    await page.route('**/api/queries/qb.app.publication', async (route) => {
      if (hang) {
        held.push(route)
        return
      }
      const response = await route.fetch()
      const body = await response.json() as { items?: Record<string, unknown>[] }
      body.items = (body.items ?? []).map((row) => ({ ...row, ...BOARD_ROW }))
      await route.fulfill({ response, json: body })
    })
    await page.route('**/api/queries/qb.app.achievement-holders', (route) => route.fulfill({
      json: { items: [{ achievementId: BOARD_ROW.achievementId, holders: 12 }], total: 1 } }))
    // The share card as the board draws it: not passed yet, the platform map's node that unlocks sharing not lit.
    await page.route('**/api/queries/qb.app.referrer-gate', (route) => route.fulfill({
      json: { items: [{ gateOpen: false, treeName: JSON.stringify({ zh: '好好学习吧', ja: '好好学习吧', en: 'Study Well' }),
        nodeName: { zh: '分享给朋友', ja: '友だちにシェア', en: 'Share with friends' }, answered: false, passed: false }],
      total: 1 } }))

    await signIn(page, '/taker/', me.email)
    await page.goto(`/taker/p/${publicationId}`)
    const detail = page.getByTestId('detail')
    await expect(detail).toBeVisible()
    await expect(page.getByTestId('detail-name')).toHaveText('一片叶子背后的山')
    await expect(page.getByTestId('detail-left')).toHaveText(/^还剩 6 ?小时$/)
    await expect(page.getByTestId('detail-outcome-achievement')).toContainText('古树茶寻访者')
    await expect(page.getByTestId('publication-products')).toContainText('古树普洱生茶')
    await expect(page.getByTestId('detail-start')).toHaveText('开始挑战')
    await expect(page.getByTestId('referral-offer'))
      .toHaveText('朋友经你的链接来，7 天内答题合格，你也得到古树普洱试饮装 1 份 · 值 100 学分，到店领取。')
    await expect(page.getByTestId('referral-locked'))
      .toHaveText('先自己合格，并点亮好好学习吧技能图上的「分享给朋友」，才能分享。')
    // The products' pictures, then the first screen and the whole page.
    await expect.poll(() => page.locator('[data-testid="publication-products"] img').evaluateAll((images) =>
      images.every((image) => (image as HTMLImageElement).complete))).toBe(true)
    await shot(page, '② Main（第一屏）', 'Main-390.png')
    await shot(page, '② Main（整页）', 'Main-full-390.png', true)

    // ㉓: the "···" menu, then the report sheet.
    await page.getByTestId('detail-more').click()
    const menu = page.getByTestId('detail-menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByTestId('detail-menu-report')).toBeVisible()
    await page.waitForTimeout(400)
    await shot(page, '㉓ "···"菜单', 'Menu-390.png')
    await menu.getByTestId('detail-menu-report').click()
    await expect(page.getByTestId('report-sheet')).toBeVisible()
    await page.waitForTimeout(400)
    await shot(page, '㉓ 举报', 'Report-390.png')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('report-sheet')).toHaveCount(0)

    // ②b: the page read again with the answer held.
    hang = true
    await page.reload()
    await expect(page.getByTestId('detail-loading')).toBeVisible()
    await expect(page.getByTestId('detail-loading-start')).toBeDisabled()
    await page.waitForTimeout(600)
    await shot(page, '②b MainLoading', 'MainLoading-390.png')
    hang = false
    for (const route of held.splice(0)) await route.abort()
  })
})
