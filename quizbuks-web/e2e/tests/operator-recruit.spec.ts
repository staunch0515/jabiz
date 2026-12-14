import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { operatorWithLead, signInOperatorDesk } from './operators'
import { expect, prepareQuizbuks, test } from './support'

/*
 * Q124d (board O1, Sponsor prototype 1797166659-0d83): the operator's page "Recruit Sponsors" in the Operator
 * Management System, in Chinese (the lead's account language), at 390 and 1280 px, light and dark, for the pull
 * request's table. The code, its link, the figures, making the first code and stopping it are the server's.
 *
 * The list of who passed needs passes of the gate quiz, which is a controlled global parameter
 * (`qb.become-sponsor.publication`: naming one here would make every other test's Sponsor sign-up pass it first), so
 * the real answer here is the empty list; one more shot answers QB_OPERATOR_RECRUITS with the board's rows to show
 * the rows' layout. Who is listed, and what of them, is BecomeSponsorIT's; the rows' words and states are asserted in
 * the extension's recruit.test.tsx.
 */
test.use({ timezoneId: 'Asia/Tokyo' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** Board O1's rows (its "today" is Dec 2 at 14:00), as QB_OPERATOR_RECRUITS answers them. */
const BOARD_ROWS = [
  { name: '陈静', company: '云岭茶舍', passedAt: '2026-12-02T05:05:00Z', appliedAt: '2026-12-02T05:20:00Z',
    reviewStatus: 'PENDING', sponsorId: '0192f0a0-0000-7000-8000-00000000c001' },
  { name: '森野 翔', company: '森野咖啡', passedAt: '2026-12-01T10:40:00Z', appliedAt: '2026-12-01T12:02:00Z',
    reviewStatus: 'APPROVED', sponsorId: '0192f0a0-0000-7000-8000-00000000c002' },
  { name: '王小雨', company: null, passedAt: '2026-12-01T02:18:00Z', appliedAt: null, reviewStatus: null,
    sponsorId: null },
  { name: '高桥 美和', company: '茶器 高桥', passedAt: '2026-11-30T07:30:00Z', appliedAt: '2026-11-30T08:45:00Z',
    reviewStatus: 'REJECTED', sponsorId: '0192f0a0-0000-7000-8000-00000000c004' },
  { name: '李明', company: null, passedAt: '2026-11-29T00:12:00Z', appliedAt: null, reviewStatus: null,
    sponsorId: null },
  { name: '佐佐木 葵', company: '葵茶房', passedAt: '2026-11-28T11:05:00Z', appliedAt: '2026-11-29T01:10:00Z',
    reviewStatus: 'APPROVED', sponsorId: '0192f0a0-0000-7000-8000-00000000c006' },
]

async function shots(page: Page, name: string, file: string) {
  await page.setViewportSize({ width: 390, height: 844 })
  await boardShot(page, `${name} 390`, `${file}-390.png`, { fullPage: true })
  await page.setViewportSize({ width: 1280, height: 900 })
  await boardShot(page, `${name} 1280`, `${file}-1280.png`, { fullPage: true })
}

test('O1: the operator makes its code, sees it as a QR code and a link, and stops it after confirming',
  async ({ browser, request }) => {
    test.setTimeout(240_000)
    const operator = await operatorWithLead(request, 'Rec', 'zh')
    const context = await browser.newContext({ timezoneId: 'Asia/Tokyo', permissions: ['clipboard-read', 'clipboard-write'] })
    try {
      const page = await context.newPage()
      await signInOperatorDesk(page, operator)
      // The menu's entry, in the operator's group (collapsed until opened).
      const entry = page.getByRole('link', { name: '招募发起方' })
      if (!await entry.isVisible()) await page.getByRole('navigation').getByRole('button', { name: '运营商' }).click()
      await entry.click()
      await expect(page).toHaveURL(/\/operator\/qb\/operator\/recruit$/)
      await expect(page.getByRole('heading', { level: 1, name: '招募发起方' })).toBeVisible()

      // No code yet: make the first.
      await expect(page.getByTestId('recruit-code-none')).toBeVisible()
      await expect(page.getByTestId('recruit-list-empty')).toBeVisible()
      await page.getByTestId('recruit-code-make').click()
      const link = page.getByTestId('recruit-link')
      await expect(link).toHaveValue(/\/r\/[A-Za-z0-9_-]+$/)
      const first = await link.inputValue()
      await expect(page.getByTestId('recruit-qr-image')).toHaveAttribute('data-value', first)
      await expect(page.getByTestId('recruit-code-since')).toContainText('一直有效')
      for (const key of ['opens', 'passes', 'applied', 'approved']) {
        await expect(page.getByTestId(`recruit-${key}`)).toContainText('0')
      }
      // The link opens the App's page of the code.
      const opened = await context.newPage()
      await opened.goto(first)
      // The App's page of the code, or its sign-in carrying it back there (a phone not signed in).
      const code = first.split('/r/')[1]
      await expect(opened).toHaveURL((url) => decodeURIComponent(url.pathname + url.search)
        .includes(`/become-sponsor?op=${code}`))
      await opened.close()
      await page.getByTestId('recruit-copy').click()
      await expect(page.getByText('链接已复制')).toBeVisible()
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(first)
      await shots(page, 'O1 OperatorRecruit', 'O1-OperatorRecruit')

      // The download is the PNG of the code.
      const download = page.waitForEvent('download')
      await page.getByTestId('recruit-download').click()
      expect((await download).suggestedFilename()).toMatch(/\.png$/)

      // Stop it: the board's confirmation, then a new code.
      await page.getByTestId('recruit-replace').click()
      const dialog = page.getByTestId('recruit-replace-dialog')
      await expect(dialog).toContainText('旧的二维码和链接马上失效。')
      await expect(dialog).toContainText('已经扫过旧码、答合格的人照样归你，不受影响。')
      await shots(page, 'O1 OperatorRecruit (confirm)', 'O1-OperatorRecruit-confirm')
      await page.getByTestId('recruit-replace-confirm').click()
      await expect(dialog).toBeHidden()
      await expect(link).not.toHaveValue(first)
      await expect(link).toHaveValue(/\/r\/[A-Za-z0-9_-]+$/)

      // The rows' layout, with the board's rows over the server's (empty) answer.
      await page.route(/\/api\/processes\/QB_OPERATOR_RECRUITS\//, async (route) => {
        await route.fulfill({ json: { output: { days: 30, since: '2026-11-02T05:00:00Z', recruits: BOARD_ROWS,
          more: false } } })
      })
      await page.reload()
      await expect(page.getByTestId('recruit-row')).toHaveCount(6)
      await expect(page.getByTestId('recruit-list-summary')).toHaveText('最近 30 天 · 6 人')
      await expect(page.getByTestId('recruit-open')).toHaveCount(1)
      await shots(page, 'O1 OperatorRecruit (rows)', 'O1-OperatorRecruit-rows')
    } finally {
      await context.close()
    }
  })
