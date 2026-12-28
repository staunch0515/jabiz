import { billShots, feeByHand, giftByHand, monthAfter, months, periodOf } from './bills'
import { expect, prepareQuizbuks, signIn, test } from './support'
import { approvedSponsor, fund } from './wallet'

/*
 * F-M16 (the owner, 2026-12-28: gift credit is a discount, not revenue): a month's row writes what it lists, the gift
 * credit taken off it and what is left to pay, in the three languages. A real grant by hand (four eyes) and real fees:
 * the first is paid in full by the gift credit (listed 1,100, taken off 1,100, net 0), the second in part. A month
 * without gift credit keeps the same line (money-bills.spec.ts), so no row changes its height.
 * E2E_SHOTS_DIR, when set, receives the screenshots of the real page (the PR's).
 */

const SHOTS = process.env.E2E_SHOTS_DIR

const TEXTS = {
  zh: { locale: 'zh-CN', unit: '学分', full: '赠送抵扣 −1,100 · 实付 0', part: '赠送抵扣 −1,500 · 实付 700' },
  ja: { locale: 'ja-JP', unit: 'クドス', full: '付与分の値引き −1,100 · お支払い額 0', part: '付与分の値引き −1,500 · お支払い額 700' },
  en: { locale: 'en-US', unit: 'Kudos', full: 'Gift credit applied −1,100 · Net paid 0', part: 'Gift credit applied −1,500 · Net paid 700' },
} as const

for (const [language, text] of Object.entries(TEXTS)) {
  test.describe(`the gift credit taken off a month's fees (${language})`, () => {
    test.use({ locale: text.locale })

    test.beforeEach(async ({ request }) => {
      await prepareQuizbuks(request)
    })

    test('the row lists the amount, the gift credit taken off and what is left to pay', async ({ page, request }) => {
      test.setTimeout(240_000)
      const sponsor = await approvedSponsor(request)
      await giftByHand(request, sponsor.token, 1500)
      // 1,000 and its tax: 1,100, all of it from the gift credit, taken when charged.
      await feeByHand(request, sponsor.token, 1000)
      const now = new Date()
      const next = periodOf(monthAfter(now))
      expect((await months(request, sponsor.token, next))[0]).toMatchObject({ state: 'PAID_AUTO', owed: 0,
        total: 1100, giftDeducted: 1100 })

      await page.clock.setSystemTime(monthAfter(now))
      await signIn(page, '/sponsor/', sponsor.email)
      await expect(page).toHaveURL(/\/sponsor\/home$/)
      await page.goto('/sponsor/money/bills')
      const row = page.getByTestId('money-bills').getByTestId('money-bill')
      await expect(row).toHaveCount(1)
      // What the month lists stays: the deduction never replaces it with a bare 0.
      await expect(row.getByTestId('money-bill-amount')).toHaveText(`1,100 ${text.unit}`)
      await expect(row.getByTestId('money-bill-gift')).toHaveText(text.full)
      if (SHOTS) await billShots(page, SHOTS, `gift-full-${language}`)
      const height = (await row.boundingBox())!.height

      // A second fee of 1,100: 400 of gift credit is left, the rest is cash. The month: 2,200 listed, 1,500 off.
      await fund(request, sponsor.token, 2000)
      await feeByHand2(request, sponsor.token)
      await page.reload()
      await expect(row.getByTestId('money-bill-amount')).toHaveText(`2,200 ${text.unit}`)
      await expect(row.getByTestId('money-bill-gift')).toHaveText(text.part)
      // The row is as tall with another figure in the line.
      expect((await row.boundingBox())!.height).toBeCloseTo(height, 0)
      if (SHOTS) await billShots(page, SHOTS, `gift-part-${language}`)
    })
  })
}

/** A second fee by hand of 1,000 in the same month; waits until the month's total has it. */
async function feeByHand2(request: Parameters<typeof feeByHand>[0], sponsorToken: string) {
  await feeByHand(request, sponsorToken, 1000)
  const next = periodOf(monthAfter(new Date()))
  await expect.poll(async () => Number((await months(request, sponsorToken, next))[0]?.total ?? 0),
    { timeout: 60_000 }).toBe(2200)
}
