import { address, expect, mailsTo, prepareQuizbuks, takerByLink, test } from './support'

/*
 * ㉟k on the app at /taker/ (platform 17zz64): an identity provider's address that is an account's already, and the
 * link mailed to it. The test system has no identity provider: the providers' list and the callback's answer
 * (403 OIDC_ACCOUNT_EXISTS with the address) are given here; asking for the link goes to the application, which takes
 * only a path within the entry's app-path. It answered 400 for `to` before the callback page added the prefix.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('㉟k mails a sign-in link back to the page under /taker/, without an error', async ({ page, request }) => {
  const email = await takerByLink(request, 'Oidc Exists', address('oidc-exists'))
  const before = (await mailsTo(request, email)).length
  // The round trip as the sign-in page left it in this tab: the provider, and the app's own path to go back to.
  await page.addInitScript(() => {
    window.sessionStorage.setItem('jabiz.session.app.oidcPurpose', 'SIGN_IN')
    window.sessionStorage.setItem('jabiz.session.app.oidcProvider', 'google')
    window.sessionStorage.setItem('jabiz.session.app.oidcReturnTo', '/settings')
    window.sessionStorage.setItem('jabiz.session.app.oidcBinder', 'b-e2e')
  })
  await page.route('**/api/auth/oidc/providers**', (route) => route.fulfill({ json: [
    { id: 'google', kind: 'google', label: 'Continue with Google' },
  ] }))
  await page.route('**/api/auth/oidc/callback', (route) => route.fulfill({ status: 403,
    contentType: 'application/problem+json',
    json: { status: 403, email, violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] } }))

  await page.goto('/taker/login/oidc?state=s-e2e&code=c-e2e')
  await expect(page.getByTestId('oidc-address')).toHaveText(email)
  const asked = page.waitForResponse((response) => response.url().endsWith('/api/auth/email-link')
    && response.request().method() === 'POST')
  await page.getByTestId('oidc-send-link').click()
  const response = await asked
  expect(response.request().postDataJSON()).toMatchObject({ email, entry: 'app', to: '/taker/settings' })
  // 202 with no body, for every address alike (D54).
  expect(response.status()).toBe(202)
  await expect(page.getByTestId('oidc-link-sent')).toBeVisible()
  await expect(page.getByTestId('oidc-send-error')).toHaveCount(0)
  // The application mailed it.
  await expect.poll(async () => (await mailsTo(request, email)).length, { timeout: 30_000 }).toBe(before + 1)
})
