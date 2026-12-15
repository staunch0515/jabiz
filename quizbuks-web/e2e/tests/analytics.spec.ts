import { readFile } from 'node:fs/promises'
import type { APIRequestContext, Page } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, signOutSponsor, test, unique } from './support'
import { rewardingPublication, startAttempt, submitRight } from './transactions'
import { fundedSponsor, takerInJapan } from './wallet'

/**
 * The sponsor console's analytics (docs/quizbuks/plans/Q9e-analytics.md, Q9e2; M-10, M-11, M-40 – M-43): a sponsor's
 * publication is answered right by two takers; after the analytics job's next run (every minute in these tests,
 * `QB_ANALYTICS_RUN_CRON`) the dashboard shows the spending and the publication among the top ones, its analytics
 * page the counts, the funnel and the questions held back below the minimum group, and the exported CSV the trend
 * shown. Another sponsor finds nothing of it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A template's rows as the sponsor reads them. */
async function templateRows(request: APIRequestContext, token: string, id: string, params: Record<string, unknown>) {
  const response = await request.post(`/api/queries/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { params, limit: 50 },
  })
  expect(response.status(), `${id}: ${await response.text()}`).toBe(200)
  return ((await response.json()).items ?? []) as Record<string, unknown>[]
}

/** The lines of a downloaded CSV, without its byte order mark. */
async function downloadedCsv(page: Page, testId: string): Promise<string[]> {
  const downloading = page.waitForEvent('download')
  await page.getByTestId(testId).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/\.csv$/)
  const text = await readFile(await download.path(), 'utf8')
  return text.replace(/^﻿/, '').split(/\r\n/).filter((line) => line !== '')
}

/** How long the test may run: its assertions on "today" and the 7 days must not straddle a day change. */
const RUN_MS = 300_000

/**
 * Waits for the deployment's day (Asia/Tokyo, UTC+9 without summer time) to change when the test would run across
 * it: the spending "today", the day buckets and the trend read the day the job recorded, and a completion of 23:59
 * is no longer "today" a minute later (docs/quizbuks/troubleshooting.md T14).
 */
async function notAcrossTokyoMidnight(): Promise<number> {
  const day = 24 * 3_600_000
  const sinceMidnight = (Date.now() + 9 * 3_600_000) % day
  const left = day - sinceMidnight
  if (left > RUN_MS) {
    return 0
  }
  // A little past midnight, so that the job's next run has the new day too.
  const wait = left + 90_000
  await new Promise((resolve) => setTimeout(resolve, wait))
  return wait
}

test('a Sponsor reads the dashboard and a publication\'s analytics, and exports its trend', async ({ page, request }) => {
  // The wait for midnight, at most RUN_MS and a little more, then the run.
  test.setTimeout(2 * RUN_MS + 2 * 60_000)
  await notAcrossTokyoMidnight()
  const other = await fundedSponsor(request, 1000)
  const sponsor = await fundedSponsor(request, 1000)
  const mia = await takerInJapan(request, unique('Mia '))
  const noah = await takerInJapan(request, unique('Noah '))
  const { publicationId, name } = await rewardingPublication(request, sponsor.token, 100, mia.token)
  for (const taker of [mia, noah]) {
    const started = await startAttempt(request, taker.token, publicationId)
    expect(await submitRight(request, taker.token, started)).toBe('PAID')
  }

  // The job's next run puts the completions into the hourly buckets (the top publications read them).
  await expect.poll(async () => {
    const top = await templateRows(request, sponsor.token, 'qb.sponsor.analytics.top', { at: new Date().toISOString() })
    return Number(top.find((row) => row.publicationId === publicationId)?.completions7d ?? 0)
  }, { message: 'the analytics job counts the completions', timeout: 150_000, intervals: [2_000] }).toBe(2)

  // Another sponsor reads nothing of it, even by its key.
  expect(await templateRows(request, other.token, 'qb.sponsor.analytics.overview', { publicationId })).toEqual([])
  const othersTop = await templateRows(request, other.token, 'qb.sponsor.analytics.top', { at: new Date().toISOString() })
  expect(othersTop.map((row) => row.publicationId)).not.toContain(publicationId)

  // "Today" (S1, board D1; the dashboard's charts went): the last seven days in the head (the job's buckets), the
  // running publication with its figures and the wallet.
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await expect(page.getByTestId('today-head-line')).toContainText('in the last 7 days 2 Takers took a challenge, 2 passed')
  const live = page.getByTestId('today-live-row')
  await expect(live).toHaveCount(1)
  await expect(live).toHaveAttribute('data-publication', publicationId)
  await expect(live).toContainText(name)
  // Board S7: the Takers who passed, large, with its word under it; then what is left of the budget.
  await expect(live.getByTestId('today-live-passes')).toHaveText('2passed')
  await expect(live.getByTestId('today-live-left')).toHaveText(/^300\s\/\s500 Kudos budget left$/)
  await expect(page.getByTestId('today-money-wallet')).toHaveText('Kudos wallet 800 Kudos')

  // The publication's analytics.
  await page.goto(`/sponsor/publications/${publicationId}/analytics`)
  // Days are the deployment's (the zone the job recorded), not the browser's.
  await expect(page.getByTestId('analytics-updated')).toContainText('(Asia/Tokyo)')
  await expect(page.getByTestId('analytics-title')).toHaveText(`Analytics: ${name}`)
  await expect(page.getByTestId('overview-completions-value')).toHaveText('2')
  await expect(page.getByTestId('overview-starts-value')).toHaveText('2')
  await expect(page.getByTestId('overview-passes-value')).toHaveText('2')
  await expect(page.getByTestId('overview-spent-value')).toHaveText('200 Kudos')
  await expect(page.getByTestId('overview-completion-rate-value')).toHaveText('100%')
  // Two completions are fewer than the minimum group (5): the average time and the questions are held back.
  await expect(page.getByTestId('overview-avg-duration-value')).toHaveText('Hidden')
  await expect(page.getByTestId('overview-k')).toContainText('Shown once at least 5 people have completed it')
  await expect(page.getByTestId('funnel-passes')).toBeVisible()
  await expect(page.getByTestId('questions-suppressed')).toContainText('shown once at least 5 people have answered')
  await expect(page.getByTestId('question-row')).toHaveCount(1)
  await expect(page.getByTestId('question-suppressed')).toHaveText('Shown once at least 5 people have answered.')

  // The last 24 hours by the hour, then the last 7 days; each chart's data as a table.
  await expect(page.getByTestId('trend')).toHaveAttribute('data-buckets', '24')
  await expect(page.getByTestId('trend-completions-caption')).toHaveText('Completions by hour: 2 in all')
  await page.getByRole('radio', { name: 'Last 7 days (by the day)' }).click()
  await expect(page.getByTestId('trend')).toHaveAttribute('data-buckets', '7')
  await page.getByTestId('trend-table').getByText('Show the data as a table').click()
  await expect(page.getByTestId('trend-row')).toHaveCount(7)

  // The export has the trend shown: seven days, the two completions among them.
  const lines = await downloadedCsv(page, 'export-trend-csv')
  expect(lines).toHaveLength(1 + 7)
  const completions = lines[0].split(',').map((cell) => cell.replace(/"/g, '')).indexOf('Completions')
  expect(completions).toBeGreaterThan(-1)
  expect(lines.slice(1).reduce((sum, line) => sum + Number(line.split(',')[completions].replace(/"/g, '')), 0))
    .toBe(2)
  expect(lines.join('\n')).not.toContain('Mia')

  // From the publication's page too.
  await page.goto(`/sponsor/publications/${publicationId}`)
  await page.getByTestId('publication-more').click()
  await page.getByTestId('publication-analytics-link').click()
  await expect(page).toHaveURL(new RegExp(`/sponsor/publications/${publicationId}/analytics$`))
  await expect(page.getByTestId('overview-as-of')).toContainText('(Asia/Tokyo)')

  // Another sponsor opening the same address finds nothing, and the page asks for nothing more of it.
  await signOutSponsor(page)
  await expect(page).toHaveURL(/\/sponsor\/login$/)
  await signIn(page, '/sponsor/', other.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  // Only the reads of this publication: the dashboard's own trend (of all the sponsor's) may still be on its way.
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/queries/qb.sponsor.analytics.')
      && (request.postData() ?? '').includes(publicationId)) asked.push(new URL(request.url()).pathname)
  })
  const overview = page.waitForResponse((response) =>
    response.url().endsWith('/api/queries/qb.sponsor.analytics.overview'))
  await page.goto(`/sponsor/publications/${publicationId}/analytics`)
  await overview
  await expect(page.getByText('This publication does not exist, or it is not yours.')).toBeVisible()
  await expect(page.getByTestId('analytics-overview')).toHaveCount(0)
  await expect(page.getByTestId('analytics-export')).toHaveCount(0)
  expect(asked.filter((path) => !path.endsWith('.overview'))).toEqual([])
})
