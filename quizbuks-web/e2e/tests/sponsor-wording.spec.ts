import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { fundedSponsor } from './play'
import { allowRewardMethods, decideReview } from './publishing'
import { expect, prepareQuizbuks, run, signIn, test, unique } from './support'

/*
 * S-4 (canvas MoDRs v1796630019-7cc7: S7, S10, S11, S12, S13, S14; D1 for the today page): the Sponsor's pages say
 * rewards, versions, budgets, tiers and time as the boards write them, on the real application (no route mocks):
 * 「平台支付学分」「到店兑换奖品」 rather than the dictionary's 「平台支付 Kudos」「发起方线下兑付」, 「第 1 版」 rather than
 * 「v1.0」, 「预算还剩 N / M 学分」 for a reward in Kudos, 「4 分得 20 学分」, hours under a day, S12's head
 * 「分享与二维码 · 暂停 · ···」 and 「N 份已领 · N 份待领 · N 份等你确认」 (the parts above zero), a complete draft's 「可以提交」, S13's point count and S14's
 * pass mark of the latest publication. Screenshots at 1440 and 390, light and dark, for the pull request's table.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const HOUR = 3_600_000

/** A quiz of `questions` one-point questions, in Chinese, with its first version. */
async function quiz(request: APIRequestContext, token: string, title: string, questions = 5) {
  const made = await run(request, token, 'QB_QUIZ_SAVE', { title, intro: '茶山的知识。', language: 'zh', timeLimitSec: 300,
    shuffleQuestions: false })
  const quizId = made.quizId as string
  for (let no = 1; no <= questions; no++) {
    await run(request, token, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 1,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  const version = await run(request, token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  expect(version.label).toBe('v1.0')
  return { quizId, versionId: version.versionId as string }
}

/** Saves a publication (a draft unless `live`), approved and running when `live`. */
async function publication(request: APIRequestContext, token: string, input: Record<string, unknown>, live: boolean) {
  const saved = await run(request, token, 'QB_PUBLICATION_SAVE', input)
  const publicationId = saved.publicationId as string
  if (!live) return publicationId
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, token, publicationId, 'APPROVE')
  return publicationId
}

/** The board's tea shop: two running publications (Kudos and a prize at the counter), two drafts, a map in draft. */
async function teaShop(request: APIRequestContext) {
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await allowRewardMethods(request, sponsor.token, ['PLATFORM', 'OFFLINE_REDEEM'])
  const token = sponsor.token
  const base = unique('S4 ')
  const tea = await quiz(request, token, `${base}台地茶和古树茶`)
  const leaf = await quiz(request, token, `${base}一片叶子背后的山`)
  const now = Date.now()
  const counterEnd = new Date(now + 6 * HOUR + 30 * 60_000)
  const common = { regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(), passScore: 4,
    tiers: [{ fromScore: 0, toScore: 3, reward: 0 }, { fromScore: 4, toScore: 4, reward: 20 },
      { fromScore: 5, toScore: 5, reward: 40 }] }
  const kudos = await publication(request, token, { ...common, versionId: tea.versionId, name: '台地茶和古树茶，喝得出来吗',
    endAt: new Date(now + 20 * 24 * HOUR).toISOString(), budgetCap: 400, maxWinners: 10 }, true)
  const counter = await publication(request, token, { ...common, versionId: leaf.versionId, name: '一片叶子背后的山',
    endAt: counterEnd.toISOString(), rewardMethod: 'OFFLINE_REDEEM',
    prizeName: '古树普洱试饮装', redeemDescription: '到柜台出示领取。', maxWinners: 50 }, true)
  // Two drafts of the first quiz: one with everything (「可以提交」), the newest with only a name (「还差 N 项」, and no
  // pass mark: S14 still takes 4 from the newest that has one).
  const ready = await publication(request, token, { ...common, versionId: tea.versionId, name: '高级茶客品鉴',
    startAt: new Date(now + 2 * 24 * HOUR).toISOString(), endAt: new Date(now + 30 * 24 * HOUR).toISOString(),
    budgetCap: 400, maxWinners: 10 }, false)
  const unfinished = await publication(request, token, { versionId: tea.versionId, name: '冷泡入门' }, false)
  // S13: a map whose draft has one point (not yet in effect).
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: { zh: '茶山' } })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: { zh: '茶山' }, nodes: [{ key: 'leaf', name: { zh: '一片叶子' }, condition: { op: 'ALL', items: [{ passed: true }] } }] })
  expect(saved.problems).toEqual([])
  return { ...sponsor, tea, kudos, counter, counterEnd, ready, unfinished }
}

/** A screenshot under the pull request's table's name, kept in the test's output and attached. */
async function shot(page: Page, file: string) {
  // Settled as the board draws it: no focus ring left by a closed menu, no row under the pointer.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.mouse.move(0, 0)
  await animationsSettled(page)
  const path = test.info().outputPath(file)
  await page.screenshot({ path, fullPage: true })
  await test.info().attach(file, { path, contentType: 'image/png' })
}

