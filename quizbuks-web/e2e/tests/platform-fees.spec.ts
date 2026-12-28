import { signInAdmin } from './admin'
import { expect, expectAccessible, prepareQuizbuks, signIn, test } from './support'
import { approvedSponsor } from './wallet'

/**
 * The platform fees (docs/quizbuks/plans/Q87-fee-account.md, Q87b): a new sponsor's bills (S-3, board S28) are
 * empty, and the administration's fees page and the
 * operator's billing page open. Setting a sponsor postpaid, a fee, an invoice and paying early need an administrator
 * with a verified address, the monthly job or another administrator's approval: the backend tests (FeeIT) drive
 * those. axe checks the three pages.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a Sponsor has no bills yet; finance and the operator open their fee pages', async ({ page, request }) => {
  test.setTimeout(120_000)
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  // Signed in once the console has left the sign-in page (going elsewhere before would load it signed out).
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await page.goto('/sponsor/money/bills')
  // S-3 (board S28): the bills are a section of the accounts page, one row a month; none yet for a new Sponsor.
  await expect(page.getByTestId('money-accounts')).toBeVisible()
  await expect(page.getByTestId('money-bills-none')).toHaveText('No invoices yet. This month’s fees are invoiced from the 2nd of next month')
  await expect(page.getByTestId('money-bill-pay')).toHaveCount(0)
  await expectAccessible(page, 'sponsor bills with platform fees')

  await signInAdmin(page)
  await page.goto('/admin/qb/finance/fees')
  await expect(page.getByTestId('fees-page')).toBeVisible()
  await expect(page.getByTestId('fee-new-manual')).toBeVisible()
  await page.getByTestId('tab-invoices').click()
  await expectAccessible(page, 'admin platform fees')

  // The operator's billing page lists the sponsors of the caller's operator: none for the administrator.
  await page.goto('/admin/qb/operator/billing')
  await expect(page.getByTestId('operator-billing-page')).toBeVisible()
  await expectAccessible(page, 'operator Sponsors billing')
})
