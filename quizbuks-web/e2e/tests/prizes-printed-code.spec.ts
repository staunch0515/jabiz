import { completeQuiz, query } from './content'
import { allowRewardMethods } from './publishing'
import { accessibleInBoth, expect, expectAccessible, openArea, prepareQuizbuks, run, signIn, test } from './support'
import { reviewerFor } from './operators'
import { approvedSponsor, takerInJapan } from './wallet'

/**
 * Walk B S15-6 (P24): the lasting code to print is back under the counter code (Q119e §2 note 4). A Taker who scans
 * it makes a claim waiting for the Sponsor (CLAIMED): board S15's rows 「到店领取 · 13:52 申请 · 拒绝… / 已交给学者」. Three
 * Takers pass a publication paid with a prize at the counter and scan the printed code; the queue shows their three
 * rows, one is declined after asking and one handed over, which moves it to today's done.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('three Learners scan the printed code: their claims wait, one is declined and one handed over', async ({ page, request }) => {
  test.setTimeout(300_000)
  const sponsor = await approvedSponsor(request, 'Printed')
  await allowRewardMethods(request, sponsor.token, ['PLATFORM', 'OFFLINE_REDEEM'])
  const quiz = await completeQuiz(request, sponsor.token, { questions: 1 })
  const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0].versionId
  const now = Date.now()
  const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name: `Printed code ${now}`,
    regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(), endAt: new Date(now + 7 * 86_400_000).toISOString(),
    timeLimitSec: 300, passScore: 1, rewardMethod: 'OFFLINE_REDEEM', prizeName: 'Tea sampler', maxWinners: 50,
    redeemDescription: 'Show the pass at the counter.',
    tiers: [{ fromScore: 0, toScore: 0, reward: 0 }, { fromScore: 1, toScore: 1, reward: 300 }] })
  const publicationId = saved.publicationId as string
  const submitted = await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
  if (submitted.approval === 'PENDING') {
    await run(request, await reviewerFor(request, sponsor.token), 'APPROVAL_DECIDE',
      { requestId: submitted.approvalRequestId, decision: 'APPROVE' })
  }

  // Three Takers pass it.
  const takers = await Promise.all(['Lin', 'Wang', 'Aki'].map((name) => takerInJapan(request, name)))
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.app.publication', {
      headers: { Authorization: `Bearer ${takers[0].token}` },
      data: { params: { publicationId, at: new Date().toISOString(), country: 'JP' } },
    })
    if (!response.ok()) return false
    return ((await response.json()).items ?? [])[0]?.canStart === true
  }, { message: 'the publication goes live', timeout: 30_000 }).toBe(true)
  for (const taker of takers) {
    const started = await run(request, taker.token, 'QB_ATTEMPT_START', { publicationId })
    const questions = started.questions as { no: number; options: { no: number; text: string }[] }[]
    const answers = questions.map((q) => ({ questionNo: q.no,
      selected: q.options.filter((o) => o.text.startsWith('Right')).map((o) => o.no) }))
    const result = await run(request, taker.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
      answers })
    expect(result.rewardStatus).toBe('REDEEM')
  }

  // The Sponsor opens 「打印固定码…」 under the counter code: the lasting code, as a link the Takers' cameras open.
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page.getByTestId('today-status')).toBeVisible()
  await openArea(page, 'scholars', 'prizes')
  await expect(page.getByTestId('counter-staff-manage')).toBeVisible()
  // The prizes left name the prize, not its description (S15-1).
  await expect(page.getByTestId('counter-stock-row').filter({ hasText: 'Tea sampler' })).toContainText('47 / 50')
  await page.getByTestId('counter-printed').click()
  const dialog = page.getByTestId('counter-printed-dialog')
  const image = dialog.getByTestId('counter-printed-image')
  await expect(image).toBeVisible()
  const link = (await image.getAttribute('data-link'))!.trim()
  expect(link).toMatch(/\/redeem\/[A-Za-z0-9_-]{30,}$/)
  await expectAccessible(page, 'sponsor printed code')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // Each scans it: a claim that waits for the Sponsor (the code could have been scanned anywhere).
  const scannedKey = decodeURIComponent(link.slice(link.lastIndexOf('/') + 1))
  for (const taker of takers) {
    const checked = await run(request, taker.token, 'QB_REDEEM_TOKEN_CHECK', { scannedKey })
    const redemptionId = (checked.prizes as { redemptionId: string }[])[0].redemptionId
    const claimed = await run(request, taker.token, 'QB_REDEMPTION_CLAIM', { scannedKey, redemptionId })
    expect(claimed.status).toBe('CLAIMED')
  }

  // 等你处理: their three rows, 到店领取 with 拒绝… and 已交给学者.
  await page.reload()
  const rows = page.getByTestId('prize-queue').getByTestId('prize-row').filter({ hasText: 'Tea sampler' })
  await expect(rows).toHaveCount(3, { timeout: 60_000 })
  // The name as the row writes it (「Lin · Tea sampler × 1」): a plain text filter ignores case, and every row's
  // 「Decline…」 holds "line".
  const named = (name: string) => rows.filter({ hasText: `${name} · ` })
  for (const name of ['Lin', 'Wang', 'Aki']) {
    const row = named(name)
    await expect(row).toHaveAttribute('data-kind', 'STORE')
    await expect(row.getByTestId('prize-decline')).toBeEnabled()
    await expect(row.getByTestId('prize-handed')).toBeEnabled()
  }
  await accessibleInBoth(page, 'sponsor prize claims from the printed code')

  // Wang is not at the counter: declined after asking; the prize can still be claimed.
  await named('Wang').getByTestId('prize-decline').click()
  const ask = page.getByRole('alertdialog')
  await expect(ask).toBeVisible()
  await ask.getByRole('button').last().click()
  await expect(named('Wang')).toHaveCount(0)

  // Lin is: handed over, now among today's done.
  await named('Lin').getByTestId('prize-handed').click()
  await expect(named('Lin')).toHaveCount(0)
  await expect(page.getByTestId('prizes-done').getByTestId('prize-done-row').filter({ hasText: 'Lin · ' })).toBeVisible()
  await expect(rows).toHaveCount(1)
})
