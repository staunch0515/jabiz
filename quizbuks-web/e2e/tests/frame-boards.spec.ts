import type { APIRequestContext, Page } from '@playwright/test'
import { expect, prepareQuizbuks, signIn, takerWithPassword, test } from './support'
import { boardShot } from './boards'

/*
 * Q122e2: the certificates and the staff counter (㉝) start with their own title row like ㊼, no frame's row with ←.
 * Q122e: signed in, no page ends with the row of text links "帮助 用户条款 隐私政策" (the frame's footer; boards ㊲ ㊳ ㊺
 * ㊺b draw none). Screenshots at 390 px in Chinese for the pull request's table (`*-390.png`): the terms in effect (㊺),
 * an older version where the test system has one (㊺b), and the privacy text. Signed out, the texts keep the row.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/**
 * The terms and the privacy text in effect for the page: it asks at its minute (`qb/legal.ts`, `serverNow` to the
 * minute), so a text `prepareQuizbuks` published a few seconds ago on a new database is not yet in effect for it. In
 * #857's CI this spec ran first on its shard and the page said "这份文件还没有发布。"; waiting for the page's minute to
 * reach the text (at most a minute) reads it.
 */
async function textsInEffect(request: APIRequestContext) {
  test.setTimeout(test.info().timeout + 75_000)
  for (const kind of ['TERMS_APP', 'PRIVACY'] as const) {
    await expect.poll(async () => {
      const response = await request.get('/api/public/queries/qb.public.legal', {
        params: { 'p.kind': kind, 'p.at': new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString() } })
      return response.ok() ? (((await response.json()).items ?? [])[0]?.versionNo ?? null) : null
    }, { message: `${kind} in effect at the page's minute`, timeout: 75_000, intervals: [2_000] }).not.toBeNull()
  }
}

/** A screenshot kept under the name of the pull request's table, light and dark (`boardShot`), and attached. */
async function shot(page: Page, name: string, file: string) {
  await page.mouse.move(0, 0)
  await boardShot(page, name, file, { fullPage: true })
}

test.describe('signed in, the texts at 390 px in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('㊺ ㊺b and the privacy text end without the row of text links', async ({ page, request }) => {
    await textsInEffect(request)
    const email = await takerWithPassword(request, 'Board texts')
    await signIn(page, '/taker/', email)

    await page.goto('/taker/legal/terms')
    const text = page.getByTestId('legal-text')
    await expect(text).toBeVisible()
    await expect(page.getByTestId('legal-history')).toBeVisible()
    await expect(page.getByTestId('footer-rows')).toHaveCount(0)
    await shot(page, '㊺ LegalTerms', 'LegalTerms-390.png')

    // ㊺b: an older version than the one in effect, where the test system has one.
    const current = Number(await text.getAttribute('data-version'))
    const versions = (await page.locator('[data-testid^="legal-history-"]').evaluateAll((rows) =>
      rows.map((row) => Number(row.getAttribute('data-testid')!.replace('legal-history-', ''))))).filter(Number.isFinite)
    const older = versions.filter((n) => n < current).sort((a, b) => b - a)[0]
    if (older !== undefined) {
      await page.goto(`/taker/legal/terms?v=${older}`)
      await expect(page.getByTestId('legal-text')).toHaveAttribute('data-version', String(older))
      await expect(page.getByTestId('footer-rows')).toHaveCount(0)
      await shot(page, '㊺b LegalOld', 'LegalOld-390.png')
    } else {
      test.info().annotations.push({ type: '㊺b', description: 'the test system has no older version of the terms' })
    }

    await page.goto('/taker/legal/privacy')
    await expect(page.getByTestId('legal-text')).toBeVisible()
    await expect(page.getByTestId('footer-rows')).toHaveCount(0)
    await shot(page, 'Privacy (signed in)', 'LegalPrivacy-390.png')
  })

  test('the certificates and ㉝ the staff counter start with their own title row, no way back (Q122e2)', async ({
    page, request,
  }) => {
    const email = await takerWithPassword(request, 'Board account')
    await signIn(page, '/taker/', email)
    for (const [path, title, file] of [['/taker/account/certificates', '成就', 'AccountCertificates-390.png'],
      ['/taker/account/id', '店员柜台', 'SetStaff-390.png']] as const) {
      await page.goto(path)
      // ⑦e (v289): 成就 has the one top bar; 店员柜台, a page under the settings, keeps its title row.
      const lead = path.endsWith('/id') ? page.getByTestId('page-lead') : page.getByTestId('area-header')
      await expect(lead.getByRole('heading', { level: 1 }), path).toHaveText(title)
      await expect(page.getByTestId('header-back'), path).toHaveCount(0)
      await expect(page.locator('[data-state="loading"]'), path).toHaveCount(0)
      await shot(page, path.endsWith('/id') ? '㉝ SetStaff' : 'Certificates (成就)', file)
    }
  })

  test('signed out, the texts end with the help and the texts as rows (v265)', async ({ page, request }) => {
    await textsInEffect(request)
    await page.goto('/taker/legal/terms')
    await expect(page.getByTestId('legal-text')).toBeVisible()
    await expect(page.getByTestId('footer-rows')).toBeVisible()
  })
})
