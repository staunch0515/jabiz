import type { Page } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, takerWithPassword, test } from './support'

/*
 * Q122e: signed in, no page ends with the row of text links "帮助 用户条款 隐私政策" (the frame's footer; boards ㊲ ㊳ ㊺
 * ㊺b draw none). Screenshots at 390 px in Chinese for the pull request's table (`*-390.png`): the terms in effect (㊺),
 * an older version where the test system has one (㊺b), and the privacy text. Signed out, the texts keep the row.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A screenshot kept in the test's output folder under the name of the pull request's table, and attached. */
async function shot(page: Page, name: string, file: string) {
  const path = test.info().outputPath(file)
  await page.mouse.move(0, 0)
  await page.screenshot({ path, fullPage: true })
  await test.info().attach(name, { path, contentType: 'image/png' })
}

test.describe('signed in, the texts at 390 px in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('㊺ ㊺b and the privacy text end without the row of text links', async ({ page, request }) => {
    const email = await takerWithPassword(request, 'Board texts')
    await signIn(page, '/taker/', email)

    await page.goto('/taker/legal/terms')
    const text = page.getByTestId('legal-text')
    await expect(text).toBeVisible()
    await expect(page.getByTestId('legal-history')).toBeVisible()
    await expect(page.getByTestId('legal-links')).toHaveCount(0)
    await shot(page, '㊺ LegalTerms', 'LegalTerms-390.png')

    // ㊺b: an older version than the one in effect, where the test system has one.
    const current = Number(await text.getAttribute('data-version'))
    const versions = (await page.locator('[data-testid^="legal-history-"]').evaluateAll((rows) =>
      rows.map((row) => Number(row.getAttribute('data-testid')!.replace('legal-history-', ''))))).filter(Number.isFinite)
    const older = versions.filter((n) => n < current).sort((a, b) => b - a)[0]
    if (older !== undefined) {
      await page.goto(`/taker/legal/terms?v=${older}`)
      await expect(page.getByTestId('legal-text')).toHaveAttribute('data-version', String(older))
      await expect(page.getByTestId('legal-links')).toHaveCount(0)
      await shot(page, '㊺b LegalOld', 'LegalOld-390.png')
    } else {
      test.info().annotations.push({ type: '㊺b', description: 'the test system has no older version of the terms' })
    }

    await page.goto('/taker/legal/privacy')
    await expect(page.getByTestId('legal-text')).toBeVisible()
    await expect(page.getByTestId('legal-links')).toHaveCount(0)
    await shot(page, 'Privacy (signed in)', 'LegalPrivacy-390.png')
  })

  test('signed out, the texts keep the row of text links', async ({ page }) => {
    await page.goto('/taker/legal/terms')
    await expect(page.getByTestId('legal-text')).toBeVisible()
    await expect(page.getByTestId('legal-links')).toBeVisible()
  })
})
