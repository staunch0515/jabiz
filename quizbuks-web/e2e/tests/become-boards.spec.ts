import type { APIRequestContext, Page } from '@playwright/test'
import { answerQuiz } from './launch-loop'
import { boardShot } from './boards'
import { reviewerFor } from './operators'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication } from './sponsor-pages'
import { boundPublicationOf, operatorTree } from './tree'
import { expect, prepareQuizbuks, run, setDark, signIn, test } from './support'

/*
 * Q123a: becoming a scholar (boards ㊹ ㊹b ㊹c ㊹d ㊹e ㊹f) and becoming a Sponsor (㉕ ㉕b ㉕c ㉕d ㉕e ㉕f) at 390 px in
 * Chinese, for the pull request's table. The gates are global parameters (`qb.tree.gate.*`): publishing them here
 * would close every other test's quizzes, so the map is a Sponsor's map shaped like ㊸'s two gate nodes, and the
 * template `qb.app.platform-gates` and the publication's `treeOwnerKind` / `nodeGates` are answered over the server's
 * own answer (the refusal itself is ScholarGateIT's). The words and states are asserted in the unit tests
 * (become/become.test.tsx, PublicationContent.test.tsx, result.test.tsx, review.test.tsx).
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const NAME = { zh: '好好学习吧技能图', en: 'Platform skills' }

/**
 * ㊸'s two gates as one map: 成为学者 (a pass), 学者基本功 (a pass) and 成为发起方 (two of: 成为学者 lit, 学者基本功
 * lit, a pass; "before answering" is only for a top-level ALL, QB_TREE_BEFORE_ANSWER_NESTED).
 */
async function gateMap(request: APIRequestContext, token: string) {
  const tree = await run(request, token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: NAME })
  const passed = { op: 'ALL', items: [{ passed: true }] }
  const saved = await run(request, token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId, baseRevision: tree.revision,
    name: NAME, nodes: [
      { key: 'scholar', name: { zh: '成为学者', en: 'Become a scholar' }, condition: passed },
      { key: 'basics', name: { zh: '学者基本功', en: 'Scholar basics' }, condition: passed },
      { key: 'sponsor', name: { zh: '成为发起方', en: 'Become a Sponsor' }, condition: { op: 'AT_LEAST', n: 2, items: [
        { node: 'scholar' }, { node: 'basics' }, { passed: true }] } },
    ] })
  expect(saved.problems).toEqual([])
  const submitted = await run(request, token, 'QB_TREE_SUBMIT', { treeId: tree.treeId, baseRevision: saved.revision })
  const reviewer = await reviewerFor(request, token)
  await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  await expect.poll(async () => (await operatorTree(request, reviewer, String(tree.treeId)))?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()
  const nodes = saved.nodeIds as Record<string, string>
  return { treeId: String(tree.treeId), scholar: nodes.scholar, sponsor: nodes.sponsor }
}

interface GateState { enabled: boolean; open: boolean; litAt?: string }

/** The answers laid over the server's: the gates as the test says, and the gate quizzes as the platform's. */
async function asPlatform(page: Page, map: { treeId: string; scholar: string; sponsor: string },
  quizzes: { scholar: string; sponsor: string }, gates: { scholar: GateState; sponsorApply: GateState }) {
  await page.route('**/api/queries/qb.app.platform-gates', async (route) => {
    const row = (gate: string, nodeId: string, nodeName: Record<string, string>, publicationId: string, state: GateState) =>
      ({ gate, enabled: state.enabled, gateOpen: state.open, litAt: state.litAt ?? null, treeId: map.treeId, nodeId,
        treeName: JSON.stringify(NAME), nodeName: JSON.stringify(nodeName), publicationId })
    await route.fulfill({ json: { items: [
      row('scholar', map.scholar, { zh: '成为学者', en: 'Become a scholar' }, quizzes.scholar, gates.scholar),
      row('sponsor-apply', map.sponsor, { zh: '成为发起方', en: 'Become a Sponsor' }, quizzes.sponsor, gates.sponsorApply),
    ] } })
  })
  await page.route('**/api/queries/qb.app.publication', async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: Record<string, unknown>[] }
    body.items = (body.items ?? []).map((row) => row.publicationId === quizzes.scholar
      ? { ...row, treeOwnerKind: 'PLATFORM', nodeGates: 'qb.tree.gate.scholar-node' }
      : row.publicationId === quizzes.sponsor
        ? { ...row, treeOwnerKind: 'PLATFORM', nodeGates: 'qb.tree.gate.sponsor-apply-node' }
        : row)
    await route.fulfill({ response, json: body })
  })
}

