import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { expect, openArea, prepareQuizbuks, run, signIn, test, unique } from './support'
import { completeQuiz, query } from './content'
import { decideReview } from './publishing'
import { rewardingPublication, startAttempt, submitRight } from './transactions'
import { fundedSponsor, takerInJapan } from './wallet'

/**
 * The Sponsor app's transactions (Q119f, board S24; before it Q9b, M-50 – M-52): a Sponsor who topped up 1,000 Kudos
 * publishes a quiz paying 600; one Taker is paid, the next waits for a top-up (no ledger move yet: the Kudos wallet's
 * card says it waits). The month's rows and sums show exactly these, never another Sponsor's; narrowing to one Taker
 * (from the reward's row) or to the publication (from its page) narrows the rows, and the downloaded CSV has the rows
 * shown.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The lines of a downloaded CSV, without its byte order mark. */
async function downloadedCsv(page: Page, testId: string): Promise<string[]> {
  const downloading = page.waitForEvent('download')
  await page.getByTestId(testId).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/\.csv$/)
  const text = await readFile(await download.path(), 'utf8')
  return text.replace(/^\uFEFF/, '').split(/\r\n/).filter((line) => line !== '')
}

test('a Sponsor reads, narrows and exports their transactions', async ({ page, request }) => {
  test.setTimeout(240_000)
  // Another sponsor's top-up of a distinct amount, which must never show.
  await fundedSponsor(request, 1500)
  const sponsor = await fundedSponsor(request, 1000)
  const miaName = unique('Mia ')
  const mia = await takerInJapan(request, miaName)
  const noah = await takerInJapan(request, unique('Noah '))
  const { publicationId } = await rewardingPublication(request, sponsor.token, 600, mia.token)
  const miaAttempt = await startAttempt(request, mia.token, publicationId)
  const noahAttempt = await startAttempt(request, noah.token, publicationId)
  expect(await submitRight(request, mia.token, miaAttempt)).toBe('PAID')
  // 400 Kudos are left: the next 600 wait for a top-up.
  expect(await submitRight(request, noah.token, noahAttempt)).toBe('PENDING')

  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await openArea(page, 'money')
  await expect(page).toHaveURL(/\/sponsor\/money\/accounts$/)
  await expect(page.getByTestId('money-card-wallet-amount')).toHaveText('400 Kudos')
  await expect(page.getByTestId('money-card-wallet-pending')).toContainText('600')
  await page.getByTestId('money-card-wallet-transactions').click()
  await expect(page).toHaveURL(/\/sponsor\/money\/transactions\?account=WALLET$/)
  await page.getByTestId('page-tab-transactions').click()
  await expect(page).toHaveURL(/\/sponsor\/money\/transactions$/)
  const rows = page.getByTestId('ledger-row')
  await expect(rows).toHaveCount(2)
  await expect(page.getByTestId('ledger-sum-incoming')).toContainText('1,000 Kudos')
  await expect(page.getByTestId('ledger-sum-rewards')).toContainText('600 Kudos')
  const reward = rows.filter({ hasText: miaName })
  await expect(reward).toHaveAttribute('data-kind', 'REWARD')
  await expect(reward.getByTestId('ledger-amount')).toHaveText('−600')
  await expect(reward.getByTestId('ledger-balance')).toHaveText('400')
  await expect(page.locator('[data-testid="ledger-row"][data-kind="TOP_UP"]')).toHaveCount(1)
  await expect(page.getByTestId('money-transactions')).not.toContainText('1,500')
  await expect(page.getByTestId('money-transactions')).not.toContainText('JPY')

  // The platform fee account had nothing this month.
  await page.getByRole('radio', { name: 'Platform fee account' }).click()
  await expect(page).toHaveURL(/account=FEE$/)
  await expect(page.getByTestId('ledger-empty')).toBeVisible()
  await page.getByRole('radio', { name: 'All accounts' }).click()
  await expect(rows).toHaveCount(2)

  // Only Mia's, from her name on the reward's row.
  await reward.getByTestId('ledger-taker').click()
  await expect(page.getByTestId('ledger-clear-user')).toContainText(miaName)
  await expect(rows).toHaveCount(1)
  const mine = await downloadedCsv(page, 'ledger-export-csv')
  expect(mine).toHaveLength(1 + 1)
  expect(mine[1]).toContain(miaName)

  // Everything again: the export has every row of this sponsor's, none of the other's.
  await page.getByTestId('ledger-clear-user').click()
  await expect(rows).toHaveCount(2)
  const all = await downloadedCsv(page, 'ledger-export-csv')
  expect(all).toHaveLength(1 + 2)
  expect(all.join('\n')).not.toContain('1500')

  // From the publication's page: its rewards only.
  await page.goto(`/sponsor/publications/${publicationId}`)
  await page.getByTestId('publication-transactions').click()
  await expect(page).toHaveURL(new RegExp(`/sponsor/money/transactions\\?publication=${publicationId}$`))
  await expect(rows).toHaveCount(1)
  await expect(page.getByTestId('ledger-clear-publication')).toBeVisible()
})