/** Each page at both widths in both appearances (the boards' light, and dark). */
async function shots(page: Page, name: string, ready: () => Promise<void>) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await ready()
      await shot(page, `${name}-${width}-${scheme}.png`)
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.emulateMedia({ colorScheme: 'light' })
}

test.describe('S-4: the Sponsor pages\' words and numbers as the boards write them (zh)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } })

  test('S7, S10, S11, S12, S13 and S14 on real data', async ({ page, request }) => {
    test.setTimeout(420_000)
    const shop = await teaShop(request)
    await signIn(page, '/sponsor/', shop.email)

    // S7 / D1: the Sponsor's words for the rewards; P29 (S7-2): no AI credit row for a Sponsor who never had AI credit.
    await page.goto('/sponsor/home')
    const lines = page.getByTestId('today-live-method')
    await expect(lines).toHaveCount(2)
    await expect(page.getByTestId('today-live-row')).toHaveCount(2)
    for (const one of await page.getByTestId('today-live-row').all()) await expect(one).not.toContainText(/Kudos|线下兑付/)
    // Board S7: what it is, then the reward method in S10's short words (「· 平台支付学分」, 「· 到店兑换」).
    await expect(lines.filter({ hasText: / · 平台支付学分$/ })).toHaveCount(1)
    await expect(lines.filter({ hasText: / · 到店兑换$/ })).toHaveCount(1)
    await expect(page.getByTestId('today-money')).toBeVisible()
    await expect(page.getByTestId('today-money-ai')).toHaveCount(0)
    // Board S7: 「今天 09:30 截止」 or 「还剩 N 天」; each row by its publication. The counter's ends 6½ hours
    // from now: on the next day where the page is (Tokyo) when the run is after 17:30 there.
    const ends = (id: string) => page.locator(`[data-testid="today-live-row"][data-publication="${id}"]`)
      .getByTestId('today-live-ends')
    await expect(ends(shop.kudos)).toHaveText(/^还剩 20 天$/)
    const tokyoDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' })
    await expect(ends(shop.counter)).toHaveText(tokyoDay(shop.counterEnd) === tokyoDay(new Date())
      ? /^今天 \d{2}:\d{2} 截止$/ : /^还剩 1 天$/)
    await shots(page, 'S7-today', async () => {
      await expect(page.getByTestId('today-money')).toBeVisible()
      // 390: the whole name, no 「…」.
      for (const name of await page.getByTestId('today-live-name').all()) {
        expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      }
    })

    // S10: 「第 1 版」, 「· 到店兑换」 / 「· 平台支付学分」, the budget of a reward in Kudos, the drafts' state.
    await page.goto('/sponsor/publications')
    const row = (id: string) => page.locator(`[data-testid="publication-row"][data-publication="${id}"]`)
    await expect(row(shop.kudos).getByTestId('publication-sub')).toHaveText(/「.*台地茶和古树茶」第 1 版 · 平台支付学分$/)
    await expect(row(shop.counter).getByTestId('publication-sub')).toHaveText(/第 1 版 · 到店兑换$/)
    await expect(row(shop.kudos).getByTestId('publication-left')).toContainText('预算还剩 400 / 400 学分')
    await expect(row(shop.counter).getByTestId('publication-left')).toContainText('古树普洱试饮装还剩 50 / 50 份')
    await expect(row(shop.ready).getByTestId('publication-answered')).toContainText('可以提交')
    await expect(row(shop.unfinished).getByTestId('publication-answered')).toContainText(/还差 \d+ 项/)
    // Its quiz is chosen (the subline names it), so the 还差 list names what that quiz still lacks, never 「知识问答」.
    await expect(row(shop.unfinished).getByTestId('publication-sub')).toContainText('第 1 版')
    await expect(row(shop.unfinished).getByTestId('publication-answered')).toContainText('合格分')
    await expect(row(shop.unfinished).getByTestId('publication-answered')).not.toContainText('知识问答')
    await expect(page.getByTestId('publication-filter-scheduled')).toContainText('排期中')
    await expect(page.getByTestId('publication-filter-scheduled')).not.toContainText('审核中')
    await expect(page.getByTestId('publication-sub').filter({ hasText: /v1\.\d/ })).toHaveCount(0)
    await shots(page, 'S10-publications', async () => {
      await expect(row(shop.ready).getByTestId('publication-answered')).toContainText('可以提交')
    })

    // S11: the complete draft says it can be submitted; the version as 「第 1 版」; tiers as the board writes them.
    await page.goto(`/sponsor/publications/${shop.ready}`)
    await expect(page.getByTestId('publication-todo')).toHaveText('都写好了，可以提交审核。')
    await expect(page.getByTestId('publication-version')).toHaveText('第 1 版：5 道题，满分 5')
    const reward = page.getByTestId('tab-reward')
    await expect(reward).toContainText('平台支付学分 · 4 分得 20 学分 · 5 分得 40 学分 · 预算 400 学分')
    await expect(reward).not.toContainText('0–3')
    await expect(page.getByTestId('tab-gain')).toContainText('不点亮技能点，只有上一节的奖励')
    await shots(page, 'S11-draft', async () => {
      await expect(page.getByTestId('publication-todo')).toBeVisible()
    })
    await page.goto(`/sponsor/publications/${shop.unfinished}`)
    await expect(page.getByTestId('publication-todo')).toHaveText(/^还差 \d+ 项才能提交：/)

    // S12 (a prize at the counter): the head's buttons, hours under a day, the claims' line, one current outline item.
    await page.goto(`/sponsor/publications/${shop.counter}`)
    const head = page.getByTestId('publication-head-actions')
    await expect(head.getByTestId('publication-qr')).toHaveText('分享与二维码')
    await expect(head.getByTestId('publication-pause')).toHaveText('暂停')
    await expect(head.getByTestId('publication-more')).toBeVisible()
    await expect(page.getByTestId('publication-aside').getByRole('button')).toHaveCount(0)
    await expect(page.getByTestId('live-when-value')).toHaveText(/^[67] 小时$/)
    // P15: nobody passed yet, so no part is above zero and the line under 「0 / 50」 says nothing (S12 shows only the
    // parts that are not zero: 「N 份已领 · N 份待领 · N 份等你确认」).
    await expect(page.getByTestId('live-prizes')).toHaveText(/^0 \/ 50份古树普洱试饮装已送出$/)
    await expect(page.getByTestId('publication-summary-quiz')).toContainText('第 1 版')
    await expect(page.getByTestId('publication-summary-reward')).toContainText('4 分得古树普洱试饮装 1 份')
    await expect(page.getByTestId('publication-summary-reward')).toContainText('（值 20 学分）· 5 分得')
    await expect(page.getByTestId('start-page-panel-time')).toContainText(/^还剩 [67] 小时 · /)
    await page.getByTestId('outline-time').hover()
    await expect(page.locator('[data-testid="editor-outline"] [aria-current]')).toHaveCount(1)
    await head.getByTestId('publication-more').click()
    for (const item of ['preview-open', 'publication-share', 'publication-copy', 'publication-export',
      'publication-analytics-link', 'publication-transactions']) {
      await expect(page.getByRole('menu').getByTestId(item)).toBeVisible()
    }
    await expect(page.getByRole('menu').getByTestId('publication-copy')).toHaveText('复制成新发布')
    await page.keyboard.press('Escape')
    await shots(page, 'S12-live', async () => {
      await expect(page.getByTestId('live-prizes')).toHaveText(/^0 \/ 50份古树普洱试饮装已送出$/)
      const width = page.viewportSize()!.width
      // 390: no row of outline chips filling the first screen.
      await expect(page.getByTestId('editor-outline')).toBeVisible({ visible: width > 1024 })
    })

    // The share tab (rule of 2026-12-14): one link with no language, and no choice of the link's language.
    await page.goto(`/sponsor/publications/${shop.counter}/share`)
    const shareLinkText = page.getByTestId('publication-share-panel').getByTestId('publication-qr-link')
    await expect(shareLinkText).toHaveText(new RegExp(`/taker/p/${shop.counter}$`))
    await expect(page.getByTestId('publication-qr-language')).toHaveCount(0)
    await shots(page, 'S12-share', async () => {
      await expect(page.getByTestId('publication-share-panel').getByTestId('publication-qr-image')).toBeVisible()
    })

    // S12 (Kudos): counted against the budget, not in copies.
    await page.goto(`/sponsor/publications/${shop.kudos}`)
    await expect(page.getByTestId('live-prizes')).toContainText('学分已发出')
    await expect(page.getByTestId('live-prizes')).toContainText('预算还剩 400 学分')
    await expect(page.getByTestId('live-prizes')).not.toContainText('份奖品')
    await expect(page.getByTestId('live-when-value')).toHaveText(/^(19|20) 天$/)

    // S13 (S13c: the kind on the label): the tab counts the draft's point.
    await page.goto('/sponsor/skills')
    await expect(page.getByTestId('skill-map-tab').filter({ hasText: '茶山' })).toHaveText('茶山 · 知识树 · 1 个点')
    await shots(page, 'S13-skills', async () => {
      await expect(page.getByTestId('skill-map-tab').first()).toBeVisible()
    })

    // S14: a quiz's preview takes the pass mark of its newest publication that has one (A14), quoted 「学分」.
    await page.goto(`/sponsor/quizzes/${shop.tea.quizId}/preview`)
    await expect(page.getByTestId('detail-rule-pass')).toContainText('4 分（满分 5）')
    await expect(page.getByTestId('detail-how')).toContainText('合格后学分立即进入「学分」。')
    await shots(page, 'S14-preview', async () => {
      await expect(page.getByTestId('detail-rule-pass')).toBeVisible()
    })
  })
})
