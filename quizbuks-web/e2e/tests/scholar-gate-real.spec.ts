import type { APIRequestContext, Page } from '@playwright/test'
import { boardShot } from './boards'
import { contentAdmin } from './legal'
import { answerQuiz } from './launch-loop'
import { operatorWithLead } from './operators'
import { taker } from './play'
import { boundPublicationOf } from './tree'
import { adminToken, expect, PASSWORD, prepareQuizbuks, run, setControlledParam, setDark, signIn,
  test, tokenOf, unique } from './support'

/*
 * T2 (boards ㊹ ㊹b ㊹c, without stand-ins): becoming a scholar on the platform's own map. The administrators put a
 * platform map in effect (成为学者, and four skills that need it first), an operator's official account publishes
 * the gate quiz on its first node, and the scholar gate (`qb.tree.gate.scholar-node`) names that node. A new Taker
 * then meets ㊹ (no ←, no tab bar, the small map), starts the official quiz (㊹b), passes it (㊹c: the brand, the
 * way on in the box, "看技能图") and opens the platform map from there; their home is no longer gated.
 *
 * The gate is global: while it is set every other Taker is refused Sponsors' quizzes. The suite runs on one worker,
 * so no other test runs meanwhile; the gate is cleared (empty = off, `ScholarGate`) before and after, also when a
 * step fails, and before the test in case an earlier run stopped half way.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

const GATE = 'qb.tree.gate.scholar-node'

/** The board's screenshot in the light appearance, then the dark (T2: both for the pull request's table). */
async function shots(page: Page, name: string, file: string) {
  await boardShot(page, name, `${file}-390.png`, { fullPage: true })
  await setDark(page, true)
  await boardShot(page, `${name} (dark)`, `${file}-dark-390.png`, { fullPage: true })
  await setDark(page, false)
}
const GATE_KIND = { type: 'text', maxLength: 73 }
const NEXT = ['学者基本功', '读懂知识问答', '奖励与学分', '技能图怎么看']

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
  await setControlledParam(request, GATE, '', GATE_KIND)
})

/** The platform's map for Takers: 成为学者 (a pass) and four skills that need it lit first. */
async function scholarMap(request: APIRequestContext) {
  const writer = await tokenOf(request, await contentAdmin(request, 'Maps'), PASSWORD, 'admin')
  const name = { zh: unique('好好学习吧技能图 '), en: unique('Platform skills ') }
  const tree = await run(request, writer, 'QB_TREE_CREATE', { ownerKind: 'PLATFORM', subjectKind: 'TAKER', name })
  const passed = { op: 'ALL', items: [{ passed: true }] }
  const after = { op: 'ALL', items: [{ node: 'scholar', beforeAnswer: true }, { passed: true }] }
  const saved = await run(request, writer, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name, nodes: [
      { key: 'scholar', name: { zh: '成为学者', en: 'Become a scholar' }, condition: passed },
      ...NEXT.map((zh, index) => ({ key: `next${index}`, name: { zh, en: `Next ${index + 1}` }, condition: after })),
    ] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, writer, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId,
    decision: 'APPROVE' })
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.admin.trees', { headers: { Authorization: `Bearer ${writer}` },
      data: { params: {}, sorts: [{ field: 'treeId', asc: false }], limit: 100 } })
    expect(response.status(), await response.text()).toBe(200)
    return (((await response.json()).items ?? []) as Record<string, unknown>[])
      .find((row) => row.treeId === tree.treeId)?.currentVersionId ?? null
  }, { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  return { treeId: String(tree.treeId), scholar: (saved.nodeIds as Record<string, string>).scholar }
}

