import { expect, expectAccessible, prepareQuizbuks, run, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication, publishedPage } from './sponsor-pages'

/*
 * 2026-11-28 (the requester): the sponsor's row at the top of a start page and of a result has the sponsor's slogan
 * (their page's headline, "标语" in the console) under the name, not the word "Sponsor", and all of the row leads to
 * their mini site; the result has no block for the sponsor's page further down any more.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('the start page names the sponsor with their slogan, and the result with when it was answered, all of the row to their page', async ({
  page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request)
  const handle = await publishedPage(request, sponsor.token, 'Fresh bread daily')
  const publicationId = await livePublication(request, sponsor, unique('Slogan run '))
  const me = await taker(request, 'Rin')
  await untilLive(request, me.token, publicationId)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/p/${publicationId}`)
  const row = page.getByTestId('detail-author')
  await expect(row.getByTestId('detail-sponsor-slogan')).toHaveText('Fresh bread daily')
  await expect(row).not.toContainText('Sponsor')
  // 2026-11-29: no "Page" button on the row; the row itself leads there.
  await expect(row.getByTestId('detail-sponsor-page')).toHaveCount(0)
  await expectAccessible(page, 'app start page with the sponsor\'s slogan')
  // Anywhere on the row: the slogan itself leads to the mini site.
  await row.getByTestId('detail-sponsor-slogan').click()
  await expect(page).toHaveURL(new RegExp(`/taker/s/${handle}$`))

  // The result (Q121c, board ③): the sponsor's row at its top with when it was answered instead of the slogan, the
  // quiz's name under it, no block for the sponsor's page further down; all of the row leads to their page.
  const started = await run(request, me.token, 'QB_ATTEMPT_START', { publicationId })
  await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers: [] })
  await page.goto(`/taker/result/${started.attemptId}`)
  const lead = page.locator('[data-testid="page-lead"][data-lead="entity"]')
  await expect(lead.getByTestId('lead-note')).toContainText('Finished')
  await expect(page.getByTestId('result-name')).toBeVisible()
  await expect(page.getByTestId('sponsor-visit')).toHaveCount(0)
  await expectAccessible(page, 'app result with the sponsor\'s row')
  await lead.getByTestId('lead-link').click()
  await expect(page).toHaveURL(new RegExp(`/taker/s/${handle}$`))
})
  await run(request, me.token, 'QB_ATTEMPT_SUBMIT', { attemptId: started.attemptId, publicationId, answers: [] })
  await page.goto(`/taker/result/${started.attemptId}`)
  const summary = page.getByTestId('result-summary')
  await expect(summary.getByTestId('detail-sponsor-slogan')).toHaveText('Fresh bread daily')
  await expect(summary.getByTestId('result-name')).toBeVisible()
  await expect(page.getByTestId('sponsor-visit')).toHaveCount(0)
  await expectAccessible(page, 'app result with the sponsor\'s slogan')
  await summary.getByTestId('detail-author').click()
  await expect(page).toHaveURL(new RegExp(`/taker/s/${handle}$`))
})
