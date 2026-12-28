import { animationsSettled } from '@jabiz/ui/testing/playwright'
import type { APIRequestContext, Page, Route } from '@playwright/test'
import { boardShot } from './boards'
import { expect, prepareQuizbuks, run, signIn, test } from './support'
import { png, POLICY, upload } from './content'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods } from './publishing'
import { livePublication, publishedPage } from './sponsor-pages'
import { operatorTree } from './tree'

/*
 * Q122a (boards ⑫ Search with ⑦c's and ⑦d's lines, ⑭ Drawer): the search and the drawer at 390 px in Chinese, for the
 * pull request's table. The other tests' publications and Sponsors are left out of the answers (and the tabs' numbers
 * counted from what is left) so the page shows the board's own.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const HOUR = 3_600_000

/** The Sponsor's map in effect with one node, whose pass lights it and grants the achievement (the row's green line). */
async function mapWithAchievement(request: APIRequestContext, token: string) {
  const achievement = await run(request, token, 'QB_ACHIEVEMENT_SAVE', { name: { zh: '普洱入门' },
    description: { zh: '泡好一杯普洱' } })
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

/** A screenshot kept under the name of the pull request's table, light and dark (`boardShot`). */
async function shot(page: Page, name: string, file: string) {
  await boardShot(page, name, file)
}

/** The words searched: "茶" as the board, in the address. */
const TEA = encodeURIComponent('茶')

test.describe('the search and the drawer at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('⑫ the rows and both tabs, ⑦c none found (and with a filter), ⑦d loading, ⑭ the drawer', async ({ page, request }) => {
    test.setTimeout(240_000)
    const tea = await fundedSponsor(request, '云岭茶舍（样板）')
    const white = await fundedSponsor(request, '福鼎白茶坊（样板）')
    await allowRewardMethods(request, tea.token, ['PLATFORM', 'OFFLINE_REDEEM'])
    const node = await mapWithAchievement(request, tea.token)
    const teaHandle = await publishedPage(request, tea.token, '一杯好茶')
    const whiteHandle = await publishedPage(request, white.token, '白茶')
    const cover = await upload(request, tea.token, POLICY.image, 'cover.png', 'image/png', png(480, [46, 125, 90]))
    const now = Date.now()
    // The feed is newest first: the year's first, so that the leaf leads as on the board.
    const year = await livePublication(request, white, '白茶的年份怎么看', {
      endAt: new Date(now + 3 * 24 * HOUR + 5 * HOUR + 30 * 60_000).toISOString(),
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 50 }],
    }, { language: 'zh' })
    const leaf = await livePublication(request, tea, '古树普洱的三种冲泡', {
      endAt: new Date(now + 6 * HOUR + 30 * 60_000).toISOString(), rewardMethod: 'OFFLINE_REDEEM',
      redeemDescription: '古树普洱试饮装。到柜台出示领取。', maxWinners: 5, treeId: node.treeId, treeNodeId: node.nodeId,
      tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 100 }],
    }, { language: 'zh', cover }, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 95,
      watchToAnswer: true })
    const me = await taker(request, 'Search board')
    // The boards are drawn with the newest first; the home's own default is the highest reward (Q127 H, ①s).
    await run(request, me.token, 'QB_SETTINGS_SAVE', { feedSort: 'NEWEST' })
    await untilLive(request, me.token, leaf)
    await untilLive(request, me.token, year)

    // Only the board's in the answers, newest first as the server gave them; the tabs' numbers of what is left. `hang`
    // keeps a later answer of the quizzes from coming (⑦d).
    const quizzes = new Set([leaf, year])
    const sponsors = new Set([teaHandle, whiteHandle])
    let hang = false
    const held: Route[] = []
    const only = (keep: (item: Record<string, unknown>) => boolean) => async (route: Route) => {
      if (hang) {
        held.push(route)
        return
      }
      const response = await route.fetch()
      const body = await response.json() as { items?: Record<string, unknown>[]; total?: number }
      body.items = (body.items ?? []).filter(keep)
      if (body.total !== undefined) body.total = body.items.length
      await route.fulfill({ response, json: body })
    }
    await page.route('**/api/queries/qb.app.feed', only((item) => quizzes.has(String(item.publicationId))))
    await page.route('**/api/queries/qb.app.search-sponsors', only((item) => sponsors.has(String(item.handle))))

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ⑫: the box, the two tabs with their numbers, the rows.
    await page.goto(`/taker/search?q=${TEA}`)
    const rows = page.getByTestId('search-row')
    await expect(rows).toHaveCount(2)
    await expect(page.getByTestId('feed-search')).toHaveValue('茶')
    await expect(page.getByTestId('search-tab-quizzes')).toHaveText(/知识问答\s*2/)
    await expect(page.getByTestId('search-tab-sponsors')).toHaveText(/发起方\s*2/)
    await expect(rows.nth(0).getByTestId('search-row-title')).toHaveText('古树普洱的三种冲泡')
    await expect(rows.nth(0).getByTestId('search-row-length')).toHaveText('1:35')
    await expect(rows.nth(1).getByTestId('search-row-length')).toHaveCount(0)
    await expect(rows.nth(0).getByTestId('feed-card-left')).toHaveText(/还剩\s*6\s*小时$/)
    await expect(rows.nth(0).getByTestId('feed-card-left')).toHaveAttribute('data-soon', 'true')
    await expect(rows.nth(0).getByTestId('search-row-reward')).toHaveText(/古树普洱试饮装\s*·\s*值\s*100\s*学分/)
    await expect(rows.nth(0).getByTestId('search-row-gains')).toHaveText(/点亮\s*1\s*个技能点\s*·\s*成就「普洱入门」/)
    // Q122a3: the whole line shows, wrapped as the board's (nothing cut off at its right).
    expect(await rows.nth(0).getByTestId('search-row-gains-text').evaluate((line) => line.scrollWidth <= line.clientWidth))
      .toBe(true)
    await expect(rows.nth(1).getByTestId('feed-card-left')).toHaveText(/还剩\s*3\s*天\s*5\s*小时$/)
    await expect(rows.nth(1).getByTestId('search-row-reward')).toHaveText(/最高\s*50\s*学分/)
    await expect(rows.nth(1).getByTestId('search-row-gains')).toHaveCount(0)
    await shot(page, '⑫ Search', 'Search-390.png')

    // The tab "发起方": each Sponsor with how many of its quizzes are open, leading to its page.
    await page.getByTestId('search-tab-sponsors').click()
    await expect(page.getByTestId('search-sponsor')).toHaveCount(2)
    await expect(page.getByTestId('search-sponsor').filter({ hasText: '云岭茶舍' }).getByTestId('search-sponsor-open'))
      .toHaveText('1 个知识问答进行中')
    await shot(page, '⑫ 发起方标签', 'Search-sponsors-390.png')

    // ⑦c: nothing of either kind; no filter, no button (as the board: nothing under it).
    await page.goto(`/taker/search?q=${encodeURIComponent('没有这种问答')}`)
    const empty = page.getByTestId('search-empty')
    await expect(empty).toContainText('没有找到“没有这种问答”的知识问答或发起方')
    await expect(empty).toContainText('换个说法试试。')
    await expect(page.getByTestId('search-clear-filters')).toHaveCount(0)
    await expect(page.getByTestId('search-show-answered')).toHaveCount(0)
    await shot(page, '⑫ 没有结果（⑦c）', 'SearchEmpty-390.png')

    // ⑦c with a filter: "清除筛选" across the row, and it brings the search back without it. (No Sponsor found
    // either, so that the sentence is the one of both kinds.) The search's head has no filters' button (board ⑫,
    // T3): the filter is the home's, chosen there.
    sponsors.clear()
    await page.goto(`/taker/search?q=${TEA}`)
    await expect(rows).toHaveCount(2)
    await expect(page.getByTestId('feed-filters-open')).toHaveCount(0)
    await page.goto('/taker/')
    await page.getByTestId('feed-filters-open').click()
    await page.getByTestId('feed-filter-sponsor').fill('没有这个发起方')
    await page.getByTestId('feed-filters-apply').click()
    await expect(page.getByTestId('feed-filters')).toBeHidden()
    // In the page, not by loading it again: the filters live while the app is open.
    await page.getByTestId('bottom-menu').getByRole('link', { name: '搜索' }).click()
    await page.getByTestId('feed-search').fill('茶')
    await page.getByTestId('feed-search').press('Enter')
    await expect(page.getByTestId('search-clear-filters')).toHaveText('清除筛选')
    await shot(page, '⑫ 有筛选时没有结果（⑦c）', 'SearchEmpty-filter-390.png')
    await page.getByTestId('search-clear-filters').click()
    await expect(rows).toHaveCount(2)

    // ⑦d: the first page not yet answered: grey rows, no spinner.
    hang = true
    await page.reload()
    await expect(page.getByTestId('search-loading')).toBeVisible()
    await expect(page.getByTestId('search-row-placeholder')).toHaveCount(4)
    await shot(page, '⑫ 加载中（⑦d）', 'SearchLoading-390.png')
    hang = false
    for (const route of held.splice(0)) await route.abort()

    // ⑭: the drawer from the head's picture.
    await page.goto('/taker/history')
    await page.getByTestId('head-avatar').click()
    const drawer = page.getByTestId('drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByTestId('drawer-become-sponsor')).toBeVisible()
    await expect(drawer.getByTestId('drawer-sign-out')).toBeVisible()
    // Q122a2: not half way in (the first picture showed a white edge only).
    await animationsSettled(page)
    await shot(page, '⑭ Drawer', 'Drawer-390.png')
  })
})