test('boards ㊹ ㊹b–㊹f and ㉕ ㉕b–㉕f at 390 px (Q123a)', async ({ page, request }) => {
  test.setTimeout(400_000)
  const sponsor = await fundedSponsor(request, '好好学习吧（样板）')
  const map = await gateMap(request, sponsor.token)
  const scholarQuiz = await boundPublicationOf(request, sponsor.token, map.treeId, map.scholar, '认识好好学习吧',
    { questions: 3, endInMs: 300 * 86_400_000 })
  const sponsorQuiz = await boundPublicationOf(request, sponsor.token, map.treeId, map.sponsor, '怎样成为发起方',
    { questions: 3, endInMs: 300 * 86_400_000 })
  const quizzes = { scholar: scholarQuiz.publicationId, sponsor: sponsorQuiz.publicationId }
  const other = await livePublication(request, sponsor, '饮茶习惯与选茶指南', {}, { language: 'zh' })
  const me = await taker(request, '林')
  await untilLive(request, me.token, other)
  const gates = { scholar: { enabled: true, open: false }, sponsorApply: { enabled: true, open: false } as GateState }
  await asPlatform(page, map, quizzes, gates)
  await signIn(page, '/taker/', me.email)

  // ㊹: right after the welcome step.
  await page.goto('/taker/become-scholar')
  await expect(page.getByTestId('scholar-intro-video')).toBeVisible()
  await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
  await boardShot(page, '㊹ ScholarIntro', 'ScholarIntro-390.png', { fullPage: true })
  await setDark(page, true)
  await boardShot(page, '㊹ ScholarIntro (dark)', 'ScholarIntro-dark-390.png', { fullPage: true })
  await setDark(page, false)

  // ㊹d: the home's first row.
  await page.goto('/taker/')
  await expect(page.getByTestId('feed-scholar-notice')).toBeVisible()
  await boardShot(page, '㊹d FeedGuest', 'FeedGuest-390.png')

  // ㊹e: a Sponsor's quiz before becoming a scholar.
  await page.goto(`/taker/p/${other}`)
  await expect(page.getByTestId('detail-become-scholar')).toBeVisible()
  await boardShot(page, '㊹e MainGuest', 'MainGuest-390.png', { fullPage: true })

  // ㊹b: the official quiz.
  await page.goto(`/taker/p/${quizzes.scholar}`)
  await expect(page.getByTestId('detail-official')).toBeVisible()
  await boardShot(page, '㊹b ScholarStart', 'ScholarStart-390.png', { fullPage: true })

  // ㊹c: passed, 成为学者 lit, the gate opened.
  await page.getByTestId('detail-start').click()
  const scholarAttempt = await answerQuiz(page, 3)
  await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
  await expect(page.getByTestId('result-gate-opened')).toBeVisible()
  await boardShot(page, '㊹c ScholarResult', 'ScholarResult-390.png', { fullPage: true })
  await setDark(page, true)
  await boardShot(page, '㊹c ScholarResult (dark)', 'ScholarResult-dark-390.png', { fullPage: true })
  await setDark(page, false)

  // ㊹f: the review.
  await page.goto(`/taker/result/${scholarAttempt.attemptId}/review`)
  await expect(page.getByTestId('review-all-right')).toBeVisible()
  await boardShot(page, '㊹f ReviewScholar', 'ReviewScholar-390.png', { fullPage: true })

  // ㉕: a scholar now; 成为发起方 not lit (成为学者 lit, 学者基本功 not, the pass not).
  gates.scholar.open = true
  await page.goto('/taker/become-sponsor')
  await expect(page.getByTestId('become-sponsor-condition-3')).toBeVisible()
  // #924: ㉕ stands alone, no tab bar.
  await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
  await boardShot(page, '㉕ BecomeSponsor', 'BecomeSponsor-390.png', { fullPage: true })
  // T2: ㉕ in the dark appearance too.
  await setDark(page, true)
  // #924 round 2: the brand's dark primary, as ㊹'s (teal, dark text: white on it would fail AA), not a disabled grey.
  const challenge = page.getByTestId('become-sponsor-challenge')
  await expect(challenge).toHaveCSS('background-color', 'rgb(54, 173, 145)')
  await expect(challenge).toHaveCSS('color', 'rgb(4, 32, 26)')
  await expect(challenge).toHaveCSS('opacity', '1')
  await boardShot(page, '㉕ BecomeSponsor (dark)', 'BecomeSponsor-dark-390.png', { fullPage: true })
  await setDark(page, false)

  // ㉕e: the platform map centred on 成为发起方 (Q122d's `?node=`).
  await page.goto(`/taker/maps/${map.treeId}?node=${map.sponsor}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await boardShot(page, '㉕e MapsPlatform', 'MapsPlatform-390.png')

  // ㉕b: its official quiz.
  await page.goto(`/taker/p/${quizzes.sponsor}`)
  await expect(page.getByTestId('detail-official')).toBeVisible()
  await boardShot(page, '㉕b SponsorQuizStart', 'SponsorQuizStart-390.png', { fullPage: true })

  // ㉕c: passed, 成为发起方 lit, "申请成为发起方".
  await page.getByTestId('detail-start').click()
  const sponsorAttempt = await answerQuiz(page, 3)
  await expect(page.getByTestId('result-lit')).toHaveAttribute('data-state', 'DONE', { timeout: 60_000 })
  await expect(page.getByTestId('result-gate-action')).toHaveAttribute('href', /become-sponsor$/)
  await boardShot(page, '㉕c SponsorQuizResult', 'SponsorQuizResult-390.png', { fullPage: true })

  // ㉕f: the review, all right.
  await page.goto(`/taker/result/${sponsorAttempt.attemptId}/review`)
  await expect(page.getByTestId('review-all-right')).toBeVisible()
  await boardShot(page, '㉕f ReviewSponsorQuiz', 'ReviewSponsorQuiz-390.png', { fullPage: true })

  // ㉕d: lit; apply here.
  gates.sponsorApply = { enabled: true, open: true, litAt: new Date().toISOString() }
  await page.goto('/taker/become-sponsor')
  await expect(page.getByTestId('become-sponsor-lit')).toBeVisible()
  await boardShot(page, '㉕d BecomeSponsorOk', 'BecomeSponsorOk-390.png', { fullPage: true })
  // The stand-in answers may still be fetching when the test ends: let them go rather than fail on the closed page.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})