test('㊹2 → ㊹b, ㊹2 → play → ㊹c on the platform\'s own map: the official quiz, 看技能图 (T2)',
  async ({ page, request }) => {
    test.setTimeout(400_000)
    const map = await scholarMap(request)
    const operator = await operatorWithLead(request, 'Official')
    const quiz = await boundPublicationOf(request, operator.sponsorToken, map.treeId, map.scholar, '认识好好学习吧',
      { questions: 3, endInMs: 300 * 86_400_000 })
    const me = await taker(request, '林')
    try {
      await setControlledParam(request, GATE, `${map.treeId}/${map.scholar}`, GATE_KIND)
      await signIn(page, '/taker/', me.email)

      // The home is gated: its first row leads to becoming a scholar.
      await expect(page.getByTestId('feed-scholar-notice')).toBeVisible()

      // ㊹2 (v294): stands alone (no ←, no tab bar); the title, one sentence, the quiz's block and the fixed 「开始挑战」.
      await page.goto('/taker/become-scholar')
      await expect(page.getByTestId('scholar-intro-quiz')).toBeVisible()
      await expect(page.getByTestId('header-back')).toHaveCount(0)
      await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('先成为学者')
      await expect(page.getByTestId('scholar-intro-text')).toHaveText('答完 3 道题，合格就能开始挑战发起方的知识问答。')
      await expect(page.getByTestId('scholar-intro-quiz-name')).toHaveText('认识好好学习吧')
      await expect(page.getByTestId('scholar-intro-facts')).toContainText('3 题 · ')
      await expect(page.getByTestId('scholar-intro-map')).toHaveCount(0)
      await expect(page.getByTestId('scholar-intro-start')).toHaveText('开始挑战')
      await shots(page, '㊹2 ScholarIntro2 (real)', 'ScholarIntro-real')

      // ㊹b: the quiz's block opens the official quiz's rules, its gains in the official box, no tab bar.
      await page.getByTestId('scholar-intro-quiz').click()
      await expect(page).toHaveURL(new RegExp(`/p/${quiz.publicationId}$`))
      await expect(page.getByTestId('detail-platform-map')).toBeVisible()
      await expect(page.locator('[data-official="true"]')).toContainText('点亮「成为学者」')
      await expect(page.locator('[data-official="true"]')).toContainText('你的第一个技能点')
      await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
      await shots(page, '㊹b ScholarStart (real)', 'ScholarStart-real')

      // ㊹2's 「开始挑战」 goes straight to the first question.
      await page.goBack()
      await page.getByTestId('scholar-intro-start').click()
      await expect(page).toHaveURL(/\/play\//)
      await answerQuiz(page, 3)
      // ㊹c: passed and lit; the way on is in the box; the foot is 看答案解析 + 看技能图.
      await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
      await expect(page.getByTestId('result-lit-count')).toHaveText('点亮了「成为学者」')
      await expect(page.getByTestId('result-gate-action')).toBeVisible()
      // ㊹c (v289): the box's small map draws the four nodes the lighting opened under it, each 「可挑战」.
      await expect(page.getByTestId('result-lit-opened')).toHaveCount(4)
      await expect(page.getByTestId('result-lit-map-ready')).toHaveCount(4)
      // ㊹c (v289/v290): the top bar carries 「分享成绩」 like ③.
      await expect(page.getByTestId('result-share')).toHaveAccessibleName('分享成绩')
      await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
      const seeMap = page.getByTestId('result-map')
      await expect(seeMap).toHaveText('看技能图')
      await shots(page, '㊹c ScholarResult (real)', 'ScholarResult-real')

      // 看技能图: the platform map, 成为学者 lit.
      await seeMap.click()
      await expect(page).toHaveURL(new RegExp(`/maps/${map.treeId}`))
      await expect(page.getByTestId('map-progress')).toContainText('点亮 1 个')

      // A scholar now: the home is not gated any more.
      await page.goto('/taker/')
      await expect(page.getByTestId('home')).toBeVisible()
      await expect(page.getByTestId('feed-scholar-notice')).toHaveCount(0)
    } finally {
      await setControlledParam(request, GATE, '', GATE_KIND)
    }
  })
