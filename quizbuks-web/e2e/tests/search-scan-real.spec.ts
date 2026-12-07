import { animationsSettled } from '@jabiz/ui/testing/playwright'
import type { Page } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, test, unique } from './support'
import { fundedSponsor, taker, untilLive } from './play'
import { livePublication } from './sponsor-pages'

/*
 * T3 (the 2026-12-07 walk of the real app against boards ⑫ and ⑬): against the packaged app, nothing in the answers
 * changed by the test. A Sponsor without a page of its own is found by the company its cards show, and its row leads to
 * its quizzes; the scanner's 「输入码」 opens a quiz from its link and says when a link is not this app's.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A screenshot kept in the test's output folder under the name of the pull request's table, and attached. */
async function shot(page: Page, name: string, file: string) {
  await animationsSettled(page)
  const path = test.info().outputPath(file)
  await page.screenshot({ path })
  await test.info().attach(name, { path, contentType: 'image/png' })
}

test.describe('⑫ and ⑬ in the real app, at 390 px in Chinese', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('⑫ finds a Sponsor without a page by its company; ⑬ 输入码 opens a quiz from its link', async ({ page, request }) => {
    test.setTimeout(240_000)
    const company = unique('无主页茶铺')
    const sponsor = await fundedSponsor(request, company)
    const quiz = await livePublication(request, sponsor, `${company}的第一题`, {}, { language: 'zh' })
    const me = await taker(request, 'T3 search')
    await untilLive(request, me.token, quiz)

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ⑫: the head has no filters' button; the tab "发起方" has the Sponsor, its row says it has a quiz open.
    await page.goto(`/taker/search?q=${encodeURIComponent(company)}&tab=sponsors`)
    await expect(page.getByTestId('feed-filters-open')).toHaveCount(0)
    const row = page.getByTestId('search-sponsor').filter({ hasText: company })
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-page', 'false')
    await expect(row.getByTestId('search-sponsor-open')).toHaveText('1 个知识问答进行中')
    await shot(page, '⑫ 发起方（没有主页）', 'Search-sponsor-no-page-390.png')
    // Without a page, the row leads to its quizzes: the search by its company.
    await row.click()
    await expect(page.getByTestId('search-results')).toHaveAttribute('data-tab', 'quizzes')
    await expect(page.getByTestId('search-row').filter({ hasText: `${company}的第一题` })).toHaveCount(1)

    // ⑬: 「从相册选图」 and 「输入码」 side by side.
    await page.goto('/taker/scan')
    await expect(page.getByTestId('scan-from-photo')).toBeVisible()
    await expect(page.getByTestId('scan-type-code')).toHaveText('输入码')
    await shot(page, '⑬ 扫一扫', 'Scan-390.png')
    await page.getByTestId('scan-type-code').click()
    const sheet = page.getByTestId('scan-code-sheet')
    await expect(sheet).toBeVisible()
    // Another site's link: the same sentence as a scanned code that is not this app's; nothing opens.
    await sheet.getByTestId('scan-code-input').fill('https://example.com/p/1')
    await sheet.getByTestId('scan-code-open').click()
    await expect(sheet.getByTestId('scan-code-foreign')).toContainText('这不是')
    await shot(page, '⑬ 输入码（不是本站的码）', 'Scan-type-code-390.png')
    // The quiz's own link opens its page.
    const origin = new URL(page.url()).origin
    await sheet.getByTestId('scan-code-input').fill(`${origin}/taker/p/${quiz}`)
    await sheet.getByTestId('scan-code-open').click()
    await expect(page).toHaveURL(new RegExp(`/taker/p/${quiz}$`))
  })
})
