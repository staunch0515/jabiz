import type { APIRequestContext } from '@playwright/test'
import { answerQuiz } from './launch-loop'
import { boardShot } from './boards'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { allowRewardMethods } from './publishing'
import { livePublication, publishedPage } from './sponsor-pages'
import { boundPublicationOf, operatorTree } from './tree'
import { expect, prepareQuizbuks, run, signIn, test } from './support'

/*
 * Q121c: the result at 390 px in Chinese as boards ③ Result and ③b ResultFail draw it, with the data of the boards
 * (云岭茶舍, a prize to collect at its place, the node 古茶树 of the map 茶山 that opens 山头与产区 and 台地茶). The
 * screenshots (`*-390.png`) are kept in the test's output for the pull request's table (the workflow uploads them,
 * passing or not); the words, order and states themselves are asserted in the unit tests (pages/result.test.tsx).
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/**
 * The Sponsor's map 茶山 in effect: 古茶树 (a pass, granting the achievement 古树茶寻访者) opens 山头与产区 and 台地茶
 * (古茶树 lit before answering, a pass).
 */
async function teaHills(request: APIRequestContext, token: string) {
  const name = { zh: '茶山', en: 'Tea hills' }
  const achievement = await run(request, token, 'QB_ACHIEVEMENT_SAVE', { name: { zh: '古树茶寻访者' },
    description: { zh: '走过一座茶山' } })
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name })
  const after = { op: 'ALL', items: [{ node: 'trees', beforeAnswer: true }, { passed: true }] }
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name, nodes: [
      { key: 'trees', name: { zh: '古茶树', en: 'Old tea trees' }, achievementId: achievement.achievementId, condition: { op: 'ALL', items: [{ passed: true }] } },
      { key: 'hills', name: { zh: '山头与产区', en: 'Hills and regions' }, condition: after },
      { key: 'terrace', name: { zh: '台地茶', en: 'Terrace tea' }, condition: after },
    ] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), trees: (saved.nodeIds as Record<string, string>).trees }
}

test('boards ③ Result and ③b ResultFail at 390 px (Q121c)', async ({ page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await fundedSponsor(request, '云岭茶舍（样板）')
  await publishedPage(request, sponsor.token, '一杯好茶')
  await allowRewardMethods(request, sponsor.token, ['PLATFORM', 'DIGITAL_PRIZE', 'OFFLINE_REDEEM'])
  const map = await teaHills(request, sponsor.token)
  const bound = await boundPublicationOf(request, sponsor.token, map.treeId, map.trees, '古树普洱入门', { questions: 2,
    reward: 100, endInMs: 29 * 86_400_000 + 3_600_000,
    prize: { method: 'OFFLINE_REDEEM', description: '古树普洱试饮装 1 份。到店出示即可，每人限领一次。' } })
  // In Chinese: the feed lists only the languages the taker reads (zh here, Q59a), as the boards' Sponsor's are.
  const other = await livePublication(request, sponsor, '饮茶习惯与选茶指南', {}, { language: 'zh' })
  const failing = await livePublication(request, sponsor, '一杯好茶的水温与时间', {}, { language: 'zh' })
  const me = await taker(request, '林')
  await untilLive(request, me.token, other)
  await untilLive(request, me.token, failing)

  // The share card as board ③ draws it: the publication's referral offer, laid over its row (as start-boards does:
  // a referral offer is not what this test is about, and its setting up takes a budget of its own).
  await page.route('**/api/queries/qb.app.publication', async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: Record<string, unknown>[] }
    body.items = (body.items ?? []).map((row) => row.publicationId === bound.publicationId
      ? { ...row, referral: JSON.stringify({ quota: 50, method: 'OFFLINE_REDEEM', amount: 100,
        description: '古树普洱试饮装 1 份', referrerRequires: 'PASSED', refereeRules: [], days: 7 }) }
      : row)
    await route.fulfill({ response, json: body })
  })

  // ③: passed, a prize to collect at the Sponsor's place, 古茶树 lit (once the event is delivered) and what it opened.
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/p/${bound.publicationId}`)
  await page.getByTestId('detail-start').click()
  await answerQuiz(page, 2)
  await expect(page.getByTestId('result-reward')).toHaveAttribute('data-status', 'REDEEM')
  await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
  await expect(page.getByTestId('result-lit-opened')).toHaveCount(2)
  await expect(page.getByTestId('result-achievement')).toContainText('古树茶寻访者')
  await expect(page.getByTestId('result-referral-line')).toHaveText('朋友 7 天内合格，你也得到古树普洱试饮装 1 份 · 值 100 学分')
  await expect(page.getByTestId('result-more-row').first()).toBeVisible()
  await boardShot(page, '③ Result', 'Result-390.png', { fullPage: true })

  // ③b: not passed: no reward, nothing lit.
  const started = await run(request, me.token, 'QB_ATTEMPT_START', { publicationId: failing })
  await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId: failing, answers: [] })
  await page.goto(`/taker/result/${started.attemptId}`)
  await expect(page.getByTestId('result-none')).toBeVisible()
  await expect(page.getByTestId('result-more-row').first()).toBeVisible()
  // The board: a short page keeps its two buttons at the bottom of the screen, right above the bottom menu.
  const actions = await page.getByTestId('result-actions').boundingBox()
  const menu = await page.getByRole('navigation', { name: 'App' }).boundingBox()
  expect(actions && menu && Math.abs(actions.y + actions.height - menu.y)).toBeLessThanOrEqual(1)
  await boardShot(page, '③b ResultFail', 'ResultFail-390.png', { fullPage: true })
})
