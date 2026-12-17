import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { upload } from './content'
import { reviewerFor } from './operators'
import { expect, expectAccessible, PASSWORD, prepareQuizbuks, rows, run, signIn, test, tokenOf,
  verifiedUser } from './support'

/*
 * Three languages, package 2 (boards S5bi and S33i, Sponsor prototype 1797259492-2904) at 390 and 1280 px in Chinese,
 * for the pull request's table: the onboarding's one field with 「名字不翻译」 and the AI's hint, and the public page's
 * three rows, then the brand name not translated. Saving, the box and the names sent are the server's; which row is
 * the AI's comes from the AI's fill, which e2e does not run (the AI is off): for the board's picture only, the
 * Japanese row is answered as the AI's. The rows' states and the texts are asserted in page/companyNames.test.tsx and
 * apply/apply.test.tsx, the AI's fill and the review in CompanyNamesIT.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Tokyo' })

const SPONSOR = 'urn:jabiz:dataset:sponsor:QbSponsor'

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

async function at(page: Page, width: number, board: string, file: string) {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
  await boardShot(page, board, `${file}-${width}.png`, { fullPage: true })
}

test('boards S5bi and S33i at 390 and 1280 px (three languages, package 2)', async ({ page, request }) => {
  test.setTimeout(300_000)
  const email = await verifiedUser(request, 'sponsor', '陈静', 'zh')

  // S5bi: the onboarding's field, the box and the hint (the gate passed, as on the phone).
  await page.route(/\/api\/queries\/qb\.sponsor\.apply-gate(\?|$)/, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: Record<string, unknown>[] }
    body.items = [{ ...(body.items?.[0] ?? {}), gated: true, questions: 5, open: true,
      passedAt: new Date(Date.now() - 15 * 60_000).toISOString() }]
    await route.fulfill({ response, json: body })
  })
  await signIn(page, '/sponsor/apply', email)
  await page.getByTestId('apply-terms').click()
  await page.getByTestId('apply-terms-next').click()
  await expect(page.getByTestId('apply-form')).toBeVisible()
  await page.getByTestId('apply-company').fill('云岭茶舍')
  await page.getByTestId('apply-website').fill('https://yunling-tea.example')
  await expect(page.getByTestId('apply-company-untranslated')).not.toBeChecked()
  // The hint is behind the ⓘ after the field's name (S0i): it shows on focus.
  await page.getByTestId('apply-company-hint').focus()
  await expect(page.getByTestId('apply-company-hint-bubble')).toHaveText('用哪种语言填都行。提交时 AI 补上另外两种语言，标「AI」，'
    + '和这个一起给运营商审核；通过后在「云岭茶舍 › 公开主页」里看和改。')
  await expectAccessible(page, 'S5bi')
  for (const width of [390, 1280]) await at(page, width, 'S5bi', 'S5bi-OnboardFormI18n')
  await page.unroute(/\/api\/queries\/qb\.sponsor\.apply-gate(\?|$)/)

  // Approved, with English and Japanese written by the Sponsor (no language left for the AI: an earlier test may have
  // switched it on, and its name arriving later would change the onboarding under the page), and a logo as the board
  // has (its pill then says 换一张).
  const token = await tokenOf(request, email, PASSWORD, 'sponsor')
  const logo = await upload(request, token, 'qb.sponsor-avatar', 'logo.jpg', 'image/jpeg', readFileSync(new URL(
    '../../../docs/quizbuks/first-launch-sample/sponsors/official/images/avatar.jpg', import.meta.url)))
  const applied = await run(request, token, 'QB_SPONSOR_APPLY', { displayName: '陈静', company: '云岭茶舍',
    language: 'zh', acceptTerms: true, avatar: logo, companyNames: { en: { text: 'Yunling Teahouse' }, ja: { text: '雲嶺茶舎' } } })
  if (applied.approval === 'PENDING') {
    await run(request, await reviewerFor(request, token), 'APPROVAL_DECIDE', { requestId: applied.approvalRequestId,
      decision: 'APPROVE' })
  }
  await expect.poll(async () => (await rows(request, token, SPONSOR, []))[0]?.attributes.reviewStatus,
    { timeout: 30_000 }).toBe('APPROVED')

  // S33i: the three rows; Japanese shown as the AI would have filled it.
  await page.route(/\/api\/datasets\/urn(:|%3A)jabiz(:|%3A)dataset(:|%3A)sponsor(:|%3A)QbSponsor\/query/,
    async (route) => {
      const response = await route.fetch()
      const body = await response.json() as { items?: { attributes: Record<string, unknown> }[] }
      const own = body.items?.[0]?.attributes
      if (own) {
        const rows = JSON.parse(String(own.companyTranslations ?? '{}')) as Record<string, unknown>
        const hash = (rows.en as { company?: { hash?: string } } | undefined)?.company?.hash ?? null
        rows.ja = { company: { text: '雲嶺茶舎', hash, origin: 'AI' } }
        own.companyTranslations = JSON.stringify(rows)
      }
      await route.fulfill({ response, json: body })
    })
  await page.goto('/sponsor/company/page')
  await expect(page.getByTestId('s33-company')).toHaveValue('云岭茶舍')
  await expect(page.getByTestId('s33-company-en')).toHaveValue('Yunling Teahouse')
  await expect(page.getByTestId('s33-company-edited-en')).toHaveText('你改过')
  await expect(page.getByTestId('s33-company-ai-ja')).toHaveText('AI')
  await expect(page.getByTestId('editor-section-basics').getByText('换一张', { exact: true })).toBeVisible()
  await expectAccessible(page, 'S33i')
  for (const width of [390, 1280]) await at(page, width, 'S33i', 'S33i-three-names')

  // S33i, the brand name: one row.
  await page.getByTestId('s33-company-untranslated').click()
  await expect(page.getByTestId('s33-company-also')).toHaveText('日本語、English 也显示「云岭茶舍」。')
  for (const width of [390, 1280]) await at(page, width, 'S33i', 'S33i-brand-name')
  await page.getByTestId('s33-save').click()
  await expect(page.getByTestId('sponsor-page-done')).toBeVisible()
  await expect.poll(async () => (await rows(request, token, SPONSOR, []))[0]?.attributes.changeCompanyUntranslated,
    { timeout: 30_000 }).toBe(true)
})
