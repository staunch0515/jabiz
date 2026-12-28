import type { APIRequestContext, Page, Route } from '@playwright/test'
import { expect, prepareQuizbuks, run, signIn, test, unique } from './support'
import { png, POLICY, upload } from './content'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods, decideReview } from './publishing'
import { boardShot } from './boards'
import { operatorTree } from './tree'

/*
 * Q121a (boards ① Feed, ①b FeedEmpty, ①c FeedLoading, ①d FeedError, ⑦c's filtered row and ⑦d's pull to refresh):
 * the home at 390 px in Chinese, for the pull request's table. Unlike home-frame.spec.ts nothing is masked: the card's
 * "还剩…" shows. The other tests' publications are left out of the feed's answer so the home shows the board's two.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const HOUR = 3_600_000

/** A live publication of the sponsor's with the board's texts. */
async function boardPublication(request: APIRequestContext, sponsorToken: string, board: {
  title: string; name: string; intro: string; openForMs: number; timeLimitSec: number; reward: number; questions: number
  redeem?: string
  /** A cover of the quiz's (an uploaded picture), and the node of the Sponsor's map it is bound to. */
  cover?: boolean
  node?: { treeId: string; nodeId: string }
}) {
  const cover = board.cover ? await upload(request, sponsorToken, POLICY.image, 'cover.png', 'image/png',
    png(480, [46, 125, 90])) : null
  const quiz = await run(request, sponsorToken, 'QB_QUIZ_SAVE', { title: board.title, intro: board.intro, language: 'zh',
    cover, timeLimitSec: board.timeLimitSec, shuffleQuestions: false })
  const quizId = quiz.quizId as string
  for (let no = 1; no <= board.questions; no++) {
    await run(request, sponsorToken, 'QB_QUESTION_SAVE', { quizId, stem: `第 ${no} 题`, points: 1,
      options: [{ text: '对', correct: true }, { text: '错' }] })
  }
  const version = await run(request, sponsorToken, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const now = Date.now()
  const saved = await run(request, sponsorToken, 'QB_PUBLICATION_SAVE', {
    versionId: version.versionId, name: board.name, regions: ['GLOBAL'],
    startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + board.openForMs).toISOString(),
    timeLimitSec: board.timeLimitSec, passScore: board.questions,
    ...(board.node ? { treeId: board.node.treeId, treeNodeId: board.node.nodeId } : {}),
    ...(board.redeem ? { rewardMethod: 'OFFLINE_REDEEM', redeemDescription: board.redeem, maxWinners: 5 } : {}),
    tiers: [{ fromScore: 0, toScore: board.questions - 1, reward: 0 },
      { fromScore: board.questions, toScore: board.questions, reward: board.reward }],
  })
  expect(saved.problems).toEqual([])
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsorToken, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') await decideReview(request, sponsorToken, publicationId, 'APPROVE')
  return publicationId
}

/**
 * The Sponsor's map in effect with one node, whose pass lights it and grants the achievement (board ①'s green line:
 * "点亮 1 个技能点 · 成就「古树茶寻访者」"; decision 2: only the node the publication is bound to counts).
 */
async function mapWithAchievement(request: APIRequestContext, token: string) {
  const achievement = await run(request, token, 'QB_ACHIEVEMENT_SAVE', { name: { zh: '古树茶寻访者' },
    description: { zh: '走过一座茶山' } })
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: { zh: '茶山' } })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: { zh: '茶山' }, nodes: [{ key: 'leaf', name: { zh: '一片叶子' }, achievementId: achievement.achievementId,
      condition: { op: 'ALL', items: [{ passed: true }] } }] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), nodeId: (saved.nodeIds as Record<string, string>).leaf }
}

