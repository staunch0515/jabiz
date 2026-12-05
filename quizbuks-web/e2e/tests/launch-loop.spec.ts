import { readFileSync } from 'node:fs'
import { certificatesOf, verifyPage } from './certificates'
import { query } from './content'
import { decideAsOperator, reviewerFor } from './operators'
import { searchHome, taker } from './play'
import { publicationOf } from './publishing'
import { boundPublicationOf, CAPITALS, operatorTree, platformMap, pass } from './tree'
import {
  answerQuiz, GRANT, loopCast, minuteJobWaitMs, phone, rememberParams, STEP_TIMEOUT_MS, type Loop,
} from './launch-loop'
import { sharedVideos } from './exposure-videos'
import { contentAdmin } from './legal'
import { signInAdmin } from './admin'
import { approvedSponsor, fund } from './wallet'
import {
  accessibleInBoth, adminToken, expect, mailTo, openArea, PASSWORD, prepareQuizbuks, run, setControlledParam, signIn,
  signOut,
  test, tokenOf, unique, openTakerArea } from './support'

/*
 * The first launch's closed loop (docs/quizbuks/first-launch-spec.md F-F12, plan docs/quizbuks/plans/impl/F-F12.md):
 * one story with one set of people, from a Sponsor drawing a knowledge map to a Sponsor lighting the platform's node.
 * Each step is a test of its own in one serial describe: a step that fails stops the story there, and the report says
 * where. A step uses the page where somebody would sit and the API for the preparing that other specs cover.
 *
 *   0  the people: an operator with its official account and a reviewer, Sora (a Sponsor of the operator), Rin and Kai
 *   1  Sora's map of two nodes, put in effect by another member of her operator
 *   2' F-M5: submitting checks the whole platform fee account (granted credit first): short, refused with every
 *      amount and nothing written; credited and topped up, it goes through; withdrawn, everything comes back
 *   2  a publication on each node (a digital prize, a prize at her place), approved by the operator and live
 *   3  Rin answers on her phone: the advanced node is hidden until the basics are lit; her map; the whole map lit
 *   4  the prizes: the digital one is shown, copied and confirmed; the other is handed over at Sora's counter by Kai
 *   5  the certificate of the basics node: the PDF, and the verify page anybody opens
 *   6a the platform's own map: its issuer is the platform
 *   6b a Sponsor of the operator lights the platform's template on the challenges tab: the credit and the way to give
 *      digital prizes arrive
 *   7  F-M6: the distribution fee set aside when submitted; the publication ends, the final job charges its one start
 *      from the prepayment and gives back the rest
 *   7b F-M7: an audience-rule publication ends early (its one winner's place taken): with the refund switch on, the
 *      daily job (run every minute here) issues a credit note for the unused days and the cash goes back; the
 *      publication's page lists the note
 *   7c F-M8: the exposure fee: bought when submitted, counted by two takers, settled by the final job once it ends
 *      and the rest given back
 *   9  F-M14: after the loop's money, the daily check finds no difference: the reconciliation page, shown at that
 *      level only, has nothing
 *
 * Not repeated here: the editor's keyboard (tree-graph.spec), certificates turned off and the deleted account
 * (certificates.spec), and mainland China's view of a publication with a foreign video (foreign-video.spec: the
 * end-to-end run has no address database, so that spec sets the region by parameter).
 *
 * Not written here, on purpose (F-M12 d, General Controller 2026-11-14): 8, the operator's monthly settlement. A
 * settlement needs a month that has ended with the operator's fees in it, and this run starts from an empty database
 * with an operator created today; re-running a job does not move the data's months, and the platform's clock is not
 * moved for a test. It is covered by the ITs OperatorSettlementIT, OperatorSettlementGiftIT and OperatorSettlementRecon*IT,
 * by the scenario replay scenarios/qb/operator-settlement-gift.yml (a fixed clock), and by a look by hand on staging in
 * the first days of a month (docs/quizbuks/rehearsal-staging.md section 11).
 *
 * The verify page is cached by the browser for up to a minute, so every look at it is in a context of its own.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test.describe.serial('the first launch\'s loop', () => {
  let loop: Loop

  test('0. the people of the story', async ({ request }) => {
    test.setTimeout(STEP_TIMEOUT_MS)
    loop = await loopCast(request)
    // Sora's platform fee account can be read (the credit of step 6b lands in it).
    expect(await query(request, loop.sora.token, 'qb.sponsor.fee-account-lots', {})).toEqual([])
    const [own] = await query(request, loop.sora.token, 'qb.sponsor.operator', {})
    expect(String(own.operatorId)).toBe(loop.operator.operatorId)
  })

  test('1. Sora draws a map of two nodes and another member of her operator puts it in effect', async ({ page,
    request }) => {
    test.setTimeout(STEP_TIMEOUT_MS)
    const { sora } = loop
    const name = unique('Coffee ')
    const tree = await run(request, sora.token, 'QB_TREE_CREATE', { ownerKind: 'SPONSOR', name: { en: name } })
    const saved = await run(request, sora.token, 'QB_TREE_DRAFT_SAVE', { treeId: tree.treeId,
      baseRevision: tree.revision, name: { en: name }, nodes: [
        { key: 'basics', name: { en: 'Coffee basics' }, condition: { op: 'ALL', items: [{ passed: true }] },
          certificateNames: { en: loop.certificate } },
        { key: 'advanced', name: { en: 'Latte art' }, condition: { op: 'ALL', items: [
          { node: 'basics', beforeAnswer: true }, { passed: true }] } },
      ] })
    expect(saved.problems).toEqual([])
    const ids = saved.nodeIds as Record<string, string>
    const treeId = String(tree.treeId)
    loop.map = { treeId, name, basics: ids.basics, advanced: ids.advanced }
    const submitted = await run(request, sora.token, 'QB_TREE_SUBMIT', { treeId, baseRevision: saved.revision })
    expect(submitted.approvalRequestId, 'the map waits for the operator').toBeTruthy()

    // Not in effect yet: the operator's other member has the request, and the map has no version in effect.
    const reviewer = await reviewerFor(request, sora.token)
    const waiting = await operatorTree(request, reviewer, treeId)
    expect(waiting?.approvalRequestId).toBe(submitted.approvalRequestId)
    expect(waiting?.currentVersionId ?? null).toBeNull()
    await run(request, reviewer, 'APPROVAL_DECIDE', { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
    await expect.poll(async () => (await query(request, sora.token, 'qb.sponsor.trees', {}))
      .find((row) => row.treeId === treeId)?.currentVersionId ?? null,
    { message: 'the map is in effect', timeout: 30_000 }).not.toBeNull()

    // Sora's page shows the whole map.
    await signIn(page, '/sponsor/', sora.email)
    await expect(page.getByTestId('today-status')).toBeVisible()
    await openArea(page, 'skills')
    const map = page.getByTestId('skill-canvas')
    await expect(map).toBeVisible()
    await expect(map.locator('[data-testid="skill-node"]:visible')).toHaveCount(2)
    await expect(map.locator('[data-testid="skill-node"]:visible', { hasText: 'Coffee basics' })).toBeVisible()
    await expect(map.locator('[data-testid="skill-node"]:visible', { hasText: 'Latte art' })).toBeVisible()
    await accessibleInBoth(page, 'sponsor map in effect')
  })

  test('2\'. submitting checks the whole platform fee account: short, then credited and topped up, then given back',
    async ({ request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { sora, operator } = loop
      // Her operator prices the gender rule at 100 a day (its own list); charging for the rules and granting the
      // onboarding credit are global switches, put back after.
      await run(request, operator.operatorToken, 'QB_OPERATOR_AUDIENCE_PRICES_SET', { minimumFee: 0,
        prices: [{ ruleKey: 'gender', dailyPrice: 100 }], reason: 'Closed loop' })
      const restore = await rememberParams(request, [
        { key: 'qb.audience.billing.enabled', absent: 'false' },
        { key: 'qb.fee-credit.grant.enabled', absent: 'false' },
        { key: 'qb.fee-credit.grant.basic', absent: '1000' },
      ])
      try {
        await setControlledParam(request, 'qb.audience.billing.enabled', 'true')
        // A seven-day publication for women: 700 for the rule and its tax, set aside when submitted.
        const quiz = await run(request, sora.token, 'QB_QUIZ_SAVE', { title: unique('Coffee for women '), intro: null,
          timeLimitSec: 300 })
        await run(request, sora.token, 'QB_QUESTION_SAVE', { quizId: quiz.quizId, stem: CAPITALS[0].stem, points: 1,
          options: [{ text: CAPITALS[0].right, correct: true }, { text: CAPITALS[0].wrong }] })
        const version = await run(request, sora.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId: quiz.quizId })
        const start = Date.now() + 86_400_000
        const saved = await run(request, sora.token, 'QB_PUBLICATION_SAVE', { versionId: version.versionId,
          name: unique('Coffee for women '), regions: ['GLOBAL'], startAt: new Date(start).toISOString(),
          endAt: new Date(start + 7 * 86_400_000).toISOString(), passScore: 1, budgetCap: 500, maxWinners: 1000,
          tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 10 }] })
        const publicationId = saved.publicationId as string
        await run(request, sora.token, 'QB_PUBLICATION_AUDIENCE_SAVE', { publicationId,
          criteria: [{ key: 'gender', options: ['FEMALE'] }] })

        // Short: the wizard's look and the submission say what is set aside and what is missing; nothing is written.
        const short = await run(request, sora.token, 'QB_PUBLICATION_FUNDS_CHECK', { publicationId })
        expect(short.enough).toBe(false)
        const total = Number(short.total)
        expect(total, 'the rule and its tax').toBeGreaterThanOrEqual(700)
        expect(short.items).toEqual([expect.objectContaining({ purpose: 'AUDIENCE', amount: total })])
        const refused = await request.post('/api/processes/QB_PUBLICATION_SUBMIT/latest', {
          headers: { Authorization: `Bearer ${sora.token}` }, data: { publicationId } })
        expect(refused.status()).toBe(422)
        expect((await refused.json()).violations.map((v: { ruleCode: string }) => v.ruleCode))
          .toEqual(['QB_PUBLICATION_FUNDS'])
        expect(await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId })).toEqual([])

        // Her operator's lead confirms her onboarding credit (500 here) and she tops up 1,000 of cash: it goes
        // through, the granted credit spent first.
        await setControlledParam(request, 'qb.fee-credit.grant.enabled', 'true')
        await setControlledParam(request, 'qb.fee-credit.grant.basic', '500',
          { type: 'monetary', currency: 'JPY', scale: 0 })
        await run(request, operator.operatorToken, 'QB_FEE_CREDIT_ONBOARDING', { sponsorId: sora.userId })
        await fund(request, sora.token, 1000)
        expect((await run(request, sora.token, 'QB_PUBLICATION_FUNDS_CHECK', { publicationId })).enough).toBe(true)
        await run(request, sora.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
        const [held] = await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId })
        expect(held).toEqual(expect.objectContaining({ purpose: 'AUDIENCE', status: 'OPEN', remaining: total }))
        // The granted 500 first, then the cash for the rest.
        const [wallet] = await query(request, sora.token, 'qb.sponsor.wallet', {})
        expect(Number(wallet.prepaymentHeld)).toBe(total)
        expect(Number(wallet.feeCreditBalance), 'the granted credit is spent first').toBe(0)
        expect(Number(wallet.cashBalance)).toBe(1000 - (total - 500))

        // Withdrawn: a prepayment is not a fee, everything comes back where it came from.
        await run(request, sora.token, 'QB_PUBLICATION_WITHDRAW', { publicationId })
        const [back] = await query(request, sora.token, 'qb.sponsor.publication-prepayments', { publicationId })
        expect(back).toEqual(expect.objectContaining({ status: 'RELEASED', releaseReason: 'WITHDRAWN', remaining: 0 }))
        const [after] = await query(request, sora.token, 'qb.sponsor.wallet', {})
        expect(Number(after.prepaymentHeld)).toBe(0)
        expect(Number(after.feeCreditBalance)).toBe(500)
        expect(Number(after.cashBalance)).toBe(1000)
      } finally {
        await restore()
      }
    })

  test('2. a digital prize on the basics and a prize at her place on the advanced node, approved and live',
    async ({ page, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { sora, map } = loop
      const link = `https://prizes.example/coffee?code=${unique('LOOP-')}`
      const basicsName = unique('Coffee basics quiz ')
      const advancedName = unique('Latte art quiz ')
      // Three questions each, and no word on their order: a new quiz shuffles (A2-14).
      const basics = await boundPublicationOf(request, sora.token, map!.treeId, map!.basics, basicsName, {
        questions: 3, reward: 300, prize: { method: 'DIGITAL_PRIZE', description: 'A month of coffee talk', link } })
      const advanced = await boundPublicationOf(request, sora.token, map!.treeId, map!.advanced, advancedName, {
        questions: 3, reward: 300, prize: { method: 'OFFLINE_REDEEM', description: 'A latte at our counter' } })
      loop.basics = { publicationId: basics.publicationId, name: basicsName, link }
      loop.advanced = { publicationId: advanced.publicationId, name: advancedName }
      for (const made of [basics, advanced]) {
        const [version] = await query(request, sora.token, 'qb.sponsor.quiz-versions', { quizId: made.quizId })
        expect(version.shuffled, 'a new quiz shuffles its questions').toBe(true)
      }

      // The operator approved both: Sora was mailed, and her list has both live.
      for (const name of [basicsName, advancedName]) {
        const mail = await mailTo(request, sora.email, new RegExp(`^Your publication "${name}" is approved$`))
        expect(mail.subject).toBe(`Your publication "${name}" is approved`)
      }
      await signIn(page, '/sponsor/', sora.email)
      await expect(page.getByTestId('today-status')).toBeVisible()
      await page.goto('/sponsor/publications')
      for (const made of [basics, advanced]) {
        await expect(page.locator(`[data-testid="publication-row"][data-publication="${made.publicationId}"]`))
          .toHaveAttribute('data-status', 'LIVE')
      }
      await accessibleInBoth(page, 'sponsor publications, both live')
    })

  test('3. Rin answers on her phone: the advanced node shows once the basics are lit, and the whole map is lit',
    async ({ browser, baseURL, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { rin, map, basics, advanced } = loop
      const { page, close } = await phone(browser, baseURL)
      try {
        await signIn(page, '/taker/', rin.email)
        await expect(page.getByTestId('home')).toBeVisible()

        // The advanced publication is as if it did not exist yet; the basics are there.
        await searchHome(page, advanced!.name)
        await expect(page.getByTestId('feed-card').filter({ hasText: advanced!.name })).toHaveCount(0)
        await page.goto(`/taker/p/${advanced!.publicationId}`)
        await expect(page.getByTestId('detail-not-found')).toBeVisible()

        // The skills (Q122d ⑱): the basics can be challenged, the advanced skill is locked and says what it waits for.
        await page.goto(`/taker/maps/${map!.treeId}`)
        const rowOf = (node: string) => page.locator(`[data-testid="node-row"][data-node="${node}"]`)
        await expect(rowOf(map!.basics)).toHaveAttribute('data-state', 'CAN_ANSWER')
        await expect(rowOf(map!.advanced)).toHaveAttribute('data-state', 'LOCKED')
        await expect(rowOf(map!.advanced).getByTestId('node-row-summary')).toContainText('Coffee basics')
        await expect(page.getByText(advanced!.name)).toHaveCount(0)
        await accessibleInBoth(page, 'app skills with a locked one')

        // From the basics skill (the centre view) to its publication, and through it from the page.
        await rowOf(map!.basics).getByRole('button').click()
        await expect(page.getByTestId('center-view')).toHaveAttribute('data-center', map!.basics)
        await page.getByTestId('node-publication').filter({ hasText: basics!.name }).click()
        await expect(page.getByTestId('detail-name')).toHaveText(basics!.name)
        // Q121b (board ②): the skill point it lights, while the node is not lit.
        await expect(page.getByTestId('detail-outcome-skills')).toBeVisible()
        await page.getByTestId('detail-start').click()
        await expect(page).toHaveURL(/\/play\/[^/]+$/)
        await expect(page.getByTestId('play-progress')).toHaveText('Question 1 of 3 · 0 answered')
        await accessibleInBoth(page, 'app play, first question')
        const first = await answerQuiz(page, 3)
        basics!.attemptId = first.attemptId
        await expect(page.getByTestId('result-reward')).toHaveAttribute('data-status', 'DIGITAL')
        await accessibleInBoth(page, 'app result, basics passed')

        // "Me", then the skills: Sora's map is one of the maps, one node lit ("1/2" on its tab); the basics lit and
        // the advanced skill open (the lighting follows the answering by an event).
        await openTakerArea(page, 'me')
        // Q113d-2: a tab of My page, which leads to the skills' own page.
        await page.getByTestId('page-tab-maps').click()
        await page.getByTestId('me-maps-all').click()
        await expect(page).toHaveURL(/\/taker\/maps$/)
        const tab = page.locator(`[data-testid="map-tab"][data-tree="${map!.treeId}"]`)
        await expect.poll(async () => {
          await page.reload()
          return (await tab.textContent({ timeout: 5_000 }).catch(() => '')) ?? ''
        }, { message: 'one node lit', timeout: 30_000 }).toMatch(/1\/2$/)
        await tab.click()
        // The page remembers the centre view opened above: back to the list.
        await page.getByTestId('map-view-list').click()
        await expect(rowOf(map!.advanced)).toHaveAttribute('data-state', 'CAN_ANSWER')
        await page.getByTestId('node-lit-toggle').click()
        await expect(rowOf(map!.basics)).toHaveAttribute('data-state', 'LIT')
        await accessibleInBoth(page, 'app skills, basics lit')

        // The advanced one, from its row's "Challenge".
        await rowOf(map!.advanced).getByTestId('node-challenge').click()
        await expect(page.getByTestId('detail-name')).toHaveText(advanced!.name)
        await page.getByTestId('detail-start').click()
        const second = await answerQuiz(page, 3)
        advanced!.attemptId = second.attemptId
        await expect(page.getByTestId('result-reward')).toHaveAttribute('data-status', 'REDEEM')
        await page.goto(`/taker/maps/${map!.treeId}`)
        await expect.poll(async () => {
          await page.reload()
          return (await page.getByTestId('map-progress').textContent({ timeout: 5_000 }).catch(() => '')) ?? ''
        }, { message: 'the whole map is lit', timeout: 30_000 }).toMatch(/^2 lit/)
        await page.getByTestId('node-lit-toggle').click()
        await expect(rowOf(map!.basics)).toHaveAttribute('data-state', 'LIT')
        await expect(rowOf(map!.advanced)).toHaveAttribute('data-state', 'LIT')
        await accessibleInBoth(page, 'app skills, all lit')
        // The same two attempts, as the server has them (the questions were each Rin's own order).
        expect(first.order.slice().sort()).toEqual(CAPITALS.map((question) => question.stem).sort())
        expect(await run(request, rin.token, 'QB_ATTEMPT_RESULT', { attemptId: first.attemptId }))
          .toMatchObject({ passed: true })
      } finally {
        await close()
      }
    })

  test('4. the digital prize is shown, copied and confirmed; the other is handed over at the counter by Kai',
    async ({ browser, baseURL, page, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { rin, kai, sora, basics, advanced } = loop
      const taker = await phone(browser, baseURL, true)
      const staff = await phone(browser, baseURL)
      try {
        // The digital prize: the result never carries it, one tap shows it, it is copied and confirmed.
        const read = await run(request, rin.token, 'QB_ATTEMPT_RESULT', { attemptId: basics!.attemptId })
        expect((read.digital as { status: string }).status).toBe('DELIVERED')
        expect(JSON.stringify(read)).not.toContain(basics!.link)
        await signIn(taker.page, '/taker/', rin.email)
        await expect(taker.page.getByTestId('home')).toBeVisible()
        await taker.page.goto(`/taker/result/${basics!.attemptId}`)
        const reward = taker.page.getByTestId('result-reward')
        await expect(reward).toHaveAttribute('data-digital-status', 'DELIVERED')
        await expect(reward).toContainText('A month of coffee talk')
        await expect(reward.getByTestId('digital-content')).toHaveCount(0)
        await reward.getByTestId('digital-show').click()
        await expect(reward.getByTestId('digital-content')).toHaveText(basics!.link)
        await reward.getByTestId('digital-copy').click()
        await expect.poll(() => taker.page.evaluate(() => navigator.clipboard.readText())).toBe(basics!.link)
        await accessibleInBoth(taker.page, 'app result, digital prize shown')
        await reward.getByTestId('digital-confirm').click()
        await expect(reward).toHaveAttribute('data-digital-status', 'CONFIRMED')

        // The other prize is to collect at Sora's place: under "To collect", and its pass can be shown.
        await taker.page.goto('/taker/history/prizes')
        const due = taker.page.getByTestId('prize-row').filter({ hasText: advanced!.name })
        await expect(due).toHaveAttribute('data-status', 'DUE')
        await expect(due).toContainText('A latte at our counter')
        await accessibleInBoth(taker.page, 'app to collect')

        // Sora makes Kai her staff member (his ID is the one "Me" shows him).
        await signIn(page, '/sponsor/', sora.email)
        await expect(page.getByTestId('today-status')).toBeVisible()
        await openArea(page, 'company', 'staff')
        // Q121e ㉝: by his short staff code, the one "Me" shows him.
        const kaiCode = (await run(request, kai.token, 'QB_STAFF_CODE_GET', {})).code as string
        await page.getByTestId('staff-id').fill(kaiCode)
        await page.getByTestId('staff-find').click()
        await expect(page.getByTestId('staff-candidate')).toContainText('Kai')
        await page.getByTestId('staff-add-confirm').click()
        await expect(page.getByTestId('staff-row').filter({ hasText: 'Kai' })).toBeVisible()

        // Kai at the counter; Rin shows her pass, and Kai types the digits read out.
        await signIn(staff.page, '/taker/', kai.email)
        await expect(staff.page.getByTestId('home')).toBeVisible()
        await staff.page.goto('/taker/staff')
        await expect(staff.page.getByTestId('staff-desk')).toBeVisible()
        await accessibleInBoth(staff.page, 'app staff counter')
        await openTakerArea(taker.page, 'scan')
        await taker.page.getByTestId('scan-tab-pass').click()
        await taker.page.getByTestId('pass-show').click()
        await expect(taker.page.getByTestId('pass-page')).toBeVisible()
        await expect(taker.page.getByTestId('pass-digits')).toHaveText(/\d{3} \d{3}$/)
        const digits = (await taker.page.getByTestId('pass-digits').textContent())!.match(/\d{3} \d{3}/)![0]
        await accessibleInBoth(taker.page, 'app pass')
        // ㊱b: the counter's "看领奖码" tab takes the digits read out.
        await staff.page.getByTestId('staff-tab-look').click()
        await staff.page.getByTestId('staff-pass-digits').fill(digits)
        await staff.page.getByTestId('staff-pass-read').click()
        const prize = staff.page.getByTestId('pass-prize')
        await expect(prize).toContainText('A latte at our counter')
        // A staff member sees only the name's first character (Q121e).
        await expect(prize.getByTestId('pass-prize-taker')).toHaveText('R**')
        await accessibleInBoth(staff.page, 'app counter, prize read')
        await staff.page.getByTestId('pass-hand-over').click()
        await expect(staff.page.getByTestId('pass-next')).toBeVisible()
        await expect(staff.page.getByTestId('pass-hand-over')).toHaveCount(0)

        // Handed over: Rin's pass page says so (㊶), her result and Sora's list agree, and the list has Kai's name.
        await expect(taker.page.getByTestId('pass-collected')).toBeVisible({ timeout: 15_000 })
        await expect.poll(async () => {
          await taker.page.goto(`/taker/result/${advanced!.attemptId}`)
          return taker.page.getByTestId('result-reward').getAttribute('data-redeem-status')
        }, { message: 'the prize is handed over', timeout: 30_000 }).toBe('REDEEMED')
        await page.goto('/sponsor/scholars/prizes')
        // Q119e (S15–17): among today's done, handed over by Kai.
        // Rin's digital prize is done today too: the row handed over at the counter is the store one.
        const row = page.getByTestId('prizes-done').locator('[data-testid="prize-done-row"][data-kind="STORE"]')
          .filter({ hasText: 'Rin' })
        await expect(row).toHaveAttribute('data-how', 'STAFF')
        await expect(row).toContainText('Kai')
        await accessibleInBoth(page, 'sponsor redeemed prizes')
      } finally {
        await taker.close()
        await staff.close()
      }
    })

  test('5. the certificate of the basics node: its PDF, and a verify page anybody opens',
    async ({ browser, baseURL, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { rin, sora, certificate } = loop
      const [issued] = await certificatesOf(request, rin.token, 'QB_MY_CERTIFICATIONS', certificate)
      const key = String(issued.verifyKey)
      expect(issued).toMatchObject({ source: 'NODE', shared: true, revokedAt: null, heldUntil: null,
        issuerName: sora.company })
      const { page, close } = await phone(browser, baseURL)
      try {
        await signIn(page, '/taker/', rin.email)
        await expect(page.getByTestId('home')).toBeVisible()
        await page.goto('/taker/account/certificates')
        // ⑲ (Q123b): an achievement held, with how it was earned and who issues it, leading to its own page ⑲c.
        const item = page.getByTestId('achievement-held').filter({ hasText: certificate })
        await expect(item).toBeVisible()
        await expect(item).toContainText(sora.company)
        await expect(item).toHaveAttribute('href', `/taker/account/certificates/${issued.certificateId}`)
        await accessibleInBoth(page, 'app achievements')
        // ⑲c: the PDF is issued by its first download.
        await item.click()
        await expect(page.getByTestId('certificate-detail-issuer')).toContainText(sora.company)
        const downloading = page.waitForEvent('download')
        await page.getByTestId('certificate-download').click()
        const file = await (await downloading).path()
        expect(readFileSync(file).subarray(0, 4).toString()).toBe('%PDF')
      } finally {
        await close()
      }

      // Anybody, signed in nowhere: valid, issued by Sora's company, the day it was lit, and no end to it.
      const verify = await verifyPage(browser, baseURL, key)
      try {
        await expect(verify.visitor.getByTestId('verify-state')).toHaveText('Valid')
        await expect(verify.visitor.getByTestId('verify-certification')).toHaveText(certificate)
        await expect(verify.visitor.getByTestId('verify-issuer')).toHaveText(sora.company)
        await expect(verify.visitor.getByTestId('verify-lit')).toBeVisible()
        await expect(verify.visitor.getByTestId('verify-held')).toHaveCount(0)
        await expect(verify.visitor.getByText(/valid until|expires/i)).toHaveCount(0)
        await accessibleInBoth(verify.visitor, 'certificate verify page')
      } finally {
        await verify.close()
      }
    })

  test('6a. the platform\'s own map: lit by Rin, its certificate is issued by the platform',
    async ({ browser, baseURL, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { rin, operator, sora } = loop
      const certificate = unique('Fair dealing certificate ')
      const platform = await platformMap(request, 'TAKER', certificate)
      // The operator's official account binds a publication to the platform's node; Rin passes it.
      const publication = await boundPublicationOf(request, operator.sponsorToken, platform.treeId, platform.node,
        unique('Fair dealing quiz '))
      const { page, close } = await phone(browser, baseURL)
      try {
        await signIn(page, '/taker/', rin.email)
        await expect(page.getByTestId('home')).toBeVisible()
        await page.goto(`/taker/maps/${platform.treeId}`)
        const node = page.locator(`[data-testid="node-row"][data-node="${platform.node}"]`)
        await expect(node).toHaveAttribute('data-state', 'CAN_ANSWER')
        await pass(request, rin.token, publication.publicationId)
        // Lit skills are folded under "已点亮": the owner's line says it first.
        await expect.poll(async () => {
          await page.reload()
          return (await page.getByTestId('map-progress').textContent({ timeout: 5_000 }).catch(() => '')) ?? ''
        }, { message: 'the platform node is lit', timeout: 30_000 }).toMatch(/^1 lit/)
        await page.getByTestId('node-lit-toggle').click()
        await expect(node).toHaveAttribute('data-state', 'LIT')
        await accessibleInBoth(page, 'app platform map, lit')
      } finally {
        await close()
      }
      const [issued] = await certificatesOf(request, rin.token, 'QB_MY_CERTIFICATIONS', certificate)
      const issuer = String(issued.issuerName)
      expect(issuer).toMatch(/QuizBuks/i)
      expect(issuer).not.toBe(sora.company)
      const verify = await verifyPage(browser, baseURL, String(issued.verifyKey))
      try {
        await expect(verify.visitor.getByTestId('verify-state')).toHaveText('Valid')
        await expect(verify.visitor.getByTestId('verify-issuer')).toHaveText(issuer)
      } finally {
        await verify.close()
      }
    })

  test('6b. a Sponsor of the operator lights the platform\'s template on the challenges tab: credit and digital prizes',
    async ({ page, request }) => {
      test.setTimeout(STEP_TIMEOUT_MS)
      const { operator, rin } = loop
      const restore = await rememberParams(request, [
        { key: 'qb.tree.grant.max-per-node', absent: '0' },
        { key: 'qb.fee-credit.grant.enabled', absent: 'false' },
        { key: 'qb.tree.gate.digital-prize-node', absent: '' },
      ])
      try {
        await setControlledParam(request, 'qb.tree.grant.max-per-node', String(GRANT),
          { type: 'monetary', currency: 'JPY', scale: 0 })
        await setControlledParam(request, 'qb.fee-credit.grant.enabled', 'true')
        // The platform's template Sponsors light: one node, granting credit and opening digital prizes.
        const template = await platformMap(request, 'SPONSOR', unique('Sponsor skills certificate '), GRANT)
        await setControlledParam(request, 'qb.tree.gate.digital-prize-node', `${template.treeId}/${template.node}`,
          { type: 'text', maxLength: 73 })
        // The operator copies it; another member puts the copy in effect; the official account publishes on its node.
        const copy = await run(request, operator.operatorToken, 'QB_TREE_COPY', { templateTreeId: template.treeId })
        const submitted = await run(request, operator.operatorToken, 'QB_TREE_SUBMIT', { treeId: copy.treeId,
          baseRevision: copy.revision })
        await decideAsOperator(request, operator.sponsorToken, submitted.approvalRequestId, 'APPROVE')
        const reviewer = await reviewerFor(request, operator.sponsorToken)
        await expect.poll(async () => (await operatorTree(request, reviewer, String(copy.treeId)))
          ?.currentVersionId ?? null, { message: 'the copy is in effect', timeout: 30_000 }).not.toBeNull()
        const publication = await boundPublicationOf(request, operator.sponsorToken, String(copy.treeId),
          template.node, unique('First prizes '))

        // Another Sponsor of the operator; a Taker cannot start the challenge.
        const chika = await sponsorOfOperator(request, operator.operatorId, 'Chika')
        const refused = await request.post('/api/processes/QB_ATTEMPT_START/latest', {
          headers: { Authorization: `Bearer ${rin.token}`, 'Idempotency-Key': crypto.randomUUID() },
          data: { publicationId: publication.publicationId } })
        expect(refused.status()).toBe(422)

        // Chika answers it on the challenges tab, from the keyboard, and passes.
        await signIn(page, '/sponsor/', chika.email)
        await expect(page.getByTestId('today-status')).toBeVisible()
        await page.goto('/sponsor/company/challenges')
        const map = page.locator(`[data-testid="challenge-map"][data-tree="${copy.treeId}"]`)
        await expect(map).toBeVisible()
        // Q119g (S36): the road's rows, one per node; the node's row starts its challenge.
        const node = map.locator(`[data-testid="challenge-node"][data-node="${template.node}"]`)
        await expect(node.getByTestId('challenge-start')).toBeVisible()
        await accessibleInBoth(page, 'sponsor challenges')
        await node.getByTestId('challenge-start').click()
        await expect(page.getByTestId('play-question')).toContainText('Capital of France?')
        await page.getByTestId('play-option').filter({ hasText: 'Paris' }).click()
        await page.getByTestId('play-submit').focus()
        await page.keyboard.press('Enter')
        await page.getByTestId('play-confirm').getByRole('button', { name: 'Submit answers' }).click()
        const result = page.getByTestId('challenge-result')
        await expect(result).toHaveAttribute('data-passed', 'true')
        await expect(result.getByTestId('challenge-grant')).toBeVisible({ timeout: 60_000 })
        await expect(result.getByTestId('challenge-gate')).toContainText('digital prizes')
        await accessibleInBoth(page, 'sponsor challenge passed')

        // The node is lit: digital prizes are open to Chika, and the credit is a lot of her platform fee account.
        await expect.poll(async () => String((await query(request, chika.token, 'qb.sponsor.reward-methods', {}))[0]
          ?.methods ?? '').split(','), { timeout: 30_000 }).toContain('DIGITAL_PRIZE')
        await expect.poll(async () => (await query(request, chika.token, 'qb.sponsor.fee-account-lots', {}))
          .some((row) => row.subAccount === 'FEE_CREDIT' && Number(row.remaining) === GRANT), { timeout: 30_000 })
          .toBe(true)

        // Another Sponsor who answers wrong is told to wait for the next challenge.
        const kei = await sponsorOfOperator(request, operator.operatorId, 'Kei')
        const started = await run(request, kei.token, 'QB_SPONSOR_ATTEMPT_START',
          { publicationId: publication.publicationId })
        const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
        await run(request, kei.token, 'QB_SPONSOR_ATTEMPT_SUBMIT', { attemptId: started.attemptId,
          publicationId: publication.publicationId, answers: questions.map((q) => ({ questionNo: q.no,
            selected: q.options.filter((o) => o.text !== 'Paris').map((o) => o.no) })) })
        await signOut(page)
        await signIn(page, '/sponsor/', kei.email)
        await expect(page.getByTestId('today-status')).toBeVisible()
        await page.goto(`/sponsor/company/challenges/results/${started.attemptId}`)
        await expect(page.getByTestId('challenge-result')).toHaveAttribute('data-passed', 'false')
        await expect(page.getByTestId('challenge-next')).toBeVisible()
      } finally {
        await restore()
      }
    })

  test('7. the distribution fee: set aside when submitted, settled by the final job once it ends, the rest given back',
    async ({ request }) => {
      // Up to a minute and a half of the publication running, the grace of a minute after its end (the least, review
      // L1) and the first minute's final job after that (QB_DISTRIBUTION_FINAL_CRON runs every minute in the
      // end-to-end run; a run settles the publications ended a grace before its scheduled time).
      const runsMs = 75_000
      const graceSec = 60
      const settledWithinMs = minuteJobWaitMs(runsMs + graceSec * 1_000)
      test.setTimeout(STEP_TIMEOUT_MS + settledWithinMs)
      const { sora, operator, rin, map } = loop
      const restore = await rememberParams(request, [
        { key: 'qb.distribution.billing.enabled', absent: 'false' },
        { key: 'qb.distribution.final.end-grace-sec', absent: '3600' },
      ])
      try {
        await setControlledParam(request, 'qb.distribution.billing.enabled', 'true')
        await setControlledParam(request, 'qb.distribution.final.end-grace-sec', String(graceSec),
          { type: 'numeric', precision: 5, scale: 0 })
        // Her operator's lead prices a start at 1 yen per Kudos of the highest tier, between 1 and 20: the reward of 10
        // comes to 0.1, so the floor of 1.
        await run(request, operator.operatorToken, 'QB_OPERATOR_DISTRIBUTION_PRICE_SET', { rate: '0.0100',
          unitFloor: '1.0000', unitCeiling: '20.0000', minimumDeposit: 500, reason: 'Closed loop' })
        // Three winners at most: 3 set aside (tax rounds down to 0). It runs for a little over a minute (runsMs).
        const name = unique('Coffee sprint ')
        const made = await boundPublicationOf(request, sora.token, map!.treeId, map!.basics, name,
          { reward: 10, maxWinners: 3, endInMs: runsMs })
        const [held] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments',
          { publicationId: made.publicationId })).filter((row) => row.purpose === 'DISTRIBUTION')
        expect(held).toEqual(expect.objectContaining({ status: 'OPEN', remaining: 3 }))
        const [priced] = await query(request, sora.token, 'qb.sponsor.publication-distribution',
          { publicationId: made.publicationId })
        expect(priced).toEqual(expect.objectContaining({ atFloor: true }))
        expect(Number(priced.unit)).toBe(1)

        // Rin starts it (she lit the basics in step 3): one start.
        await pass(request, rin.token, made.publicationId)
        await expect.poll(async () => Number((await query(request, sora.token, 'qb.sponsor.publication-distribution',
          { publicationId: made.publicationId }))[0].starts), { message: 'one start' }).toBe(1)

        // Ended by the minute's tick, then the final job charges the one start and gives back the other 2.
        await expect.poll(async () => {
          const [settled] = await query(request, sora.token, 'qb.sponsor.publication-distribution',
            { publicationId: made.publicationId })
          return settled.finalSettled === true
        }, { message: 'the final settlement', timeout: settledWithinMs, intervals: [5_000] }).toBe(true)
        const settlements = await query(request, sora.token, 'qb.sponsor.publication-distribution-settlements',
          { publicationId: made.publicationId })
        expect(settlements).toEqual([expect.objectContaining({ final: true, starts: 1, toStarts: 1, amount: 1, tax: 0,
          total: 1 })])
        const [after] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments',
          { publicationId: made.publicationId })).filter((row) => row.purpose === 'DISTRIBUTION')
        expect(after).toEqual(expect.objectContaining({ status: 'RELEASED', remaining: 0 }))
      } finally {
        await restore()
      }
    })

  test('7b. an audience-rule publication ended early gives back its unused days by a credit note', async ({ page,
    request }) => {
    test.setTimeout(STEP_TIMEOUT_MS + minuteJobWaitMs())
    const { sora, operator, rin, map } = loop
    const restore = await rememberParams(request, [
      { key: 'qb.audience.billing.enabled', absent: 'false' },
      { key: 'qb.audience.fee.refund-unused-days', absent: 'false' },
    ])
    try {
      await setControlledParam(request, 'qb.audience.billing.enabled', 'true')
      await setControlledParam(request, 'qb.audience.fee.refund-unused-days', 'true')
      // Her operator prices the gender rule at 100 a day (step 2'); one winner's place (a reward of 10), for
      // women, seven days.
      await run(request, operator.operatorToken, 'QB_OPERATOR_AUDIENCE_PRICES_SET', { minimumFee: 0,
        prices: [{ ruleKey: 'gender', dailyPrice: 100 }], reason: 'Closed loop' })
      await fund(request, sora.token, 2000)
      const made = await boundPublicationOf(request, sora.token, map!.treeId, map!.basics, unique('Coffee for one '),
        { reward: 10, maxWinners: 1, audience: [{ key: 'gender', options: ['FEMALE'] }] })
      const [charged] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments',
        { publicationId: made.publicationId })).filter((row) => row.purpose === 'AUDIENCE')
      expect(charged).toBeTruthy()

      // Rin (a woman, she says) takes the one place on its first day: it ends early.
      await run(request, rin.token, 'QB_PROFILE_ATTRIBUTES_SAVE', { profileAnswers: [{ key: 'gender',
        options: ['FEMALE'], number: null }] })
      await pass(request, rin.token, made.publicationId)
      await expect.poll(async () => (await publicationOf(request, sora.token, made.publicationId)).status,
        { message: 'ended by its one winner' }).toBe('ENDED')

      // The job's next run decides it: one day used, the other days and their tax back as a credit note.
      let note: Record<string, unknown> | undefined
      await expect.poll(async () => {
        note = (await query(request, sora.token, 'qb.sponsor.fee-credit-notes', {}))
          .find((row) => row.publicationId === made.publicationId)
        return note !== undefined
      }, { message: 'the credit note', timeout: minuteJobWaitMs(), intervals: [5_000] }).toBe(true)
      expect(note).toEqual(expect.objectContaining({ reason: 'AUDIENCE_UNUSED', usedDays: 1 }))
      // Prepaid: all of it went back where it was paid from (the balances themselves: CreditNoteIT).
      expect(Number(note!.refundedCash) + Number(note!.refundedCredit)).toBe(Number(note!.total))

      // Her publication's page lists it.
      await signIn(page, '/sponsor/', sora.email)
      await expect(page.getByTestId('today-status')).toBeVisible()
      await page.goto(`/sponsor/publications/${made.publicationId}/fees`)
      await expect(page.getByTestId('publication-credit-note-number')).toHaveText(String(note!.creditNoteNo))
    } finally {
      await restore()
    }
  })

  test('7c. F-M8 the exposure fee: bought when submitted, counted by takers, settled once it ends, the rest given back',
    async ({ page, request }) => {
      // It runs a minute and a half (runsMs; it ends by its time: two of the three exposures bought are used, so it is
      // not used up), the grace after that, and the first final job after it.
      const runsMs = 90_000
      const graceSec = 60
      const settledWithinMs = minuteJobWaitMs(runsMs + graceSec * 1_000)
      test.setTimeout(STEP_TIMEOUT_MS + settledWithinMs)
      const { sora, operator, map } = loop
      const restore = await rememberParams(request, [
        { key: 'qb.exposure.billing.enabled', absent: 'false' },
        { key: 'qb.exposure.min-purchase', absent: '100' },
        { key: 'qb.exposure.final.end-grace-sec', absent: '3600' },
      ])
      try {
        await setControlledParam(request, 'qb.exposure.billing.enabled', 'true')
        await setControlledParam(request, 'qb.exposure.min-purchase', '2', { type: 'numeric', precision: 9, scale: 0 })
        await setControlledParam(request, 'qb.exposure.final.end-grace-sec', String(graceSec),
          { type: 'numeric', precision: 5, scale: 0 })
        // Her operator's lead prices an exposure at 20 yen (within the headquarters' range of 1 to 100): three bought set
        // aside 60 and tax 6, two used come to 40 and tax 4, so 22 comes back (a tax that is not 0, and not a whole
        // purchase used, so that the rounding and the giving back are both seen).
        await run(request, operator.operatorToken, 'QB_OPERATOR_EXPOSURE_PRICE_SET', { unit: '20.0000',
          reason: 'Closed loop' })
        await fund(request, sora.token, 1000)
        // The takers first, so that a slow runner does not find the publication ended before they watched it.
        const watchers = [await taker(request, 'Exa'), await taker(request, 'Exb')]
        const videos = await sharedVideos(request, unique('loop'))
        const account = async () => {
          const [w] = await query(request, sora.token, 'qb.sponsor.wallet', {})
          return { spendable: Number(w.cashBalance) + Number(w.feeCreditBalance), held: Number(w.cashHeld) }
        }
        const before = await account()
        const made = await boundPublicationOf(request, sora.token, map!.treeId, map!.basics, unique('Video sprint '),
          { reward: 0, endInMs: runsMs, sharedVideoId: videos.vertical, exposureRequested: 3 })
        const [held] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments',
          { publicationId: made.publicationId })).filter((row) => row.purpose === 'EXPOSURE')
        expect(held).toEqual(expect.objectContaining({ status: 'OPEN', amount: 66 }))
        const [bought] = await query(request, sora.token, 'qb.sponsor.publication-exposure',
          { publicationId: made.publicationId })
        expect(Number(bought.unit)).toBe(20)
        expect(Number(bought.purchased)).toBe(3)

        for (const watcher of watchers) {
          const reported = await run(request, watcher.token, 'QB_EXPOSURE_REPORT', { reports: [{
            publicationId: made.publicationId, kind: 'EXPOSURE', surface: 'VERTICAL', seconds: 95,
            timer: 'SCREEN' }] })
          expect(reported.counted).toBe(1)
        }

        // Ended by its time, then the final job (every minute here) charges the two exposures and gives back the rest.
        await expect.poll(async () => {
          const [row] = await query(request, sora.token, 'qb.sponsor.publication-exposure',
            { publicationId: made.publicationId })
          return row.finalSettled === true
        }, { message: 'the final settlement', timeout: settledWithinMs, intervals: [5_000] }).toBe(true)
        const ended = await publicationOf(request, sora.token, made.publicationId)
        expect(ended).toEqual(expect.objectContaining({ status: 'ENDED', endReason: 'EXPIRED' }))
        const settlements = await query(request, sora.token, 'qb.sponsor.publication-exposure-settlements',
          { publicationId: made.publicationId })
        expect(settlements).toEqual([expect.objectContaining({ final: true, toCount: 2, amount: 40, tax: 4, total: 44 })])
        // The operator the fee belongs to is the Sponsor's (the video is another operator's provider's).
        const [booked] = await query(request, await adminToken(request), 'qb.admin.exposure-settlements',
          { publicationId: made.publicationId })
        expect(booked).toEqual(expect.objectContaining({ operatorId: operator.operatorId, total: 44 }))
        const [after] = (await query(request, sora.token, 'qb.sponsor.publication-prepayments',
          { publicationId: made.publicationId })).filter((row) => row.purpose === 'EXPOSURE')
        expect(after).toEqual(expect.objectContaining({ status: 'RELEASED', remaining: 0 }))
        // The account: what was held is free again, and only the 44 was spent (the 22 left of the 66 came back).
        const now = await account()
        expect(now.held).toBe(before.held)
        expect(now.spendable).toBe(before.spendable - 44)
        // The Sponsor's page, on a publication of its own that is not in a hurry (the first ends within the minute):
        // what is used and left, the low notice (1 of 3 is left: the share is raised to its most, a half, for it), and
        // buying more than the account can cover: the server's quote says how much is short and the purchase is
        // refused with its detail. Both appearances.
        const slow = await boundPublicationOf(request, sora.token, map!.treeId, map!.basics, unique('Video slow '),
          { reward: 0, sharedVideoId: videos.vertical, exposureRequested: 3 })
        for (const watcher of watchers) {
          const reported = await run(request, watcher.token, 'QB_EXPOSURE_REPORT', { reports: [{
            publicationId: slow.publicationId, kind: 'EXPOSURE', surface: 'VERTICAL', seconds: 95, timer: 'SCREEN' }] })
          expect(reported.counted).toBe(1)
        }
        await run(request, await adminToken(request), 'PARAM_SET', { key: 'qb.exposure.low-ratio', value: '0.5' })
        await signIn(page, '/sponsor/', sora.email)
        // Signed in first (the sign-in is not over when the form is sent), as step 7b does.
        await expect(page.getByTestId('today-status')).toBeVisible()
        await page.goto(`/sponsor/publications/${slow.publicationId}/fees`)
        await expect(page.getByTestId('exposure-fee-price')).toContainText('20')
        await expect(page.getByTestId('exposure-fee-left')).toContainText('1 of 3 left')
        await expect(page.getByTestId('exposure-fee-bar')).toHaveAttribute('aria-valuenow', '2')
        await expect(page.getByTestId('exposure-low')).toBeVisible()
        await accessibleInBoth(page, 'sponsor exposure fee: progress and the low notice')
        // A purchase of more than ten times what the account holds: whatever it holds, it cannot cover it.
        const tooMany = Math.ceil((await account()).spendable * 10 / 20) + 1
        await page.getByTestId('exposure-buy-more').click()
        await page.getByTestId('exposure-buy-additional').fill(String(tooMany))
        await expect(page.getByTestId('exposure-buy-estimate')).toBeVisible()
        await expect(page.getByTestId('exposure-buy-short')).toBeVisible()
        await accessibleInBoth(page, 'sponsor exposure fee: buying more, the account short')
        await page.getByTestId('exposure-buy-confirm').click()
        await expect(page.getByTestId('exposure-buy-problem')).toBeVisible()
        await expect(page.getByTestId('exposure-buy-dialog')).toBeVisible()
        await page.keyboard.press('Escape')
        // The first one, ended and settled: the page tells what was settled, once.
        await page.goto(`/sponsor/publications/${made.publicationId}/fees`)
        await expect(page.getByTestId('exposure-settlement')).toHaveCount(1)
        await accessibleInBoth(page, 'sponsor exposure fee: settled')
      } finally {
        await run(request, await adminToken(request), 'PARAM_SET', { key: 'qb.exposure.low-ratio', value: '0.1' })
        await restore()
      }
    })

  test('7d. F-M13 the automatic payment: the switch published, the fee account says so, and it is switched off again',
    async ({ page, request }) => {
      const { sora } = loop
      const restore = await rememberParams(request, [{ key: 'qb.fee.auto-pay.enabled', absent: 'false' }])
      try {
        await signIn(page, '/sponsor/', sora.email)
        await expect(page.getByTestId('today-status')).toBeVisible()
        await page.goto('/sponsor/money/account')
        await expect(page.getByTestId('fee-account-total')).toBeVisible()
        // Off at the first launch: nothing is said.
        await expect(page.getByTestId('fee-account-auto-pay')).toHaveCount(0)
        // Published as true (a controlled change, as everything of money): publishing is turning it on.
        await setControlledParam(request, 'qb.fee.auto-pay.enabled', 'true')
        await page.reload()
        await expect(page.getByTestId('fee-account-auto-pay')).toBeVisible()
        await accessibleInBoth(page, 'sponsor fee account: the automatic payment is on')
      } finally {
        await restore()
      }
    })

  test('9. F-M14: after the loop\'s money, the daily check finds no difference', async ({ page, request }) => {
    test.setTimeout(STEP_TIMEOUT_MS)
    // A run checked after everything above, told by the server's own times: later than the latest run checked before
    // this step. The server reconciles every minute here (QB_RECONCILE_RUN_CRON), so the step waits for the next run;
    // asking for a run again would only replay a scheduled time already run. A difference blocks the month's journal
    // export: the loop must leave none.
    const admin = await adminToken(request)
    const checked = (rows: Record<string, unknown>[]) => rows.map((row) => Date.parse(String(row.checkedAt)))
    const before = Math.max(0, ...checked(await query(request, admin, 'qb.admin.recon-runs', {})))
    let latest: Record<string, unknown> | undefined
    await expect.poll(async () => {
      latest = (await query(request, admin, 'qb.admin.recon-runs', {}))
        .find((row) => Date.parse(String(row.checkedAt)) > before)
      return latest !== undefined
    }, { message: 'a reconciliation checked after the loop', timeout: 120_000, intervals: [5_000] }).toBe(true)
    expect(latest!.status, `the run's summary: ${String(latest!.summary)}`).toBe('OK')

    await signInAdmin(page)
    await page.goto(`/admin/qb/finance/reconciliation?run=${String(latest!.runId)}&level=DIFFERENCE`)
    await expect(page.getByTestId('recon-level-filter')).toHaveAttribute('data-level', 'DIFFERENCE')
    await expect(page.getByTestId('recon-items')).toBeVisible()
    await expect(page.getByTestId('recon-group')).toHaveCount(0)
  })
})

/** An approved Sponsor moved to the operator (a Sponsor signs up with the default operator). */
async function sponsorOfOperator(request: Parameters<typeof approvedSponsor>[0], operatorId: string, name: string) {
  const sponsor = await approvedSponsor(request, name)
  const me = await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${sponsor.token}` } })).json()
  const hq = await tokenOf(request, await contentAdmin(request), PASSWORD, 'admin')
  await run(request, hq, 'QB_SPONSOR_OPERATOR_ASSIGN', { userId: me.userId, operatorId, reason: 'Closed loop' })
  return { ...sponsor, token: await tokenOf(request, sponsor.email, PASSWORD, 'sponsor') }
}