/**
 * Q81 (docs/quizbuks/plans/Q81-question-pick.md): a publication drawing three of its version's five questions gives a
 * taker three of them, numbered 1..3, and scores them over a full score of 3; answering by the numbers shown pays the
 * top tier.
 */
test('a publication drawing three of five questions gives a Taker three and pays full marks (Q81)',
  async ({ request }) => {
    const sponsor = await fundedSponsor(request, 1000)
    const quiz = await completeQuiz(request, sponsor.token, { questions: 5 })
    const versionId = (await query(request, sponsor.token, 'qb.sponsor.quiz-versions', { quizId: quiz.quizId }))[0]
      .versionId as string
    const now = Date.now()
    const saved = await run(request, sponsor.token, 'QB_PUBLICATION_SAVE', { versionId, name: unique('Picked quiz '),
      regions: ['GLOBAL'], startAt: new Date(now - 60_000).toISOString(),
      endAt: new Date(now + 7 * 86_400_000).toISOString(), passScore: 2, pickCount: 3, budgetCap: 500,
      maxWinners: 5, tiers: [{ fromScore: 0, toScore: 1, reward: 0 }, { fromScore: 2, toScore: 2, reward: 10 },
        { fromScore: 3, toScore: 3, reward: 100 }] })
    expect(saved.fullScore).toBe(3)
    expect(saved.problems).toEqual([])
    const publicationId = saved.publicationId as string
    await run(request, sponsor.token, 'QB_PUBLICATION_SUBMIT', { publicationId })
    await decideReview(request, sponsor.token, publicationId, 'APPROVE')
    const taker = await takerInJapan(request, 'Pick')
    const started = await run(request, taker.token, 'QB_ATTEMPT_START', { publicationId })
    const questions = started.questions as { no: number; stem: string }[]
    expect(questions.map((q) => q.no)).toEqual([1, 2, 3])
    expect(new Set(questions.map((q) => q.stem)).size).toBe(3)
    const result = await run(request, taker.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId,
      answers: (started.questions as { no: number; options: { no: number; text: string }[] }[]).map((q) => ({
        questionNo: q.no, selected: q.options.filter((o) => o.text.startsWith('Right')).map((o) => o.no) })) })
    expect(result.score).toBe(3)
    expect(result.fullScore).toBe(3)
    expect(result.rewardStatus).toBe('PAID')
    expect((result.questions as { no: number }[]).map((q) => q.no)).toEqual([1, 2, 3])
    // The result page reads the same three, numbered the same.
    const detail = await run(request, taker.token, 'QB_ATTEMPT_RESULT', { attemptId: started.attemptId })
    expect((detail.questions as { no: number }[]).map((q) => q.no)).toEqual([1, 2, 3])
  })
