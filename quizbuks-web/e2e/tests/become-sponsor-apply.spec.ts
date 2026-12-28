import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { expect, expectAccessible, prepareQuizbuks, signIn, test, verifiedUser } from './support'

/*
 * Q124c (boards S5g S5a S5b S5c, Sponsor prototype 1797166659-0d83) at 390 and 1280 px in Chinese, for the pull
 * request's table: not passed yet (the platform's QR code), the Sponsor terms (② now), the details under the operator
 * (③ now) and the review with the frozen platform fee credit (④ now). The terms, the consent, the draft, the
 * application, the operator and the credit are the server's.
 *
 * The gate quiz is a controlled global parameter (`qb.become-sponsor.publication`): naming one here would make every
 * other test's Sponsor sign-up pass it first, so the gate's part of `qb.sponsor.apply-gate` (gated, open, the pass's
 * time) is answered over the server's own answer; the operator in it is the server's. That the code decides the
 * operator and the credit is frozen at the pass are BecomeSponsorIT's and SponsorApplyGateIT's; the words and states
 * are asserted in apply/apply.test.tsx.
 */
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Tokyo' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

async function asGate(page: Page, gate: { open: boolean; passedAt: string | null }) {
  await page.route(/\/api\/queries\/qb\.sponsor\.apply-gate(\?|$)/, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: Record<string, unknown>[] }
    body.items = [{ ...(body.items?.[0] ?? {}), gated: true, questions: 5, ...gate }]
    await route.fulfill({ response, json: body })
  })
}

async function at(page: Page, width: number, board: string, file: string) {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
  await boardShot(page, board, `${file}-${width}.png`, { fullPage: true })
}

test('boards S5g S5a S5b S5c at 390 and 1280 px (Q124c)', async ({ page, request }) => {
  test.setTimeout(300_000)
  const email = await verifiedUser(request, 'sponsor', '陈静', 'zh')

  // S5g: no pass yet.
  await asGate(page, { open: false, passedAt: null })
  await signIn(page, '/sponsor/', email)
  await expect(page.getByTestId('sponsor-gate')).toBeVisible()
  await expect(page.getByTestId('sponsor-gate-qr')).toHaveAttribute('data-link', /\/taker\/become-sponsor$/)
  await expectAccessible(page, 'S5g')
  for (const width of [390, 1280]) await at(page, width, 'S5g', 'S5g-SponsorGate')

  // S5a: passed on the phone; ② now.
  await page.unroute(/\/api\/queries\/qb\.sponsor\.apply-gate(\?|$)/)
  const passedAt = new Date(Date.now() - 15 * 60_000).toISOString()
  await asGate(page, { open: true, passedAt })
  await page.goto('/sponsor/apply')
  await expect(page.getByTestId('apply-terms-step')).toBeVisible()
  await expect(page.getByTestId('apply-step-terms')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('apply-terms-text')).toBeVisible()
  for (const width of [390, 1280]) await at(page, width, 'S5a', 'S5a-OnboardTerms')
  await expect(page.getByTestId('apply-terms-next')).toBeDisabled()
  await page.getByTestId('apply-terms').click()
  await page.getByTestId('apply-terms-next').click()

  // S5b: ③ now, under the operator that reviews (the server's: the platform's, no code).
  await expect(page.getByTestId('apply-form')).toBeVisible()
  await expect(page.getByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('apply-operator-name')).not.toBeEmpty()
  await expect(page.getByTestId('apply-agreed')).toContainText('你已同意发起方条款')
  await page.getByTestId('apply-company').fill('云岭茶舍')
  await page.getByTestId('apply-website').fill('https://yunling-tea.example')
  await page.getByTestId('apply-intro').fill('我们在云南临沧的山上和茶农一起做茶。')
  await expectAccessible(page, 'S5b')
  for (const width of [390, 1280]) await at(page, width, 'S5b', 'S5b-OnboardForm')

  // S5c: ④ now with the credit of the pass. The grants are a money switch, off in e2e (the tile is then left out):
  // for the board's picture only, a stand-in amount answers when the server says 0.
  await page.route(/\/api\/queries\/qb\.sponsor\.become-sponsor-grant(\?|$)/, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items?: { grantAmount?: unknown }[] }
    const amount = Number(body.items?.[0]?.grantAmount ?? 0)
    await route.fulfill({ response, json: { ...body, items: [{ grantAmount: amount > 0 ? amount : 3000 }] } })
  })
  await page.getByTestId('apply-submit').click()
  await expect(page.getByTestId('apply-waiting')).toBeVisible()
  await expect(page.getByTestId('apply-step-review')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('apply-sent-company')).toHaveText('云岭茶舍')
  await expect(page.getByTestId('apply-sent-terms')).toContainText('同意')
  await expect(page.getByTestId('apply-waiting-grant')).toContainText(/平台费赠送额度\s[\d,]+\s学分/)
  await expectAccessible(page, 'S5c')
  for (const width of [390, 1280]) await at(page, width, 'S5c', 'S5c-OnboardWaiting')
})
