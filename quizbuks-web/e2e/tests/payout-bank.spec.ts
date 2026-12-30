import { expect, expectAccessible, prepareQuizbuks, rememberParams, setAppearance, setControlledParam, signIn, test }
  from './support'
import { earnReward, takerInJapan } from './wallet'

/**
 * P1: the payout to a bank account (boards ⑰ ⑰b ⑰c ⑰d, docs/quizbuks/plans/Q13-bank-transfer.md) against the server.
 * Bank payouts are switched on for the test (and put back after): how the taker is paid (⑰b, bank first), the
 * account typed in (⑰c, `QB_BANK_ACCOUNT_SAVE`, then `QB_PAYOUT_METHOD_SET`), the cooling-off period after it
 * (⑰d, in words), then ⑰ read from `qb.app.bank-account` and `qb.app.wallet`: the reward is under the smallest
 * payout (the transfer threshold, 1,000 in every test), so the button stays off. Asking for a payout and ⑰e are in
 * the unit tests (`bank.test.tsx`): a real one needs Kudos past the hold days and the threshold.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Learner adds a bank account, sees when it can be paid to, and opens the payout page', async ({ page, request }) => {
  test.setTimeout(180_000)
  const restore = await rememberParams(request, [
    { key: 'qb.withdrawal.bank.enabled', absent: 'false' },
    { key: 'qb.withdrawal.bank.fee', absent: '0' },
    { key: 'qb.withdrawal.bank.cooldown-hours', absent: '72' },
  ])
  try {
    await setControlledParam(request, 'qb.withdrawal.bank.enabled', 'true')
    await setControlledParam(request, 'qb.withdrawal.bank.fee', '10')
    await setControlledParam(request, 'qb.withdrawal.bank.cooldown-hours', '72')
    await page.setViewportSize({ width: 390, height: 844 })
    const me = await takerInJapan(request)
    await earnReward(request, me.token, 500)
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // ⑰b: the bank first (a new taker is paid by Stripe until they choose), no account; choosing the bank opens ⑰c.
    await page.goto('/taker/wallet/bank')
    const ways = page.getByTestId('bank-method').getByRole('radio')
    await expect(ways).toHaveText([/^To a bank account/, /^Through Stripe/])
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await expectAccessible(page, `app bank ⑰b (${appearance})`)
    }
    await setAppearance(page, 'light')
    await ways.first().click()
    await expect(page).toHaveURL(/\/wallet\/bank\/edit$/)

    // ⑰c: typed as the passbook has it, saved; the bank becomes the way of being paid.
    await page.getByTestId('bank-bankCode').fill('0009')
    await page.getByTestId('bank-bankName').fill('三井住友銀行')
    await page.getByTestId('bank-branchCode').fill('123')
    await page.getByTestId('bank-branchName').fill('新宿')
    await page.getByTestId('bank-bankAccountNumber').fill(String(1_000_000 + Math.floor(Math.random() * 8_999_999)))
    await page.getByTestId('bank-accountHolder').fill('タナカ タロウ')
    await expectAccessible(page, 'app bank ⑰c')
    await page.getByTestId('bank-account-save').click()

    // ⑰d: back on how the taker is paid, the day it can be paid to in words, the number masked.
    await expect(page).toHaveURL(/\/wallet\/bank$/)
    const cooling = page.getByTestId('bank-cooling')
    await expect(cooling).toContainText('Account changed. You can pay out to it from ')
    await expect(cooling).not.toContainText(/\d{1,2}\/\d{1,2}\/\d{4}|AM|PM/)
    await expect(page.getByTestId('bank-row-number')).toHaveText(/\*\*\*\*/)
    await expect(page.getByTestId('bank-row-holder')).toContainText('タナカ タロウ')
    await expect(page.getByTestId('bank-method')).toHaveCount(0)
    await expectAccessible(page, 'app bank ⑰d')

    // ⑰: the reward is under the smallest payout, the page says how much can go and keeps the button off.
    await page.goto('/taker/wallet/transfer')
    await expect(page.getByTestId('transfer-limits')).toContainText('at least 1,000')
    await expect(page.getByTestId('transfer-to')).toHaveText(/三井住友銀行 新宿/)
    await expect(page.getByTestId('transfer-fee')).toContainText('10 Kudos (each time)')
    await expect(page.getByTestId('transfer')).toHaveAttribute('data-state', 'below-minimum')
    await expect(page.getByTestId('transfer-submit')).toBeDisabled()
    // The note and the button are a bar at the foot of the screen, right on the bottom menu, not under the rows.
    const bar = (await page.getByTestId('transfer-note').locator('..').boundingBox())!
    const menu = (await page.getByTestId('bottom-menu').getByRole('navigation').boundingBox())!
    expect(Math.abs(bar.y + bar.height - menu.y)).toBeLessThanOrEqual(2)
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expectAccessible(page, 'app payout ⑰')
  } finally {
    await restore()
  }
})
