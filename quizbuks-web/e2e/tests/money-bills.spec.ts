import { billShots, feeByHand, monthAfter, months, periodOf } from './bills'
import { accessibleInBoth, expect, prepareQuizbuks, signIn, test } from './support'
import { approvedSponsor, fund } from './wallet'

/*
 * S-3 (board S28 「账单」): the bills are a section of the money area's accounts page, one row a month - the month,
 * what it billed, the total, how it stands and the PDF. A real fee is charged through the four-eyes fee request (the
 * accountant asks, the administrator approves); a month is shown once it is over, so the browser's clock is put in the
 * next month (the server keeps its own: the statement PDF of a month not over by it is refused, FeeStatementIT covers
 * issuing it). With no cash the prepaid fee's invoice stays open: the month is owed and 「付清」 pays it once there is cash.
 * In Chinese, as the board. E2E_SHOTS_DIR, when set, receives the screenshots of the real page.
 */

test.use({ locale: 'zh-CN' })

const SHOTS = process.env.E2E_SHOTS_DIR

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a month owed is one row with its total and kind, paid with 付清, and has its PDF button', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await approvedSponsor(request)
  await feeByHand(request, sponsor.token, 1000)
  const now = new Date()
  const month = periodOf(now)
  const next = periodOf(monthAfter(now))
  expect((await months(request, sponsor.token, next))[0]).toMatchObject({ state: 'UNPAID', owed: 1100 })
  // This month is not over: the server lists nothing before it.
  expect(await months(request, sponsor.token, month)).toEqual([])

  await page.clock.setSystemTime(monthAfter(now))
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  // The money area's 「账单」 tab is the accounts page at its bills.
  await page.goto('/sponsor/money/bills')
  await expect(page.getByTestId('money-accounts')).toBeVisible()
  const bills = page.getByTestId('money-bills')
  await expect(bills.getByRole('heading', { name: '账单' })).toBeVisible()
  const row = bills.getByTestId('money-bill')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-period', month)
  const label = now.getMonth() === 11 ? `${now.getFullYear()} 年 12 月` : `${now.getMonth() + 1} 月`
  await expect(row.getByTestId('money-bill-month')).toHaveText(label)
  // A fee by hand is 「其他费用」; its amount bare, the unit only in the total.
  await expect(row.getByTestId('money-bill-what')).toHaveText('平台费：其他费用 1,100')
  await expect(row.getByTestId('money-bill-amount')).toHaveText('1,100 学分')
  await expect(row.getByTestId('money-bill-state')).toHaveText('未付 1,100 学分')
  await expect(row.getByTestId('money-bill-pay')).toContainText('付清')
  await expect(row.getByTestId('money-bill-pdf')).toContainText('PDF')
  // None of the old invoices page: no table, no toggle, no pages, no credit notes.
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByTestId('wallet-invoices')).toHaveCount(0)
  await expect(page.getByTestId('wallet-credit-notes')).toHaveCount(0)
  await accessibleInBoth(page, 'sponsor bills, a month owed')
  if (SHOTS) await billShots(page, SHOTS, 'S28-unpaid')
  // The totals stay in one column at 1440 whether or not the row has 付清 (the state and buttons have fixed widths).
  await page.setViewportSize({ width: 1440, height: 900 })
  const amount = row.getByTestId('money-bill-amount')
  const xWithPay = (await amount.boundingBox())!.x

  // Cash in the fee account (the automatic payment is off at first launch): 付清 pays the month.
  await fund(request, sponsor.token, 2000)
  await row.getByTestId('money-bill-pay').click()
  await expect(row.getByTestId('money-bill-state')).toHaveText('已付')
  await expect(row.getByTestId('money-bill-pay')).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  expect((await amount.boundingBox())!.x).toBeCloseTo(xWithPay, 0)
  expect((await months(request, sponsor.token, next))[0]).toMatchObject({ state: 'PAID', owed: 0 })
  if (SHOTS) await billShots(page, SHOTS, 'S28-paid')
})

test('a Sponsor without fees sees no bills yet', async ({ page, request }) => {
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await page.goto('/sponsor/money/accounts')
  await expect(page.getByTestId('money-bills-none')).toHaveText('还没有账单。本月的费用下月 2 日起出账单')
  await expect(page.getByTestId('money-bill')).toHaveCount(0)
  if (SHOTS) await billShots(page, SHOTS, 'S28-empty')
})
