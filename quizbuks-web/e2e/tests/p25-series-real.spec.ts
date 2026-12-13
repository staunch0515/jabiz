import type { APIRequestContext, Page } from '@playwright/test'
import { animationsSettled } from '@jabiz/ui/testing/playwright'
import { boardShot } from './boards'
import { reviewerFor } from './operators'
import { operatorTree } from './tree'
import { query } from './content'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage } from './sponsor-pages'
import { expect, prepareQuizbuks, regionOfLocale, run, signIn, test } from './support'

/*
 * P25 (sponsor walk B-2: S18, S19, S33; taker ② ⑱) in the real app, no route mocked: a publication that is issue 3
 * of the series 「一叶一山」 is written 「一片叶子背后的山 · 第 3 期」 where the Sponsor sees it, the taker who asked
 * about it is 「中级茶客」 on the Sponsor's tier graph, the taker's start page says the series on the Sponsor's row,
 * and a skill waiting for the scheduled issue 4 says so. The shots (`*-390.png`, `*-1440.png`, light and dark) are for
 * the pull request's table.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const zh = (text: string) => ({ zh: text })
const LEAF = '一片叶子背后的山'
const SERIES = '一叶一山'

/** A graph of the Sponsor's, put in effect as the editor does: saved, submitted, approved by its operator. */
async function inEffect(request: APIRequestContext, token: string, name: string, kind: 'TIERS' | 'KNOWLEDGE',
  nodes: object[]): Promise<{ treeId: string; nodeIds: Record<string, string> }> {
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: zh(name) })
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: zh(name), kind, nodes })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: `${name} is in effect`, timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), nodeIds: saved.nodeIds as Record<string, string> }
}

async function appearance(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await animationsSettled(page)
}

/** Both appearances of the page as it is now, at the width given, after the transitions settle. */
async function shots(page: Page, board: string, file: string, width: number) {
  await appearance(page, 'light')
  await boardShot(page, `${board} (light)`, `${file}-${width}.png`, { fullPage: width < 800 })
  await appearance(page, 'dark')
  await boardShot(page, `${board} (dark)`, `${file}-dark-${width}.png`, { fullPage: width < 800 })
  await page.emulateMedia({ colorScheme: 'light' })
}