/** A finger pulling the page down from its top by `dy` px, and lifting. */
async function pullDown(page: Page, dy: number) {
  await page.getByTestId('home-pull').evaluate(async (element, distance) => {
    const touch = (y: number) => new Touch({ identifier: 1, target: element, clientX: 195, clientY: y })
    const fire = (type: string, y: number) => element.dispatchEvent(new TouchEvent(type, { bubbles: true,
      cancelable: true, touches: type === 'touchend' ? [] : [touch(y)], changedTouches: [touch(y)] }))
    fire('touchstart', 200)
    for (let step = 1; step <= 8; step++) {
      fire('touchmove', 200 + (distance * step) / 8)
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    fire('touchend', 200 + distance)
  }, dy)
}

const FEED = '**/api/queries/qb.app.feed'

test.describe('the home boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('① two cards, ⑦d pull to refresh, ①b the search and the filter that find nothing, ①c, ①d', async ({ page, request }) => {
    test.setTimeout(240_000)
    const platform = await fundedSponsor(request, '风尚家电（样板）')
    const tea = await fundedSponsor(request, '云岭茶舍（样板）')
    await allowRewardMethods(request, tea.token, ['PLATFORM', 'OFFLINE_REDEEM'])
    const node = await mapWithAchievement(request, tea.token)
    const base = unique('Home boards ')
    const dryer = await boardPublication(request, platform.token, { title: `${base} dryer`, name: '体验豪华大力吹风机',
      intro: '"3层"丝柔科技，一吹即干、不伤发。', openForMs: 2 * 24 * HOUR + 5 * HOUR + 30 * 60_000, timeLimitSec: 600,
      reward: 300, questions: 5 })
    const leaf = await boardPublication(request, tea.token, { title: `${base} leaf`, name: '一片叶子背后的山',
      intro: '西双版纳的气候、古树茶与台地茶、遮阴树与生物多样性。', openForMs: 6 * HOUR + 30 * 60_000, timeLimitSec: 300,
      reward: 100, questions: 3, redeem: '试饮装。到柜台出示领取。\n每人一份。', cover: true, node })
    const me = await taker(request, 'Board')
    // The boards are drawn with the newest first; the home's own default is the highest reward (Q127 H, ①s).
    await run(request, me.token, 'QB_SETTINGS_SAVE', { feedSort: 'NEWEST' })
    await untilLive(request, me.token, dryer)
    await untilLive(request, me.token, leaf)
    // Started, not finished: the card's "答题中" tag after the name.
    await run(request, me.token, 'QB_ATTEMPT_START', { publicationId: leaf })

    // Only the board's two in the feed's answer (the other tests' publications would push them around); the rest of
    // the answer as the server gave it. `mode` makes a later answer hang (①c, the pull's spinner) or fail (①d).
    const ours = new Set([dryer, leaf])
    let mode: 'pass' | 'hang' | 'offline' | 'server' = 'pass'
    const held: Route[] = []
    const ourTwo = async (route: Route) => {
      const response = await route.fetch()
      const body = await response.json() as { items?: { publicationId?: string }[] }
      body.items = (body.items ?? []).filter((item) => ours.has(item.publicationId ?? ''))
      await route.fulfill({ response, json: body })
    }
    await page.route(FEED, async (route) => {
      if (mode === 'hang') {
        held.push(route)
        return
      }
      if (mode === 'offline') return route.abort('internetdisconnected')
      if (mode === 'server') return route.fulfill({ status: 500, contentType: 'application/problem+json',
        body: JSON.stringify({ status: 500, title: 'Internal Server Error' }) })
      await ourTwo(route)
    })

    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true,
      get: () => sessionStorage.getItem('e2e-offline') === null }))
    await signIn(page, '/taker/', me.email)
    const home = page.getByTestId('home')
    await expect(home).toBeVisible()
    const cards = home.getByTestId('feed-card')
    await expect(cards).toHaveCount(2)
    // ①: newest first, the prize then the platform's Kudos; the time left is drawn.
    await expect(cards.nth(0).getByTestId('feed-card-name')).toContainText('一片叶子背后的山')
    await expect(cards.nth(0).getByTestId('feed-card-badge')).toHaveText('答题中')
    await expect(cards.nth(0).getByTestId('feed-card-gains')).toHaveText(/点亮\s*1\s*个技能点\s*·\s*成就「古树茶寻访者」/)
    await expect(cards.nth(0).getByTestId('feed-card-picture')).toBeVisible()
    await expect(cards.nth(0).getByTestId('feed-card-left')).toHaveText(/还剩\s*6\s*小时$/)
    await expect(cards.nth(0).getByTestId('feed-card-reward-text')).toHaveText('试饮装')
    await expect(cards.nth(0).getByTestId('feed-card-prize-value')).toHaveText(/值\s*100\s*学分/)
    await expect(cards.nth(1).getByTestId('feed-card-left')).toHaveText(/还剩\s*2\s*天\s*5\s*小时$/)
    await expect(cards.nth(1).getByTestId('feed-card-reward')).toHaveText(/最高\s*300\s*学分/)
    await expect(home.getByTestId('list-end')).toBeVisible()
    await boardShot(page, '① Feed', 'Feed-390.png')
    await home.getByTestId('list-end').scrollIntoViewIfNeeded()
    await boardShot(page, '① 列表末尾', 'Feed-end-390.png')
    await page.evaluate(() => window.scrollTo(0, 0))

    // ⑦d 5: pulled past the threshold, the spinner shows while the new feed is read; the cards stay.
    mode = 'hang'
    await pullDown(page, 160)
    await expect(page.getByTestId('home-pull')).toHaveAttribute('data-state', 'refreshing')
    await expect(cards).toHaveCount(2)
    await boardShot(page, '⑦d 下拉刷新', 'Feed-pull-390.png')
    mode = 'pass'
    // Held answers go through the same filter (a fallback would reach the server unfiltered: every test's cards).
    for (const route of held.splice(0)) await ourTwo(route)
    await expect(page.getByTestId('home-pull')).toHaveAttribute('data-state', 'idle')
    await expect(cards).toHaveCount(2)

    // ①b with a search: ⑦c's row, "显示答过的" kept under it. (Q122a: the home's own `/?q=`; the search page's
    // results are board ⑫, in search-boards.spec.ts.)
    await page.goto('/taker/?q=%E6%B2%A1%E6%9C%89%E8%BF%99%E7%A7%8D%E9%97%AE%E7%AD%94')
    await expect(page.getByTestId('home-empty')).toContainText('没有找到“没有这种问答”的知识问答或发起方')
    await expect(page.getByTestId('home-empty')).toContainText('换个说法试试。')
    await expect(page.getByTestId('home-clear-filters')).toHaveCount(0)
    await boardShot(page, '①b 搜索无结果（⑦c）', 'FeedEmpty-search-390.png')

    // ①b with a filter: the same row; "清除筛选" brings the cards back.
    await page.goto('/taker/')
    await expect(cards).toHaveCount(2)
    await page.getByTestId('feed-filters-open').click()
    await page.getByTestId('feed-filter-sponsor').fill('没有这个发起方')
    await page.getByTestId('feed-filters-apply').click()
    await expect(page.getByTestId('feed-filters')).toBeHidden()
    await expect(page.getByTestId('home-empty')).toContainText('没有符合的知识问答')
    await expect(page.getByTestId('home-clear-filters')).toContainText('清除筛选')
    await boardShot(page, '①b 筛选后为空（⑦c）', 'FeedEmpty-filter-390.png')
    await page.getByTestId('home-clear-filters').click()
    await expect(cards).toHaveCount(2)

    // ①b with nothing open at all.
    ours.clear()
    await page.reload()
    await expect(page.getByTestId('home-empty')).toBeVisible()
    await expect(page.getByTestId('home-search')).toBeVisible()
    await boardShot(page, '①b FeedEmpty', 'FeedEmpty-390.png')

    // ①c: the feed not yet answered: grey placeholders (after the 0.3 s the frame waits before drawing them).
    mode = 'hang'
    await page.reload()
    await expect(page.getByTestId('feed-loading')).toBeVisible()
    await expect(page.getByTestId('feed-loading').locator('[data-slot="skeleton"]').first()).toBeVisible()
    await boardShot(page, '①c FeedLoading', 'FeedLoading-390.png')
    for (const route of held.splice(0)) await route.abort()

    // ①d: offline, then the server's error.
    // The device says it is offline (the init script reads the flag), so a failed read is the network's, not the
    // service's (which the client would take for maintenance).
    mode = 'offline'
    await page.evaluate(() => sessionStorage.setItem('e2e-offline', '1'))
    await page.reload()
    await expect(page.getByTestId('home-error')).toHaveAttribute('data-reason', 'offline')
    await boardShot(page, '①d FeedError（离线）', 'FeedError-offline-390.png')
    await page.evaluate(() => sessionStorage.removeItem('e2e-offline'))
    mode = 'server'
    await page.reload()
    await expect(page.getByTestId('home-error')).toHaveAttribute('data-reason', 'server')
    await expect(page.getByTestId('home-error')).toContainText('服务器出错了。稍后点"重试"。')
    await boardShot(page, '①d FeedError（服务器）', 'FeedError-server-390.png')
  })
})
