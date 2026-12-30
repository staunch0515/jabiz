import { expect, expectAccessible, prepareQuizbuks, rows, setControlledParam, signIn, test, setAppearance } from './support'
import { earnReward, payoutSwitches, takerInJapan } from './wallet'

/**
 * The app's wallet (docs/quizbuks/plans/QP-pages.md, QP4): the Kudos earned and the transactions, then the payout
 * account opened through the Stripe stub's onboarding, enabled once the server recorded Stripe's signed report. axe
 * checks every page in both appearances, at a phone's width (and the wallet at a desktop's). While neither transfers
 * nor bank withdrawals are on (the first launch, E-2) none of it is offered and its pages say "not open yet".
 */
let restoreSwitches: (() => Promise<void>) | undefined

// Payout accounts are opened only while transfers (or bank withdrawals) are on (launch audit E-2): on for these tests,
// as they were after.
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
  restoreSwitches = await payoutSwitches(request, true)
})

test.afterEach(async () => {
  await restoreSwitches?.()
  restoreSwitches = undefined
})

const MY_PAYOUT_ACCOUNT = 'urn:jabiz:dataset:taker:QbPayoutAccount'

for (const appearance of ['light', 'dark'] as const) {
  const at = (name: string) => (appearance === 'light' ? name : `${name} (dark)`)

  test(`a Learner sees the reward in the wallet and sets up payouts with Stripe (${appearance})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000)
    await setAppearance(page, appearance)
    await page.setViewportSize({ width: 390, height: 844 })
    const me = await takerInJapan(request)
    const reward = 500
    const name = await earnReward(request, me.token, reward)

    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()
    // T1 (⑯): Kudos is one page; the profile has no Kudos number now, the drawer's row leads here.
    await page.goto('/taker/wallet')
    await expect(page).toHaveURL(/\/wallet$/)
    // The reward less the commission is the taker's: some Kudos here, never more than the reward.
    const owed = page.getByTestId('kudos-PLATFORM-owed')
    await expect(owed).toHaveText(/^Here [\d,]+$/)
    const kudos = Number((await owed.textContent())!.replace(/[^\d]/g, ''))
    expect(kudos).toBeGreaterThan(0)
    expect(kudos).toBeLessThanOrEqual(reward)
    await expect(page.getByTestId('wallet')).not.toContainText('JPY')
    await expect(page.getByTestId('wallet-method-sub')).toHaveText('Not set up yet; set it up to pay out to the bank')
    // The records of the Kudos the platform paid are on the same page.
    const entry = page.getByTestId('ledger-row').filter({ hasText: name })
    await expect(entry).toHaveAttribute('data-status', 'COMPLETED')
    await expect(entry.getByTestId('ledger-amount')).toHaveText(`+${kudos.toLocaleString('en-US')}`)
    await expect(page.getByTestId('ledger')).not.toContainText('JPY')
    await expectAccessible(page, at('app wallet'))
    await page.setViewportSize({ width: 1280, height: 844 })
    await expectAccessible(page, at('app wallet 1280px'))
    await page.setViewportSize({ width: 390, height: 844 })

    await page.getByTestId('wallet-method').click()
    await expect(page).toHaveURL(/\/wallet\/payout$/)
    await expect(page.getByTestId('payout-status')).toHaveAttribute('data-status', 'NONE')
    await expectAccessible(page, at('app payout account'))

    // QB_PAYOUT_ONBOARD, then the page waits for Stripe's link and leaves for it.
    await page.getByTestId('payout-onboard').click()
    await page.waitForURL(/\/connect\/acct_[A-Za-z0-9]+$/, { timeout: 30_000 })
    // The stub's "Enable": account.updated is signed and posted to the Connect endpoint, the browser comes back.
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.waitForURL(/\/wallet\/payout\?onboarding=done$/)
    await expect(page.getByTestId('payout-state')).toHaveAttribute('data-state', 'enabled', { timeout: 30_000 })
    await expect(page.getByTestId('payout-status')).toHaveAttribute('data-status', 'ENABLED')
    await expect(page.getByTestId('payout-onboard')).toHaveCount(0)
    await expectAccessible(page, at('app payout enabled'))
    expect((await rows(request, me.token, MY_PAYOUT_ACCOUNT, []))[0]?.attributes.status).toBe('ENABLED')

    // No back bar on 学者 pages (P1): the wallet is reached again by the back gesture or the drawer.
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await page.goto('/taker/wallet')
    await expect(page.getByTestId('wallet-method-sub')).toHaveText('Pay out to your Stripe account')
  })
}

test('an expired onboarding link leads to a new one', async ({ page, request }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const me = await takerInJapan(request, 'Ben')
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  // Stripe sends the taker to the refresh address when a link expired or was used: the page offers a new one.
  await page.goto('/taker/wallet/payout?onboarding=refresh')
  await expect(page.getByTestId('payout-state')).toHaveAttribute('data-state', 'refresh')
  await expectAccessible(page, 'app payout refresh')
  await page.getByTestId('payout-onboard').click()
  await page.waitForURL(/\/connect\/acct_[A-Za-z0-9]+$/, { timeout: 30_000 })
  const first = page.url()

  // Back without finishing: the account is being set up; continuing asks Stripe for a fresh link to the same account.
  await page.goto('/taker/wallet/payout')
  await expect(page.getByTestId('payout-status')).toHaveAttribute('data-status', 'PENDING')
  await expect(page.getByTestId('payout-state')).toHaveAttribute('data-state', 'unfinished')
  await expectAccessible(page, 'app payout unfinished')
  await page.getByTestId('payout-onboard').click()
  await page.waitForURL(first, { timeout: 30_000 })
})

test('while transfers and bank withdrawals are both off, nothing about being paid is offered (E-2)', async ({ page,
  request }) => {
  test.setTimeout(120_000)
  // The first launch's switches; the test's afterEach puts back what was there.
  await setControlledParam(request, 'qb.transfer.enabled', 'false')
  await setControlledParam(request, 'qb.withdrawal.bank.enabled', 'false')
  await page.setViewportSize({ width: 390, height: 844 })
  const me = await takerInJapan(request, 'Closed')
  await earnReward(request, me.token, 500)
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  await page.goto('/taker/wallet')
  await expect(page.getByTestId('wallet-total')).toBeVisible()
  await expect(page.getByTestId('wallet-hint')).toHaveAttribute('data-open', 'false')
  // The glossary's "paid by QuizBuks" (the brand's English name).
  // v290: one sentence under the four kinds of reward shown above it ("the other three").
  await expect(page.getByTestId('wallet-hint')).toHaveText(new RegExp('^Only Kudos paid by \\S+ can be paid out, and '
    + 'paying out is not open yet; the other three are settled with the Sponsor\\.$'))
  await expect(page.getByTestId('ledger')).toBeVisible()
  await expect(page.getByTestId('wallet-method')).toHaveCount(0)
  await expect(page.getByTestId('wallet-payout')).toHaveCount(0)
  await expectAccessible(page, 'app wallet payouts closed')

  // Typed in: "not open yet", and no way to set anything up.
  for (const path of ['/taker/wallet/payout', '/taker/wallet/bank', '/taker/wallet/transfer']) {
    await page.goto(path)
    const closed = page.getByTestId('payouts-not-open')
    await expect(closed.getByRole('heading', { level: 2 })).toHaveText("Payouts aren't open yet")
    await expect(closed).toContainText("can be paid out. We'll let you know when they open.")
    await expect(page.getByTestId('payout-onboard')).toHaveCount(0)
  }
  await expectAccessible(page, 'app payouts not open')
  // The server refuses it the same.
  const refused = await request.post('/api/processes/QB_PAYOUT_ONBOARD/latest', {
    headers: { Authorization: `Bearer ${me.token}`, 'Idempotency-Key': crypto.randomUUID() }, data: {} })
  expect(refused.status()).toBe(422)
  expect(await refused.text()).toContain('QB_PAYOUT_NOT_OPEN')
  expect(await rows(request, me.token, MY_PAYOUT_ACCOUNT, [])).toHaveLength(0)
})