test('P25: 「第 3 期」 and 「中级茶客」 where the Sponsor and the taker see them, and the skill waiting for 第 4 期', async ({
  page, request, browser }) => {
  test.setTimeout(600_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await publishedPage(request, sponsor.token, '每天现泡的云南茶')
  // The level: a tier graph whose 「中级茶客」 a pass of issue 3 lights.
  const ladder = await inEffect(request, sponsor.token, '茶客层级', 'TIERS', [
    { key: 'middle', name: zh('中级茶客'), condition: { op: 'ALL', items: [{ passed: true }] } }])
  const knowledge = await inEffect(request, sponsor.token, '茶山', 'KNOWLEDGE', [
    { key: 'zy', name: zh('制茶的一年'), condition: { op: 'ALL', items: [{ passed: true }] } }])
  const leaf = await livePublication(request, sponsor, LEAF, { series: SERIES, issueNo: 3, treeId: ladder.treeId,
    treeNodeId: ladder.nodeIds.middle }, { language: 'zh' })
  // Issue 4, approved and starting tomorrow, on the knowledge graph's skill (⑱).
  const tomorrow = Date.now() + 86_400_000
  await livePublication(request, sponsor, '遮阴树与生物多样性', { series: SERIES, issueNo: 4, treeId: knowledge.treeId,
    treeNodeId: knowledge.nodeIds.zy, startAt: new Date(tomorrow).toISOString(),
    endAt: new Date(tomorrow + 7 * 86_400_000).toISOString() }, { language: 'zh' })

  const me = await taker(request, '林小满')
  await untilLive(request, me.token, leaf)
  const started = await run(request, me.token, 'QB_ATTEMPT_START', { publicationId: leaf })
  const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
  await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId: leaf,
    answers: questions.map((q) => ({ questionNo: q.no, selected: q.options.filter((o) => o.text === 'Rye')
      .map((o) => o.no) })) })
  await expect.poll(async () => {
    const maps = await query(request, me.token, 'qb.app.trees', { treeId: ladder.treeId })
    return Number(maps[0]?.litNodes ?? 0)
  }, { message: '中级茶客 is lit', timeout: 180_000, intervals: [5_000] }).toBe(1)
  await run(request, me.token, 'QB_CONVERSATION_OPEN', { publicationId: leaf, body: '试饮装可以留到周末再来拿吗？' })
  const notice = await run(request, sponsor.token, 'QB_BROADCAST_SAVE', { publicationId: leaf, regions: ['GLOBAL'],
    title: zh('今晚 8 点截止，试饮装还有 38 份'), body: zh('一片叶子背后的山今晚 8 点截止。') })
  await run(request, sponsor.token, 'QB_BROADCAST_SEND', { broadcastId: notice.broadcastId,
    baseRevision: notice.revision })
  // A draft to show the editor's fields (not drawn on S11 yet: the owner agreed on 12-10).
  const quiz = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: '遮阴树 quiz', timeLimitSec: 300,
    language: 'zh' })
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId: quiz.quizId, stem: 'Which bread?', points: 1,
    options: [{ text: 'Rye', correct: true }, { text: 'None' }] })
  const version = await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId: quiz.quizId })
  const draft = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
    name: '遮阴树与生物多样性', series: SERIES, issueNo: 5 })

  await signIn(page, '/sponsor/', sponsor.email)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width < 800 ? 844 : 900 })
    // S18: the list row and the heading.
    await page.goto('/sponsor/scholars/conversations')
    await expect(page.getByTestId('conv-row').first()).toContainText(`${LEAF} · 第 3 期`)
    if (width < 800) await page.getByTestId('conv-row').first().click()
    await expect(page.getByTestId('conv-about')).toHaveText(`答「${LEAF}」第 3 期时问的 · 合格 1 分 · 中级茶客`)
    await shots(page, 'S18', 'p25-s18', width)
    // S19: the notice's row.
    await page.goto('/sponsor/scholars/notices')
    await expect(page.getByText(`${LEAF} · 第 3 期`).first()).toBeVisible()
    await shots(page, 'S19', 'p25-s19', width)
    // S19-2: a new notice, once saved by itself, says so.
    if (width > 800) {
      await page.getByTestId('notice-new').click()
      await page.getByTestId('notice-title').fill('周末试饮装还有')
      await expect(page.getByTestId('notice-save-state')).toHaveText('草稿 · 已自动保存', { timeout: 30_000 })
      await shots(page, 'S19-2', 'p25-s19-autosaved', width)
    }
    // S33: the public page's preview.
    await page.goto('/sponsor/company/page')
    await expect(page.getByTestId('s33-preview-challenge').filter({ hasText: LEAF }).first())
      .toContainText(`${LEAF} · 第 3 期`)
    await shots(page, 'S33', 'p25-s33', width)
    // S10–S12: the list's row and the editor's fields.
    await page.goto('/sponsor/publications')
    await expect(page.getByText(`${LEAF} · 第 3 期`).first()).toBeVisible()
    await shots(page, 'S10', 'p25-s10', width)
    await page.goto(`/sponsor/publications/${draft.publicationId}?section=name`)
    await expect(page.getByTestId('publication-series')).toHaveValue(SERIES)
    await expect(page.getByTestId('publication-issue')).toHaveValue('5')
    await shots(page, 'S11 (fields not drawn)', 'p25-s11-fields', width)
  }

  const context = await browser.newContext({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    viewport: { width: 390, height: 844 }, hasTouch: true })
  await regionOfLocale(context, 'zh-CN')
  const app = await context.newPage()
  await signIn(app, '/taker/', me.email)
  // ②: the Sponsor's row says the series and the issue in place of the slogan.
  await app.goto(`/taker/p/${leaf}`)
  await expect(app.getByTestId('detail-sponsor-slogan')).toHaveText(`${SERIES} · 第 3 期`)
  await shots(app, '②', 'p25-taker-start', 390)
  // ⑱: the skill waiting for the scheduled issue 4.
  await app.goto(`/taker/maps/${knowledge.treeId}`)
  await expect(app.getByTestId('node-row-summary').first()).toHaveText(`等「${SERIES}」第 4 期`)
  await shots(app, '⑱', 'p25-taker-skills', 390)
  await context.close()
})
